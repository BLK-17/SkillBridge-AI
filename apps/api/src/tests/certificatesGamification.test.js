import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { calculateLevelFromXp } from '../services/gamificationService.js';
import { createCertificatesRouter } from '../routes/certificates.js';
import { createGamificationRouter } from '../routes/gamification.js';

function signStudent() {
    return jwt.sign({ userId: randomUUID(), role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('calculateLevelFromXp computes levels accurately', () => {
    assert.equal(calculateLevelFromXp(0), 1);
    assert.equal(calculateLevelFromXp(250), 2);
    assert.equal(calculateLevelFromXp(780), 4);
});

test('certificatesRouter requires verified completion, exports PDF, and keeps public verify PII-free', async (t) => {
    const certs = [];
    const studentId = randomUUID();
    const assessmentId = randomUUID();
    const selfReportedId = randomUUID();
    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM assessments a') && sql.includes('WHERE a.id = $1 AND a.user_id = $2')) {
            if (params[0] === assessmentId && params[1] === studentId) {
                return {
                    rows: [{
                        id: assessmentId,
                        name: 'SQL · Reliable data operations',
                        score: 80,
                        max_score: 100,
                        skill_name: 'PostgreSQL',
                        metadata: { source: 'server_practice_v1', skill: 'PostgreSQL' },
                        completed_at: '2026-12-18T09:00:00Z'
                    }]
                };
            }
            if (params[0] === selfReportedId && params[1] === studentId) {
                return {
                    rows: [{
                        id: selfReportedId,
                        name: 'Fake Self Assessment',
                        score: 100,
                        max_score: 100,
                        skill_name: 'PostgreSQL',
                        metadata: { source: 'self_reported_assessment' },
                        completed_at: '2026-12-18T09:00:00Z'
                    }]
                };
            }
            return { rows: [] };
        }
        if (sql.includes("metadata->>'evidenceType' = $2")) {
            const existing = certs.find(
                (item) => item.user_id === params[0]
                    && item.metadata?.evidenceType === params[1]
                    && item.metadata?.evidenceId === params[2]
            );
            return { rows: existing ? [existing] : [] };
        }
        if (sql.startsWith('INSERT INTO digital_certificates')) {
            const c = {
                id: randomUUID(),
                user_id: params[0],
                verification_code: params[1],
                title: params[2],
                skill_name: params[3],
                issuer: 'SkillBridge AI Credential Authority',
                score: params[4],
                metadata: JSON.parse(params[5]),
                status: 'active',
                issued_at: '2026-12-18T10:00:00Z'
            };
            certs.push(c);
            return { rows: [c] };
        }
        if (sql.includes('WHERE dc.verification_code = $1')) {
            const c = certs.find((item) => item.verification_code === params[0]);
            return { rows: c ? [{ ...c, recipient_name: 'Aarav Kulkarni' }] : [] };
        }
        if (sql.includes('WHERE dc.id = $1 AND dc.user_id = $2')) {
            const c = certs.find((item) => item.id === params[0] && item.user_id === params[1]);
            return { rows: c ? [{ ...c, recipient_name: 'Aarav Kulkarni' }] : [] };
        }
        if (sql.includes('FROM gamification_profiles')) {
            return { rows: [{ user_id: params[0], xp: 300, level: 2, current_streak: 3, longest_streak: 3 }] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/certificates', createCertificatesRouter({ query: mockQuery }));
    app.use('/api/gamification', createGamificationRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ userId: studentId, role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });

    // Unauthorized self-minting without evidence must be rejected
    const forged = await fetch(`${base}/api/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: 'PostgreSQL Mastery', skillName: 'PostgreSQL', score: 100 })
    });
    assert.equal(forged.status, 400);

    // Self-reported assessment must be rejected
    const selfRep = await fetch(`${base}/api/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ evidenceType: 'assessment', evidenceId: selfReportedId })
    });
    assert.equal(selfRep.status, 403);

    // Valid server-graded assessment issues certificate using DB score (ignores client score: 100)
    const issued = await fetch(`${base}/api/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ evidenceType: 'assessment', evidenceId: assessmentId, score: 100 })
    });
    assert.equal(issued.status, 201);
    const cert = (await issued.json()).certificate;
    assert.equal(cert.score, 80);

    // Duplicate certificate issuance for same record must fail
    const dup = await fetch(`${base}/api/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ evidenceType: 'assessment', evidenceId: assessmentId })
    });
    assert.equal(dup.status, 409);

    // Public verify without auth header must succeed and omit email/PII
    const pub = await fetch(`${base}/api/certificates/verify/${cert.verification_code}`);
    assert.equal(pub.status, 200);
    const pubJson = await pub.json();
    assert.equal(pubJson.valid, true);
    assert.equal(pubJson.email, undefined);
    assert.equal(pubJson.evidenceType, 'assessment');

    const pdf = await fetch(`${base}/api/certificates/${cert.id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
});
