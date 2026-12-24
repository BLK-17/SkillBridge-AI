import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, pool } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createWebhooksRouter } from '../routes/webhooks.js';
import { createCalendarFeedsRouter } from '../routes/calendarFeeds.js';
import { createReportsRouter } from '../routes/reports.js';
import {
    decryptWebhookSecret,
    encryptWebhookSecret,
    generateWebhookSecret,
    isBlockedIp,
    signWebhookPayload,
    validateWebhookUrl,
    verifyWebhookSignature
} from '../services/webhooks/webhookSecurity.js';
import { emitWebhookEvent } from '../services/webhooks/webhookService.js';
import { escapeIcalText, foldIcalLine, serializeIcsCalendar } from '../services/icalFeedService.js';
import { buildCsvBuffer } from '../services/reporting/exportBuilders.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function makeToken(userId, email, role) {
    return jwt.sign(
        { userId, email, role },
        process.env.JWT_SECRET || 'dev-secret-change-in-production',
        { expiresIn: '1h' }
    );
}

function fakeAuth(req, _res, next) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return next();
    try {
        req.user = jwt.verify(auth.slice(7), process.env.JWT_SECRET || 'dev-secret-change-in-production');
    } catch {
        return next();
    }
    return next();
}

test('Module 6 Unit — AES-256-GCM encryption, HMAC-SHA256 signing, replay protection & SSRF blocking', async () => {
    const testEnv = { WEBHOOK_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'), NODE_ENV: 'production' };
    const secret = generateWebhookSecret();
    assert.ok(secret.startsWith('sbwh_'));

    const enc = encryptWebhookSecret(secret, testEnv);
    assert.ok(enc.startsWith('v1:'));
    assert.ok(!enc.includes(secret), 'Encrypted envelope must never contain plaintext secret');
    assert.equal(decryptWebhookSecret(enc, testEnv), secret);

    // HMAC + replay window
    const ts = Math.floor(Date.now() / 1000);
    const rawBody = JSON.stringify({ eventId: 'evt_1', data: { ok: true } });
    const sig = signWebhookPayload({ secret, timestamp: ts, rawBody });
    assert.equal(verifyWebhookSignature({ secret, timestamp: ts, rawBody, signature: sig, nowSeconds: ts }).valid, true);
    assert.equal(verifyWebhookSignature({ secret, timestamp: ts - 600, rawBody, signature: sig, nowSeconds: ts }).valid, false);
    assert.equal(verifyWebhookSignature({ secret, timestamp: ts, rawBody: rawBody + ' ', signature: sig, nowSeconds: ts }).valid, false);

    // SSRF IP matrix
    for (const blocked of ['127.0.0.1', '10.0.0.1', '172.16.0.5', '192.168.1.10', '169.254.169.254', '0.0.0.0', '224.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', 'fc00::1', 'fe80::1']) {
        assert.equal(isBlockedIp(blocked), true, `Expected IP ${blocked} to be blocked`);
    }
    assert.equal(isBlockedIp('93.184.216.34'), false);

    // URL validation matrix (production rules: HTTPS only, no private/internal/metadata/credentials)
    const badUrls = [
        'http://example.com/hook',
        'file:///etc/passwd',
        'https://user:pass@example.com/hook',
        'https://127.0.0.1/hook',
        'https://169.254.169.254/latest/meta-data/',
        'https://postgres:5432/hook',
        'https://redis:6379/hook',
        'https://metadata.google.internal/computeMetadata/v1/'
    ];
    for (const u of badUrls) {
        await assert.rejects(() => validateWebhookUrl(u, { env: testEnv, allowLocalHttp: false }), `Expected URL blocked: ${u}`);
    }

    // DNS rebinding / private resolved IP rejection
    await assert.rejects(() => validateWebhookUrl('https://evil.example.com/hook', {
        env: testEnv,
        allowLocalHttp: false,
        lookupFn: async () => [{ address: '10.1.2.3', family: 4 }]
    }));

    // DNS failure fails closed
    await assert.rejects(() => validateWebhookUrl('https://unresolvable.example.invalid/hook', {
        env: testEnv,
        allowLocalHttp: false,
        lookupFn: async () => { throw new Error('ENOTFOUND'); }
    }));
});

test('Module 6 Unit — RFC 5545 iCalendar escaping/folding and CSV formula injection neutralization', () => {
    const injected = 'Drive A; Room 1, Block B\r\nSUMMARY:FAKE_INJECTED';
    const escaped = escapeIcalText(injected);
    assert.ok(!escaped.includes('\r') && !escaped.includes('\n'), 'Newlines must be escaped to literal \\n');
    assert.ok(escaped.includes('\\;') && escaped.includes('\\,') && escaped.includes('\\nSUMMARY:FAKE_INJECTED'));

    const longLine = `DESCRIPTION:${'A'.repeat(120)}`;
    const folded = foldIcalLine(longLine);
    assert.ok(folded.includes('\r\n '), 'Long iCal lines must fold with CRLF+SPACE');

    const ics = serializeIcsCalendar({
        calendarName: 'Test Cal',
        events: [{ uid: 'u1@sb', summary: injected, startsAt: '2026-12-30T09:00:00Z', endsAt: '2026-12-30T10:00:00Z' }]
    });
    assert.ok(ics.includes('\r\n'), 'iCal must use CRLF line endings');
    assert.ok(!ics.includes('\r\nSUMMARY:FAKE_INJECTED'), 'Injected SUMMARY property must NOT appear');

    const csv = buildCsvBuffer(['Name', 'Note'], [['=CMD|\' /C calc\'!A0', '+1+1'], ['-2+3', '@SUM(A1:A2)']]).toString('utf8');
    assert.ok(csv.includes('"\'=CMD|'), 'Leading = must be neutralized');
    assert.ok(csv.includes('"\'+1+1"'), 'Leading + must be neutralized');
    assert.ok(csv.includes('"\'-2+3"'), 'Leading - must be neutralized');
    assert.ok(csv.includes('"\'@SUM(A1:A2)"'), 'Leading @ must be neutralized');
});

test('Module 6 Integration — Webhook delivery, HMAC verify, redirect block, retry/DLQ, exports & iCal feeds', async (t) => {
    const runTag = `m6-${crypto.randomUUID().slice(0, 8)}`;
    const fixtures = createTestFixtureContext(query);
    const createdDriveIds = [];

    // Local mock webhook receiver server (flips between 200, 500, and 302 redirect!)
    let receiverMode = '200';
    const receivedRequests = [];
    const mockReceiver = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            receivedRequests.push({ url: req.url, headers: req.headers, rawBody });
            if (receiverMode === '302') {
                res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
                res.end('redirect');
                return;
            }
            if (receiverMode === '500') {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'downstream failure' }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ received: true }));
        });
    });
    await new Promise((r) => mockReceiver.listen(0, '127.0.0.1', r));
    const receiverPort = mockReceiver.address().port;
    const receiverUrl = `http://127.0.0.1:${receiverPort}/hook`;

    // Test API server (allowLocalHttp: true strictly for local mock receiver tests)
    const app = express();
    app.use(express.json());
    app.use('/api/webhooks', fakeAuth, createWebhooksRouter({ allowLocalHttp: true }));
    app.use('/api/calendar', createCalendarFeedsRouter({ authenticateToken: fakeAuth }));
    app.use('/api/reports', fakeAuth, createReportsRouter({}));
    app.use(errorHandler);
    const apiSrv = http.createServer(app);
    await new Promise((r) => apiSrv.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${apiSrv.address().port}`;

    t.after(async () => {
        await new Promise((r) => apiSrv.close(r));
        await new Promise((r) => mockReceiver.close(r));
        try {
            if (createdDriveIds.length) {
                await query('DELETE FROM placement_drives WHERE id = ANY($1::uuid[])', [createdDriveIds]).catch(() => {});
            }
            await fixtures.cleanup();
        } finally {
            try {
                const { getBullMqManager } = await import('../services/queue/bullmqAdapter.js');
                await getBullMqManager().closeAll();
            } catch {}
            await pool.end().catch(() => {});
        }
    });

    const req = async (path, { method = 'GET', token = null, body = undefined } = {}) => {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`${baseUrl}${path}`, {
            method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
        });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch { json = null; }
        return { status: res.status, headers: res.headers, text, data: json };
    };

    const collegeA = await fixtures.createCollegeFixture({ name: `${runTag} College A` });
    const collegeB = await fixtures.createCollegeFixture({ name: `${runTag} College B` });
    const student = await fixtures.createStudentFixture({ name: `${runTag} Student`, branch: 'CSE', targetRole: 'Backend Developer' });
    await query('UPDATE student_profiles SET cohort_year = 2026 WHERE user_id = $1', [student.id]);

    const tokA = makeToken(collegeA.id, collegeA.email, 'college');
    const tokB = makeToken(collegeB.id, collegeB.email, 'college');
    const tokS = makeToken(student.id, student.email, 'student');

    // Role guards
    assert.equal((await req('/api/webhooks')).status, 401);
    assert.equal((await req('/api/webhooks', { token: tokS })).status, 403);

    // 1. Create webhook endpoint (secret returned strictly ONCE)
    const epCreate = await req('/api/webhooks', {
        method: 'POST', token: tokA,
        body: { name: 'ERP Receiver', url: receiverUrl, events: ['drive.created', 'offer.accepted'], maxRetries: 2 }
    });
    assert.equal(epCreate.status, 201);
    const epId = epCreate.data.endpoint.id;
    const rawSecret = epCreate.data.signingSecret;
    assert.ok(rawSecret.startsWith('sbwh_'));

    // GET never exposes secret_encrypted or secret_hash
    const epGet = await req(`/api/webhooks/${epId}`, { token: tokA });
    assert.equal(epGet.status, 200);
    assert.ok(!JSON.stringify(epGet.data).includes(rawSecret));
    assert.equal(epGet.data.endpoint.secret_encrypted, undefined);
    assert.equal(epGet.data.endpoint.secret_hash, undefined);

    // Cross-college cannot access or delete endpoint
    assert.equal((await req(`/api/webhooks/${epId}`, { token: tokB })).status, 404);
    assert.equal((await req(`/api/webhooks/${epId}`, { method: 'DELETE', token: tokB })).status, 404);

    // 2. Test Ping & HMAC-SHA256 verification against exact received raw body
    const ping = await req(`/api/webhooks/${epId}/test`, { method: 'POST', token: tokA });
    assert.equal(ping.status, 200);
    assert.equal(ping.data.delivered, true);
    assert.equal(receivedRequests.length, 1);
    const r0 = receivedRequests[0];
    assert.equal(
        verifyWebhookSignature({
            secret: rawSecret,
            timestamp: r0.headers['x-skillbridge-timestamp'],
            rawBody: r0.rawBody,
            signature: r0.headers['x-skillbridge-signature']
        }).valid,
        true
    );

    // 3. Event subscription filtering + duplicate eventId idempotency
    const unsub = await emitWebhookEvent({
        ownerUserId: collegeA.id,
        eventType: 'candidate.shortlisted',
        data: { test: true },
        deliverNow: true,
        allowLocalHttp: true
    });
    assert.equal(unsub.created, 0, 'Endpoint did not subscribe to candidate.shortlisted');

    const evtId = `evt_${runTag}_dedupe`;
    const sub1 = await emitWebhookEvent({
        ownerUserId: collegeA.id,
        eventType: 'drive.created',
        eventId: evtId,
        data: { driveId: 'd-1', companyName: 'Acme' },
        deliverNow: true,
        allowLocalHttp: true
    });
    const subDup = await emitWebhookEvent({
        ownerUserId: collegeA.id,
        eventType: 'drive.created',
        eventId: evtId,
        data: { driveId: 'd-1', companyName: 'Acme' },
        deliverNow: true,
        allowLocalHttp: true
    });
    assert.equal(sub1.created, 1);
    assert.equal(subDup.created, 0, 'Duplicate eventId must not create a second delivery row');

    // 4. Redirect SSRF blocking (302 must fail closed, never follow!)
    receiverMode = '302';
    const redirPing = await req(`/api/webhooks/${epId}/test`, { method: 'POST', token: tokA });
    assert.equal(redirPing.data.delivered, false);
    assert.match(redirPing.data.delivery.error_message, /redirect/i);

    // 5. Failure -> retrying -> manual retry succeeds once mock flips back to 200
    receiverMode = '500';
    const failPing = await req(`/api/webhooks/${epId}/test`, { method: 'POST', token: tokA });
    assert.equal(failPing.data.delivered, false);
    assert.equal(failPing.data.delivery.status, 'retrying');
    const retryId = failPing.data.delivery.id;

    // Secret never leaked in delivery logs
    const delList = await req(`/api/webhooks/${epId}/deliveries`, { token: tokA });
    assert.ok(!JSON.stringify(delList.data).includes(rawSecret));

    receiverMode = '200';
    const manualRetry = await req(`/api/webhooks/deliveries/${retryId}/retry`, { method: 'POST', token: tokA });
    assert.equal(manualRetry.status, 200);
    assert.equal(manualRetry.data.delivered, true);

    // Rotate secret -> returns new secret
    const rot = await req(`/api/webhooks/${epId}/rotate-secret`, { method: 'POST', token: tokA });
    assert.equal(rot.status, 200);
    assert.notEqual(rot.data.signingSecret, rawSecret);

    // 6. Placement & NAAC/NBA Reports (JSON + CSV + PDF)
    const driveRes = await query(
        `INSERT INTO placement_drives (college_user_id, company_name, role_title, drive_date, package_lpa, status, location)
         VALUES ($1, $2, 'Backend Engineer', CURRENT_DATE + 15, 14.5, 'open', 'Pune Campus')
         RETURNING id`,
        [collegeA.id, `=FORMULA_${runTag}`]
    );
    createdDriveIds.push(driveRes.rows[0].id);

    const plJson = await req('/api/reports/college/placements', { token: tokA });
    assert.equal(plJson.status, 200);
    assert.equal(plJson.data.totals.totalDrives, 1);
    const plCsv = await req('/api/reports/college/placements.csv', { token: tokA });
    assert.equal(plCsv.status, 200);
    assert.ok(plCsv.text.includes(`'=FORMULA_${runTag}`), 'Placement CSV must neutralize formula injection');
    const plPdf = await req('/api/reports/college/placements.pdf', { token: tokA });
    assert.equal(plPdf.status, 200);
    assert.ok(plPdf.text.startsWith('%PDF-'), 'Placement PDF must start with %PDF-');

    const naacJson = await req('/api/reports/college/naac-nba', { token: tokA });
    assert.equal(naacJson.status, 200);
    assert.ok(naacJson.data.disclaimer.includes('NOT officially approved'), 'NAAC/NBA disclaimer required');
    const naacPdf = await req('/api/reports/college/naac-nba.pdf', { token: tokA });
    assert.equal(naacPdf.status, 200);
    assert.ok(naacPdf.text.startsWith('%PDF-'));
    // College B sees 0 drives in its own report
    const plB = await req('/api/reports/college/placements', { token: tokB });
    assert.equal(plB.data.totals.totalDrives, 0);

    // 7. iCalendar Feed Token lifecycle (create -> fetch .ics -> rotate invalidates old -> revoke -> 410)
    const feedCreate = await req('/api/calendar/feeds', {
        method: 'POST', token: tokA, body: { label: 'College Drives', expiryDays: 30 }
    });
    assert.equal(feedCreate.status, 201);
    const feedId = feedCreate.data.feed.id;
    const tok1 = feedCreate.data.subscriptionToken;

    const ics1 = await req(`/api/calendar/feeds/${tok1}.ics`);
    assert.equal(ics1.status, 200);
    assert.match(ics1.headers.get('content-type') || '', /text\/calendar/i);
    assert.ok(ics1.text.includes('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics1.text.includes('Backend Engineer'));

    // Rotate invalidates tok1
    const feedRot = await req(`/api/calendar/feeds/${feedId}/rotate`, { method: 'POST', token: tokA });
    const tok2 = feedRot.data.subscriptionToken;
    assert.equal((await req(`/api/calendar/feeds/${tok1}.ics`)).status, 404);
    assert.equal((await req(`/api/calendar/feeds/${tok2}.ics`)).status, 200);

    // Revoke returns 410
    await req(`/api/calendar/feeds/${feedId}`, { method: 'DELETE', token: tokA });
    assert.equal((await req(`/api/calendar/feeds/${tok2}.ics`)).status, 410);

    // Audit log populated
    const auditCnt = await query(
        `SELECT COUNT(*)::int AS cnt FROM audit_log WHERE user_id = $1 AND entity_type IN ('webhook_endpoint', 'webhook_delivery', 'placement_report', 'naac_nba_report', 'calendar_feed_token')`,
        [collegeA.id]
    );
    assert.ok(auditCnt.rows[0].cnt >= 6, `Expected >= 6 audit entries, got ${auditCnt.rows[0].cnt}`);
});
