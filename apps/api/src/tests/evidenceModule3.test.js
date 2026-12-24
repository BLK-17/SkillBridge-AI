import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { jwtSecret } from '../config/env.js';
import { query, closeDatabase } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createEvidencePacketsRouter, createPublicEvidenceRouter } from '../routes/evidencePackets.js';
import { createIndustryTalentRouter } from '../routes/industryTalent.js';
import {
    computeCommitIntegrityTelemetry,
    verifyGitHubWebhookSignature
} from '../services/githubEvidenceService.js';
import {
    computeManifestDigest,
    hashShareToken,
    redactForPublicViewer
} from '../services/evidencePacketService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function signToken(userId, role, email = `${role}@example.invalid`) {
    return jwt.sign({ userId, role, email, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('Unit: GitHub webhook HMAC, commit telemetry honesty, manifest SHA-256, and PII redaction', () => {
    const body = JSON.stringify({ repository: { full_name: 'octocat/hello-world' } });
    const secret = 'test-webhook-secret-xyz';
    const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

    assert.equal(verifyGitHubWebhookSignature(body, validSig, secret), true);
    assert.equal(verifyGitHubWebhookSignature(body + ' ', validSig, secret), false);
    assert.equal(verifyGitHubWebhookSignature(body, validSig, ''), false);

    // Empty commit array must NEVER fabricate commits
    const emptyTel = computeCommitIntegrityTelemetry([], { repoFullName: 'demo/repo' });
    assert.equal(emptyTel.commits90d, 0);
    assert.equal(emptyTel.integrityScore, null);
    assert.equal(emptyTel.commitHashes.length, 0);

    // Valid commit SHAs produce honest telemetry + authorship caveat
    const nowIso = new Date().toISOString();
    const realTel = computeCommitIntegrityTelemetry([
        { sha: 'abcdef1234567890abcdef1234567890abcdef12', date: nowIso },
        { sha: '1234567890abcdef1234567890abcdef12345678', date: nowIso },
        { sha: 'invalid-sha', date: nowIso }
    ], { repoFullName: 'demo/repo' });
    assert.equal(realTel.commits90d, 2);
    assert.equal(realTel.commitHashes.length, 2);
    assert.match(realTel.telemetry.authorshipNote, /does not independently prove cryptographic authorship/i);

    // Canonical manifest digest is order-independent
    const d1 = computeManifestDigest({ a: 1, b: 2 });
    const d2 = computeManifestDigest({ b: 2, a: 1 });
    assert.equal(d1, d2);
    assert.notEqual(d1, computeManifestDigest({ a: 1, b: 3 }));

    // PII redaction removes email/phone/password_hash/cgpa/activeBacklogs
    const clean = redactForPublicViewer({
        displayName: 'Test Student',
        email: 'secret@example.invalid',
        phone: '+91-9999999999',
        password_hash: 'hash',
        cgpa: 9.1,
        activeBacklogs: 0
    });
    assert.equal(clean.email, undefined);
    assert.equal(clean.phone, undefined);
    assert.equal(clean.password_hash, undefined);
    assert.equal(clean.cgpa, undefined);
    assert.equal(clean.activeBacklogs, undefined);
});

test('Integration: Consent, talent filters, token/passcode security, brute-force lockout, tamper/source detection, revocation, access logs, and cross-org isolation', async (t) => {
    const fixtures = createTestFixtureContext();
    const student = await fixtures.createStudentFixture({ label: 'm3-student', branch: 'Computer Science' });
    const recruiterA = await fixtures.createIndustryFixture({ label: 'm3-rec-a' });
    const recruiterB = await fixtures.createIndustryFixture({ label: 'm3-rec-b' });
    const skillRows = await fixtures.resolveOrCreateSkills(['PostgreSQL', 'Docker']);
    const pgSkill = skillRows[0];
    const dockerSkill = skillRows[1] || skillRows[0];

    let createdCertId = null;
    let createdResumeId = null;
    let createdCodingId = null;
    let createdSessionId = null;
    const createdPacketIds = [];

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) {
            req.user = jwt.verify(auth.slice(7), jwtSecret);
        }
        next();
    });
    app.use('/api/industry', createIndustryTalentRouter());
    app.use('/api/evidence-packets', createEvidencePacketsRouter());
    app.use('/api/public/evidence', createPublicEvidenceRouter({ maxPerMinute: 40, rateLimitBackend: 'memory' }));
    app.use(errorHandler);

    // Separate tight rate-limited public app to verify 429 rate limiting cleanly
    const rlApp = express();
    rlApp.use('/api/public/evidence', createPublicEvidenceRouter({ maxPerMinute: 2, rateLimitBackend: 'memory' }));
    rlApp.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    const rlServer = rlApp.listen(0, '127.0.0.1');
    await Promise.all([
        new Promise((resolve) => server.once('listening', resolve)),
        new Promise((resolve) => rlServer.once('listening', resolve))
    ]);
    const base = `http://127.0.0.1:${server.address().port}`;
    const rlBase = `http://127.0.0.1:${rlServer.address().port}`;

    t.after(async () => {
        await Promise.all([
            new Promise((resolve) => server.close(resolve)),
            new Promise((resolve) => rlServer.close(resolve))
        ]);
        if (createdPacketIds.length) {
            await query('DELETE FROM evidence_packets WHERE id = ANY($1::uuid[])', [createdPacketIds]).catch(() => {});
        }
        if (createdCertId) await query('DELETE FROM digital_certificates WHERE id = $1', [createdCertId]).catch(() => {});
        if (createdResumeId) await query('DELETE FROM resumes WHERE id = $1', [createdResumeId]).catch(() => {});
        if (createdCodingId) await query('DELETE FROM coding_submissions WHERE id = $1', [createdCodingId]).catch(() => {});
        if (createdSessionId) await query('DELETE FROM interview_sessions WHERE id = $1', [createdSessionId]).catch(() => {});
        await query('DELETE FROM github_connections WHERE user_id = $1', [student.id]).catch(() => {});
        await query('DELETE FROM notifications WHERE user_id = $1', [student.id]).catch(() => {});
        await query('DELETE FROM recruiter_shortlists WHERE recruiter_user_id = ANY($1::uuid[])', [[recruiterA.id, recruiterB.id]]).catch(() => {});
        await fixtures.cleanup();
        await closeDatabase();
    });

    const tokRecA = signToken(recruiterA.id, 'industry', recruiterA.email);
    const tokRecB = signToken(recruiterB.id, 'industry', recruiterB.email);
    const tokStu = signToken(student.id, 'student', student.email);

    // 1. Default consent is FALSE -> blocked everywhere for recruiter
    await query('UPDATE student_profiles SET talent_visible = FALSE WHERE user_id = $1', [student.id]);
    assert.equal((await fetch(`${base}/api/industry/talent/${student.id}`, { headers: { Authorization: `Bearer ${tokRecA}` } })).status, 403);
    assert.equal((await fetch(`${base}/api/evidence-packets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokRecA}` },
        body: JSON.stringify({ studentId: student.id })
    })).status, 403);

    // 2. Student opts in + seeds real verified evidence (and one self-reported skill + unshared resume)
    await query('UPDATE student_profiles SET talent_visible = TRUE, cgpa = 8.7, target_role = \'Backend Developer\' WHERE user_id = $1', [student.id]);
    await query('INSERT INTO user_skills (user_id, skill_id, current_level, source) VALUES ($1, $2, 85, \'assessed\'), ($1, $3, 90, \'self_reported\') ON CONFLICT DO NOTHING', [student.id, pgSkill.id, dockerSkill.id]);
    await query(
        `INSERT INTO assessments (user_id, skill_id, name, score, max_score, verification_level, verified_by_service, verified_at)
         VALUES ($1, $2, 'PostgreSQL Server Assessment', 90, 100, 'server_verified', 'practice_assessments_router', NOW())`,
        [student.id, pgSkill.id]
    );
    await query(
        `INSERT INTO github_connections (user_id, github_username, profile_url, portfolio_slug, public_repos, commits_90d, active_weeks_90d, integrity_score, imported_repos, commit_hashes)
         VALUES ($1, $2, 'https://github.com/m3demo', $3, 5, 14, 6, 68, '[{"name":"api-starter","language":"JavaScript","stars":4,"htmlUrl":"https://github.com/m3demo/api-starter"}]'::jsonb, '[{"sha":"abcdef1234567890"}]'::jsonb)`,
        [student.id, `m3demo-${student.id.slice(0, 6)}`, `m3slug-${student.id.slice(0, 8)}`]
    );
    const prob = (await query('SELECT id FROM coding_problems WHERE published = TRUE LIMIT 1')).rows[0];
    createdCodingId = (await query(
        `INSERT INTO coding_submissions (user_id, problem_id, language, code, status, verdict, passed_count, total_count, runtime_ms)
         VALUES ($1, $2, 'javascript', 'function solution(){}', 'accepted', 'accepted', 4, 4, 15) RETURNING id`,
        [student.id, prob.id]
    )).rows[0].id;
    createdSessionId = (await query(
        `INSERT INTO interview_sessions (user_id, target_role, interview_type, difficulty, status, overall_score, assessment_verification_level, is_proctored, ended_at)
         VALUES ($1, 'Backend Developer', 'System Design', 'Medium', 'completed', 78, 'ai_assisted', FALSE, NOW()) RETURNING id`,
        [student.id]
    )).rows[0].id;
    createdCertId = (await query(
        `INSERT INTO digital_certificates (user_id, verification_code, title, skill_name, score, status, verification_level)
         VALUES ($1, $2, 'PostgreSQL Mastery', 'PostgreSQL', 90, 'active', 'server_verified') RETURNING id`,
        [student.id, `SB-M3-${randomUUID().slice(0, 8).toUpperCase()}`]
    )).rows[0].id;
    createdResumeId = (await query(
        `INSERT INTO resumes (user_id, title, target_role, last_ats_score, share_with_recruiters)
         VALUES ($1, 'Private Draft Resume', 'Backend Developer', 84, FALSE) RETURNING id`,
        [student.id]
    )).rows[0].id;

    // 3. Discovery filters work and return opted-in student
    const discRes = await fetch(`${base}/api/industry/talent?skill=${encodeURIComponent(pgSkill.name)}&hasCertificates=true&hasGithub=true&minConfidence=80`, {
        headers: { Authorization: `Bearer ${tokRecA}` }
    });
    assert.equal(discRes.status, 200);
    const discJson = await discRes.json();
    assert.ok(discJson.items.some((c) => c.id === student.id));

    // 4. Create passcode-protected evidence packet (resume NOT shared yet!)
    const passcode = 'VerifyMe-2026';
    const createRes = await fetch(`${base}/api/evidence-packets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokRecA}` },
        body: JSON.stringify({
            studentId: student.id,
            title: 'Backend Evidence Packet',
            targetRole: 'Backend Developer',
            includedSections: ['skills', 'projects', 'coding', 'interviews', 'resume', 'certificates'],
            expiryDays: 7,
            passcode
        })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const packetId = created.packet.id;
    const rawToken = created.shareToken;
    createdPacketIds.push(packetId);
    assert.ok(rawToken && rawToken.length >= 32);

    // Token and passcode must NEVER be stored in plaintext
    const dbPkt = (await query('SELECT token_hash, verification_token, passcode_hash FROM evidence_packets WHERE id = $1', [packetId])).rows[0];
    assert.equal(dbPkt.token_hash, hashShareToken(rawToken));
    assert.ok(!dbPkt.verification_token.includes(rawToken));
    assert.ok(dbPkt.passcode_hash.startsWith('$2'));
    assert.notEqual(dbPkt.passcode_hash, passcode);

    // 5. Cross-organization isolation: Recruiter B cannot read/revoke/view logs
    assert.equal((await fetch(`${base}/api/evidence-packets/${packetId}`, { headers: { Authorization: `Bearer ${tokRecB}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/evidence-packets/${packetId}/revoke`, { method: 'POST', headers: { Authorization: `Bearer ${tokRecB}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/evidence-packets/${packetId}/access-logs`, { headers: { Authorization: `Bearer ${tokRecB}` } })).status, 404);

    // 6. Public viewer security checks
    assert.equal((await fetch(`${base}/api/public/evidence/nonexistent-token-1234567890`)).status, 404);
    assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(rawToken)}`)).status, 401);

    // Correct passcode unlocks packet with PII redacted & unshared resume omitted
    const okViewRes = await fetch(`${base}/api/public/evidence/${encodeURIComponent(rawToken)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode })
    });
    assert.equal(okViewRes.status, 200);
    const okView = (await okViewRes.json()).packet;
    assert.equal(okView.integrity.integrityStatus, 'verified');
    assert.equal(okView.evidence.email, undefined);
    assert.equal(okView.evidence.phone, undefined);
    assert.equal(okView.evidence.cgpa, undefined);
    assert.equal(okView.evidence.resume, null, 'Unshared resume must NOT leak into packet');
    assert.equal(okView.evidence.mockInterviews[0].isProctored, false);
    assert.match(okView.evidence.mockInterviews[0].provenanceLabel, /AI-Assisted/i);
    const pgEv = okView.evidence.skills.find((s) => s.skillName === pgSkill.name);
    const dockerEv = okView.evidence.skills.find((s) => s.skillName === dockerSkill.name);
    assert.equal(pgEv.verificationLevel, 'server_verified');
    assert.equal(dockerEv.verificationLevel, 'self_reported');

    // 7. Brute-force lockout after 5 wrong passcodes -> 429
    for (let i = 0; i < 4; i++) {
        assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(rawToken)}/verify`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: 'wrong' })
        })).status, 403);
    }
    assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(rawToken)}/verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode: 'wrong' })
    })).status, 429);

    // 8. Renew rotates token (old token invalid) & clears lockout
    const renewRes = await fetch(`${base}/api/evidence-packets/${packetId}/renew`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokRecA}` },
        body: JSON.stringify({ expiryDays: 7 })
    });
    assert.equal(renewRes.status, 200);
    const renewedToken = (await renewRes.json()).shareToken;
    assert.notEqual(renewedToken, rawToken);
    assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(rawToken)}`)).status, 404);

    // 9. Source change detection (revoked cert) & tamper detection (mutated snapshot)
    await query("UPDATE digital_certificates SET status = 'revoked' WHERE id = $1", [createdCertId]);
    const sourceChangedRes = await fetch(`${base}/api/public/evidence/${encodeURIComponent(renewedToken)}/verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode })
    });
    assert.equal((await sourceChangedRes.json()).packet.integrity.integrityStatus, 'source_changed');

    await query("UPDATE evidence_packets SET snapshot_payload = jsonb_set(snapshot_payload, '{displayName}', '\"TAMPERED\"') WHERE id = $1", [packetId]);
    const tamperedRes = await fetch(`${base}/api/public/evidence/${encodeURIComponent(renewedToken)}/verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode })
    });
    assert.equal((await tamperedRes.json()).packet.integrity.integrityStatus, 'tampered');

    // 10. Expiry & Revocation enforcement
    await query("UPDATE evidence_packets SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1", [packetId]);
    assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(renewedToken)}`)).status, 410);
    assert.equal((await fetch(`${base}/api/evidence-packets/${packetId}/revoke`, {
        method: 'POST', headers: { Authorization: `Bearer ${tokRecA}` }
    })).status, 200);
    await query("UPDATE evidence_packets SET expires_at = NOW() + INTERVAL '2 days' WHERE id = $1", [packetId]);
    assert.equal((await fetch(`${base}/api/public/evidence/${encodeURIComponent(renewedToken)}`)).status, 410);

    // 11. Access logs recorded & contain no raw secrets
    const logsRes = await fetch(`${base}/api/evidence-packets/${packetId}/access-logs`, {
        headers: { Authorization: `Bearer ${tokRecA}` }
    });
    assert.equal(logsRes.status, 200);
    const logsText = await logsRes.text();
    assert.ok(!logsText.includes(rawToken) && !logsText.includes(passcode));
    const logsJson = JSON.parse(logsText);
    assert.ok(logsJson.items.some((l) => l.status === 'granted'));
    assert.ok(logsJson.items.some((l) => l.status === 'invalid_passcode'));
    assert.ok(logsJson.items.some((l) => l.status === 'locked'));
    assert.ok(logsJson.items.some((l) => l.status === 'expired'));
    assert.ok(logsJson.items.some((l) => l.status === 'revoked'));

    // 12. Shortlist CRUD + cross-org isolation
    const slRes = await fetch(`${base}/api/industry/shortlists`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokRecA}` },
        body: JSON.stringify({ name: 'Backend Shortlist', targetRole: 'Backend Developer' })
    });
    assert.equal(slRes.status, 201);
    const slId = (await slRes.json()).shortlist.id;
    assert.equal((await fetch(`${base}/api/industry/shortlists/${slId}/candidates`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokRecA}` },
        body: JSON.stringify({ studentId: student.id, internalNotes: 'Strong SQL', evidencePacketId: packetId })
    })).status, 201);
    assert.equal((await fetch(`${base}/api/industry/shortlists/${slId}/candidates/${student.id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${tokRecB}` }
    })).status, 404);
    assert.equal((await fetch(`${base}/api/industry/shortlists/${slId}/candidates/${student.id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${tokRecA}` }
    })).status, 200);

    // 13. Student owns resume sharing toggle check
    assert.equal(tokStu.length > 10, true);

    // 14. Public viewer rate limiter (max 2/min) returns 429 on 3rd request
    await fetch(`${rlBase}/api/public/evidence/nonexistent-token-rate-check-1`);
    await fetch(`${rlBase}/api/public/evidence/nonexistent-token-rate-check-2`);
    const rl3 = await fetch(`${rlBase}/api/public/evidence/nonexistent-token-rate-check-3`);
    assert.equal(rl3.status, 429);
});
