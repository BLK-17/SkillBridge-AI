import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { query, pool, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';
import { authRouter } from '../routes/auth.js';
import { enrollmentRouter } from '../routes/enrollment.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { runSharedGeneration } from '../services/sharedSecurityStore.js';
import { accessTokenHash } from '../services/sessionSecurity.js';

const student = randomUUID(), other = randomUUID(), college = randomUUID(), college2 = randomUUID(), unverified = randomUUID();
const ids = [[student, 'student'], [other, 'student'], [college, 'college'], [college2, 'college'], [unverified, 'college']];
const tokens = new Set(), buckets = [], leases = [];
let servers = [], bases = [], enrollmentId;
const email = id => `${id}@example.invalid`;
function token(id = student, role = 'student', options = {}) {
    const value = jwt.sign({ userId: id, role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h', ...options }); tokens.add(value); return value;
}
async function request(path, method = 'GET', body, auth = token(), instance = 0) {
    const response = await fetch(bases[instance] + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json(), headers: response.headers };
}
async function invitation(id = student, owner = college) {
    const result = await request('/enrollment/invitations', 'POST', { email: email(id) }, token(owner, 'college'));
    assert.equal(result.status, 201, JSON.stringify(result.data)); return result.data;
}
test.before(async () => {
    for (const [id, role] of ids) await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)', [id, 'Readiness fixture', email(id), 'test-only', role]);
    for (const id of [college, college2]) await query("INSERT INTO college_verifications(college_id,verified_by,verification_reference) VALUES($1,'test operator','disposable test attestation')", [id]);
    const prefix = `readiness-${randomUUID()}:`;
    buckets.push(createHash('sha256').update(prefix + 'user:' + student).digest('hex'));
    for (let index = 0; index < 2; index++) {
        const app = express(); app.use(express.json());
        app.use('/auth', authRouter); app.use('/enrollment', enrollmentRouter);
        app.get('/private', authenticateToken, (_req, res) => res.json({ ok: true }));
        app.get('/limited', authenticateToken, rateLimit({ max: 3, keyBy: 'user', prefix, backend: 'postgres' }), (_req, res) => res.json({ ok: true }));
        app.get('/store-only', rateLimit({ max: 3, prefix: prefix + 'store:', backend: 'postgres' }), (_req, res) => res.json({ ok: true }));
        app.use(errorHandler);
        const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
        servers.push(server); bases.push(`http://127.0.0.1:${server.address().port}`);
    }
});

test('logout durably rejects the same token on a second API instance and preserves a separate session', async () => {
    const first = token(), second = token();
    assert.equal((await request('/private', 'GET', null, first, 1)).status, 200);
    assert.equal((await request('/auth/logout', 'POST', {}, first)).status, 200);
    assert.equal((await request('/private', 'GET', null, first, 1)).status, 401);
    assert.equal((await request('/private', 'GET', null, second, 1)).status, 200);
    const saved = (await query('SELECT token_hash FROM revoked_access_tokens WHERE token_hash=$1', [accessTokenHash(first)])).rows[0];
    assert.ok(saved); assert.notEqual(saved.token_hash, first);
    assert.equal((await request('/private', 'GET', null, token(student, 'student', { expiresIn: -1 }))).status, 401);
    assert.equal((await request('/private', 'GET', null, 'altered-token')).status, 401);
});

test('shared security-store outage fails closed for protected requests and logout', async t => {
    t.mock.method(pool, 'query', async () => { throw new Error('Injected shared-store outage'); });
    assert.equal((await request('/private')).status, 503);
    assert.equal((await request('/auth/logout', 'POST', {})).status, 503);
    assert.equal((await request('/store-only')).status, 503);
});

test('two independent rate limiter instances enforce one atomic per-user budget', async () => {
    const auth = token();
    const results = await Promise.all(Array.from({ length: 8 }, (_, index) => request('/limited', 'GET', null, auth, index % 2)));
    assert.equal(results.filter(result => result.status === 200).length, 3);
    assert.equal(results.filter(result => result.status === 429).length, 5);
    assert.ok(results.filter(result => result.status === 429).every(result => Number(result.headers.get('retry-after')) > 0));
});

test('two shared generation coordinators execute once and store only an encrypted short-lived result', async () => {
    const key = createHash('sha256').update(randomUUID()).digest('hex'); leases.push(key);
    let calls = 0;
    const loader = async () => { calls++; await new Promise(resolve => setTimeout(resolve, 200)); return { content: 'Private fixture answer' }; };
    const results = await Promise.all([runSharedGeneration(key, loader), runSharedGeneration(key, loader)]);
    assert.equal(calls, 1); assert.deepEqual(results[0], results[1]);
    const row = (await query('SELECT * FROM ai_generation_leases WHERE request_hash=$1', [key])).rows[0];
    assert.doesNotMatch(row.encrypted_result, /Private fixture answer/);
    assert.ok(new Date(row.expires_at).getTime() - Date.now() <= 5000);
});

test('shared generation failure releases its lease for retry', async () => {
    const key = createHash('sha256').update(randomUUID()).digest('hex'); leases.push(key);
    await assert.rejects(runSharedGeneration(key, async () => { throw new Error('Injected provider failure'); }), /Injected provider failure/);
    assert.equal((await query('SELECT request_hash FROM ai_generation_leases WHERE request_hash=$1', [key])).rows.length, 0);
    assert.equal((await runSharedGeneration(key, async () => ({ content: 'Recovered' }))).content, 'Recovered');
});

test('expired generation leases recover and the shared pending set has a hard capacity bound', async () => {
    const expired = createHash('sha256').update(randomUUID()).digest('hex'); leases.push(expired);
    await query("INSERT INTO ai_generation_leases(request_hash,owner_id,state,expires_at) VALUES($1,$2,'pending',NOW()-INTERVAL '1 minute')", [expired, randomUUID()]);
    assert.equal((await runSharedGeneration(expired, async () => ({ content: 'Recovered stale lease' }))).content, 'Recovered stale lease');
    const pending = Array.from({ length: 256 }, () => createHash('sha256').update(randomUUID()).digest('hex'));
    leases.push(...pending);
    await query("INSERT INTO ai_generation_leases(request_hash,owner_id,state,expires_at) SELECT unnest($1::text[]),$2,'pending',NOW()+INTERVAL '1 minute'", [pending, randomUUID()]);
    const overflow = createHash('sha256').update(randomUUID()).digest('hex'); leases.push(overflow);
    try { await assert.rejects(runSharedGeneration(overflow, async () => ({ content: 'Must not run' })), error => error.code === 'AI_BUSY'); }
    finally { await query('DELETE FROM ai_generation_leases WHERE request_hash=ANY($1::text[])', [pending]); }
});

test('only verified colleges issue invitations and only the addressed student can accept', async () => {
    assert.equal((await request('/enrollment/invitations', 'POST', { email: email(student) }, token(unverified, 'college'))).status, 403);
    assert.equal((await request('/enrollment/invitations', 'POST', { email: email(student) })).status, 403);
    assert.equal((await request('/enrollment', 'GET', null, null)).status, 401);
    const invite = await invitation();
    assert.equal((await request('/enrollment/accept', 'POST', { token: invite.token, consent: true }, token(other))).status, 404);
    assert.equal((await request('/enrollment/accept', 'POST', { token: invite.token, consent: false })).status, 400);
    const accepted = await request('/enrollment/accept', 'POST', { token: invite.token, consent: true, studentId: other });
    assert.equal(accepted.status, 201); enrollmentId = accepted.data.enrollment.id;
    assert.equal(accepted.data.enrollment.student_id, student); assert.equal(accepted.data.enrollment.status, 'pending');
    assert.equal((await request('/enrollment/accept', 'POST', { token: invite.token, consent: true })).status, 409);
});

test('approval is institution-scoped and student data requires current consent and approval', async () => {
    assert.equal((await request(`/enrollment/${enrollmentId}/student`, 'GET', null, token(college, 'college'))).status, 404);
    assert.equal((await request(`/enrollment/${enrollmentId}`, 'PATCH', { action: 'approve' }, token(college2, 'college'))).status, 404);
    assert.equal((await request(`/enrollment/${enrollmentId}`, 'PATCH', { action: 'approve' })).status, 400);
    assert.equal((await request(`/enrollment/${enrollmentId}`, 'PATCH', { action: 'approve' }, token(college, 'college'))).status, 200);
    assert.equal((await request(`/enrollment/${enrollmentId}/student`, 'GET', null, token(college, 'college'))).status, 200);
    assert.equal((await request(`/enrollment/${enrollmentId}/student`, 'GET', null, token(college2, 'college'))).status, 404);
    assert.equal((await request('/enrollment', 'GET', null, token(college2, 'college'))).data.enrollments.length, 0);
    await request(`/enrollment/${enrollmentId}`, 'PATCH', { action: 'revoke' });
    assert.equal((await request(`/enrollment/${enrollmentId}/student`, 'GET', null, token(college, 'college'))).status, 404);
    const record = (await request('/enrollment', 'GET', null, token(college, 'college'))).data.enrollments[0];
    assert.equal(record.student_name, null); assert.equal(record.student_email, null);
    assert.equal((await query('SELECT count(*)::int AS n FROM enrollment_events WHERE enrollment_id=$1', [enrollmentId])).rows[0].n, 3);
});

test('expired and invalid invitations have explicit client errors', async () => {
    const invite = await invitation();
    await query("UPDATE college_enrollment_invitations SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [invite.invitation.id]);
    assert.equal((await request('/enrollment/accept', 'POST', { token: invite.token, consent: true })).status, 410);
    assert.equal((await request('/enrollment/accept', 'POST', { token: 'invalid', consent: true })).status, 400);
});

test('concurrent invitations from different colleges cannot create duplicate active enrollment', async () => {
    const first = await invitation(), second = await invitation(student, college2);
    const results = await Promise.all([first, second].map(invite => request('/enrollment/accept', 'POST', { token: invite.token, consent: true })));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    const active = results.find(result => result.status === 201).data.enrollment;
    await request(`/enrollment/${active.id}`, 'PATCH', { action: 'reject' }, token(active.college_id, 'college'));
    assert.equal((await query('SELECT status,sharing_consent FROM college_enrollments WHERE id=$1', [active.id])).rows[0].status, 'rejected');
});

test('revoking institution verification immediately denies new invitations and enrolled student reads', async () => {
    const invite = await invitation(other);
    const accepted = await request('/enrollment/accept', 'POST', { token: invite.token, consent: true }, token(other));
    await request(`/enrollment/${accepted.data.enrollment.id}`, 'PATCH', { action: 'approve' }, token(college, 'college'));
    await query('UPDATE college_verifications SET revoked_at=NOW() WHERE college_id=$1', [college]);
    assert.equal((await request(`/enrollment/${accepted.data.enrollment.id}/student`, 'GET', null, token(college, 'college'))).status, 404);
    assert.equal((await request('/enrollment/invitations', 'POST', { email: email(student) }, token(college, 'college'))).status, 403);
});

test.after(async () => {
    try {
        for (const server of servers) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
        await query('DELETE FROM revoked_access_tokens WHERE token_hash=ANY($1::text[])', [[...tokens].map(accessTokenHash)]);
        await query('DELETE FROM security_rate_windows WHERE bucket=ANY($1::text[])', [buckets]);
        await query('DELETE FROM ai_generation_leases WHERE request_hash=ANY($1::text[])', [leases]);
        await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[student, other]]);
        await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[college, college2, unverified]]);
    } finally { await closeDatabase(); }
});
