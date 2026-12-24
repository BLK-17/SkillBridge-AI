import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { jwtSecret } from '../config/env.js';
import { authRouter } from '../routes/auth.js';
import { studentRouter } from '../routes/student.js';
import { createCollegeDrivesRouter } from '../routes/collegeDrives.js';
import { createCertificatesRouter } from '../routes/certificates.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { pool } from '../services/db.js';
import { createPlacementDrive } from '../services/placementDriveService.js';
import {
    buildInterviewSessionPdfReport,
    getInterviewAnalyticsSummary
} from '../services/interviewAnalyticsService.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const SQL_DIR = path.join(ROOT_DIR, 'apps/api/src/sql');

function parseSqlSchemaColumns() {
    const tables = new Map();
    const sqlFiles = fs.readdirSync(SQL_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const file of sqlFiles) {
        const sql = fs.readFileSync(path.join(SQL_DIR, file), 'utf8');
        for (const match of sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z_]+)\s*\(([\s\S]*?)\n\);/g)) {
            const tableName = match[1];
            const body = match[2];
            const cols = tables.get(tableName) || new Set();
            for (const rawLine of body.split('\n')) {
                const line = rawLine.trim().replace(/--.*$/, '').trim();
                if (!line || /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(line)) continue;
                const colMatch = line.match(/^([a-z_][a-z0-9_]*)\s+/i);
                if (colMatch) cols.add(colMatch[1].toLowerCase());
            }
            tables.set(tableName, cols);
        }
        for (const match of sql.matchAll(/ALTER TABLE\s+([a-z_]+)\s+([\s\S]*?);/g)) {
            const tableName = match[1];
            const cols = tables.get(tableName) || new Set();
            for (const addMatch of match[2].matchAll(/ADD COLUMN IF NOT EXISTS\s+([a-z_][a-z0-9_]*)/gi)) {
                cols.add(addMatch[1].toLowerCase());
            }
            tables.set(tableName, cols);
        }
    }
    return tables;
}

function assertAliasedColumnsExist(sql, schema, aliasMap) {
    for (const [alias, table] of Object.entries(aliasMap)) {
        const tableCols = schema.get(table);
        assert.ok(tableCols, `Table ${table} must exist in SQL migrations`);
        const regex = new RegExp(`\\b${alias}\\.([a-z_][a-z0-9_]*)\\b`, 'gi');
        for (const m of sql.matchAll(regex)) {
            const col = m[1].toLowerCase();
            if (!tableCols.has(col)) {
                const err = new Error(`column ${alias}.${col} does not exist on ${table}`);
                err.code = '42703';
                throw err;
            }
        }
    }
}

test('Task 1: GET /api/auth/me supports admin and all roles, blocks suspended, expired, invalid, and revoked tokens', async (t) => {
    const users = new Map();
    const revokedTokens = new Set();
    for (const role of ['student', 'college', 'industry', 'admin']) {
        const id = randomUUID();
        users.set(id, { id, name: `${role} user`, email: `${role}@example.invalid`, role, is_active: true });
    }
    const suspendedId = randomUUID();
    users.set(suspendedId, { id: suspendedId, name: 'Suspended Admin', email: 'suspended@example.invalid', role: 'admin', is_active: false });

    const origQuery = pool.query;
    t.mock.method(pool, 'query', async (sql, params = []) => {
        if (/FROM revoked_access_tokens/i.test(sql)) {
            return { rows: revokedTokens.has(params[0]) ? [{ 1: 1 }] : [] };
        }
        if (/INSERT INTO revoked_access_tokens/i.test(sql)) {
            revokedTokens.add(params[0]);
            return { rows: [] };
        }
        if (/FROM users\s+WHERE id = \$1/i.test(sql)) {
            const u = users.get(params[0]);
            return { rows: u ? [u] : [] };
        }
        if (/FROM security_rate_windows/i.test(sql)) return { rows: [] };
        return origQuery.call(pool, sql, params);
    });

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter);
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;

    // Valid token for all 4 roles including admin
    for (const [id, user] of users.entries()) {
        if (!user.is_active) continue;
        const token = jwt.sign({ userId: id, role: user.role, email: user.email, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
        const res = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        assert.equal(res.status, 200, `Expected 200 for role ${user.role}`);
        const body = await res.json();
        assert.equal(body.user.role, user.role);
        assert.equal(body.user.id, id);
    }

    // Suspended admin token must be blocked (403)
    const suspendedToken = jwt.sign({ userId: suspendedId, role: 'admin', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
    assert.equal((await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${suspendedToken}` } })).status, 403);

    // Invalid token -> 401
    assert.equal((await fetch(`${base}/api/auth/me`, { headers: { Authorization: 'Bearer not.a.jwt' } })).status, 401);

    // Expired token -> 401
    const expiredToken = jwt.sign({ userId: randomUUID(), role: 'admin', jti: randomUUID() }, jwtSecret, { expiresIn: -10 });
    assert.equal((await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${expiredToken}` } })).status, 401);

    // Revoked token -> 401 SESSION_REVOKED via /logout end-to-end
    const adminUser = [...users.values()].find((u) => u.role === 'admin' && u.is_active);
    const activeToken = jwt.sign({ userId: adminUser.id, role: 'admin', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
    const logoutRes = await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` }
    });
    assert.equal(logoutRes.status, 200);
    const revokedRes = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${activeToken}` } });
    assert.equal(revokedRes.status, 401);
    assert.equal((await revokedRes.json()).code, 'SESSION_REVOKED');

    // Admin self-registration remains forbidden
    const regAdmin = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Hacker', email: 'hack@example.invalid', password: 'Password123!', role: 'admin' })
    });
    assert.equal(regAdmin.status, 400);
});

test('Task 2: interviewAnalyticsService SQL matches real PostgreSQL migrations and surfaces DB errors', async () => {
    const schema = parseSqlSchemaColumns();
    const sessionId = randomUUID();
    const userId = randomUUID();

    const validatingQuery = async (sql) => {
        if (sql.includes('FROM interview_sessions s')) {
            assertAliasedColumnsExist(sql, schema, { s: 'interview_sessions', u: 'users' });
            return {
                rows: [{
                    id: sessionId,
                    user_id: userId,
                    target_role: 'Backend Developer',
                    interview_type: 'Technical',
                    difficulty: 'Medium',
                    duration: '30 min',
                    status: 'completed',
                    overall_score: 82,
                    feedback_summary: 'Solid database fundamentals.',
                    weak_skills: ['Indexing'],
                    evaluation_report: null,
                    created_at: '2026-12-20T10:00:00Z',
                    ended_at: '2026-12-20T10:30:00Z',
                    student_name: 'Aarav',
                    student_email: 'aarav@example.invalid'
                }]
            };
        }
        if (sql.includes('FROM interview_sessions')) {
            const cols = schema.get('interview_sessions');
            const selectMatch = sql.match(/SELECT([\s\S]*?)FROM interview_sessions/i);
            for (const rawCol of selectMatch[1].split(',')) {
                const col = rawCol.trim().toLowerCase();
                assert.ok(cols.has(col), `interview_sessions.${col} missing in migrations`);
            }
            return {
                rows: [{
                    id: sessionId,
                    target_role: 'Backend Developer',
                    interview_type: 'Technical',
                    difficulty: 'Medium',
                    duration: '30 min',
                    status: 'completed',
                    overall_score: 82,
                    feedback_summary: 'Good.',
                    weak_skills: ['Indexing'],
                    created_at: '2026-12-20T10:00:00Z',
                    ended_at: '2026-12-20T10:30:00Z'
                }]
            };
        }
        if (sql.includes('FROM interview_responses ir')) {
            assertAliasedColumnsExist(sql, schema, { ir: 'interview_responses', s: 'interview_sessions', iq: 'interview_questions' });
            return {
                rows: [{
                    session_id: sessionId,
                    score: 82,
                    feedback: 'Clear explanation',
                    weak_skills: ['Indexing'],
                    evaluation: { strengths: ['Clarity'], missingConcepts: ['Query plans'] },
                    question_text: 'How do transactions work?',
                    category: 'SQL · Medium',
                    created_at: '2026-12-20T10:15:00Z'
                }]
            };
        }
        if (sql.includes('FROM interview_questions iq')) {
            assertAliasedColumnsExist(sql, schema, { iq: 'interview_questions', ir: 'interview_responses' });
            return {
                rows: [{
                    order_index: 0,
                    question_text: 'How do transactions work?',
                    category: 'SQL · Medium',
                    response_text: 'They guarantee ACID semantics.',
                    score: 82,
                    feedback: 'Clear.',
                    weak_skills: ['Indexing'],
                    evaluation: { missingConcepts: ['Isolation levels'] }
                }]
            };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
    };

    const summary = await getInterviewAnalyticsSummary(userId, validatingQuery);
    assert.equal(summary.completedSessions, 1);
    assert.equal(summary.averageScore, 82);
    assert.equal(summary.topStrengths[0].label, 'Clarity');
    assert.ok(summary.topWeaknesses.some((w) => w.label === 'Query plans'));

    const pdf = await buildInterviewSessionPdfReport(sessionId, userId, validatingQuery);
    assert.ok(pdf.toString('latin1').startsWith('%PDF-1.4'));

    // Ensure DB errors are NOT swallowed silently
    await assert.rejects(
        () => getInterviewAnalyticsSummary(userId, async () => {
            throw Object.assign(new Error('column missing'), { code: '42703' });
        }),
        /column missing/
    );
});

test('Task 3: assessment metadata stripping and certificate verification rules block tampering', async (t) => {
    const studentId = randomUUID();
    const projectId = randomUUID();
    const interviewId = randomUUID();
    const lowInterviewId = randomUUID();
    const pendingProjectId = randomUUID();
    const codingId = randomUUID();

    const origQuery = pool.query;
    t.mock.method(pool, 'query', async (sql, params = []) => {
        if (/INSERT INTO assessments/i.test(sql)) {
            return {
                rows: [{
                    id: randomUUID(),
                    user_id: params[0],
                    name: params[1],
                    score: params[2],
                    max_score: params[3],
                    metadata: params[4],
                    completed_at: '2026-12-24T00:00:00Z'
                }]
            };
        }
        return origQuery.call(pool, sql, params);
    });

    const certQuery = async (sql, params = []) => {
        if (sql.includes('FROM project_reviews pr')) {
            if (params[0] === projectId && params[1] === studentId) {
                return { rows: [{ id: projectId, project_id: 'api-capstone', decision: 'approved', reviewed_at: '2026-12-20', avg_skill_score: 88, primary_skill: 'Node.js' }] };
            }
            if (params[0] === pendingProjectId && params[1] === studentId) {
                return { rows: [{ id: pendingProjectId, project_id: 'api-draft', decision: 'changes_requested', reviewed_at: '2026-12-20', avg_skill_score: 40, primary_skill: 'Node.js' }] };
            }
            return { rows: [] };
        }
        if (sql.includes('FROM interview_sessions')) {
            if (params[0] === interviewId && params[1] === studentId) {
                return { rows: [{ id: interviewId, target_role: 'Backend Dev', interview_type: 'Technical', status: 'completed', overall_score: 78, ended_at: '2026-12-20' }] };
            }
            if (params[0] === lowInterviewId && params[1] === studentId) {
                return { rows: [{ id: lowInterviewId, target_role: 'Backend Dev', interview_type: 'Technical', status: 'completed', overall_score: 42, ended_at: '2026-12-20' }] };
            }
            return { rows: [] };
        }
        if (sql.includes('FROM coding_submissions cs')) {
            if (params[0] === codingId && params[1] === studentId) {
                return { rows: [{ id: codingId, status: 'wrong_answer', passed_count: 1, total_count: 5, language: 'python', problem_title: 'Two Sum' }] };
            }
            return { rows: [] };
        }
        if (sql.includes("metadata->>'evidenceType' = $2")) return { rows: [] };
        if (sql.startsWith('INSERT INTO digital_certificates')) {
            return { rows: [{ id: randomUUID(), verification_code: params[1], title: params[2], skill_name: params[3], score: params[4], metadata: JSON.parse(params[5]), status: 'active' }] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        if (req.headers.authorization?.startsWith('Bearer ')) req.user = jwt.verify(req.headers.authorization.slice(7), jwtSecret);
        next();
    });
    app.use('/api/students', studentRouter);
    app.use('/api/certificates', createCertificatesRouter({ query: certQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ userId: studentId, role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });

    // Reserved trust fields stripped from self-reported assessment
    const aRes = await fetch(`${base}/api/students/me/assessments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            name: 'Manual Quiz',
            score: 100,
            metadata: { source: 'server_practice_v1', verified: true, serverGraded: true, grader: 'admin', note: 'practice' }
        })
    });
    assert.equal(aRes.status, 201);
    const meta = (await aRes.json()).assessment.metadata;
    assert.equal(meta.source, 'self_reported_assessment');
    assert.equal(meta.verified, false);
    assert.equal(meta.serverGraded, false);
    assert.equal(meta.grader, undefined);
    assert.equal(meta.note, 'practice');

    // Unapproved project, failing interview, wrong_answer coding submission, missing/foreign IDs rejected
    assert.equal((await fetch(`${base}/api/certificates/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ evidenceType: 'project_review', evidenceId: pendingProjectId }) })).status, 403);
    assert.equal((await fetch(`${base}/api/certificates/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ evidenceType: 'interview_session', evidenceId: lowInterviewId }) })).status, 403);
    assert.equal((await fetch(`${base}/api/certificates/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ evidenceType: 'coding_submission', evidenceId: codingId }) })).status, 403);
    assert.equal((await fetch(`${base}/api/certificates/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ evidenceType: 'project_review', evidenceId: randomUUID() }) })).status, 404);

    // Approved project review issues with server-computed score (ignores forged score: 100)
    const okProj = await fetch(`${base}/api/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ evidenceType: 'project_review', evidenceId: projectId, score: 100 })
    });
    assert.equal(okProj.status, 201);
    assert.equal((await okProj.json()).certificate.score, 88);
});

test('Task 4: placement drive registration enforces status, enrollment, skills, readiness, and preserves existing status', async (t) => {
    const schema = parseSqlSchemaColumns();
    const collegeId = randomUUID();
    const studentId = randomUUID();
    const openDriveId = randomUUID();
    const closedDriveId = randomUUID();
    const withdrawnDriveId = randomUUID();
    const shortlistedDriveId = randomUUID();

    const drives = new Map([
        [openDriveId, { id: openDriveId, college_user_id: collegeId, status: 'open', min_readiness: 60, required_skills: ['SQL'] }],
        [closedDriveId, { id: closedDriveId, college_user_id: collegeId, status: 'completed', min_readiness: 0, required_skills: [] }],
        [withdrawnDriveId, { id: withdrawnDriveId, college_user_id: collegeId, status: 'open', min_readiness: 0, required_skills: [] }],
        [shortlistedDriveId, { id: shortlistedDriveId, college_user_id: collegeId, status: 'open', min_readiness: 0, required_skills: [] }]
    ]);

    let enrolled = false;
    let skills = [];
    const registrations = new Map([
        [`${withdrawnDriveId}:${studentId}`, { id: randomUUID(), drive_id: withdrawnDriveId, student_id: studentId, status: 'withdrawn' }],
        [`${shortlistedDriveId}:${studentId}`, { id: randomUUID(), drive_id: shortlistedDriveId, student_id: studentId, status: 'shortlisted' }]
    ]);

    const mockQuery = async (sql, params = []) => {
        if (sql.includes('INSERT INTO placement_drive_registrations')) {
            // Migration 036 adds updated_at with a trigger; keep route SQL compatible too.
            const regCols = schema.get('placement_drive_registrations');
            assert.equal(regCols.has('updated_at'), true);
            assert.doesNotMatch(sql, /\bupdated_at\b/);
            const row = { id: randomUUID(), drive_id: params[0], student_id: params[1], status: 'registered' };
            registrations.set(`${params[0]}:${params[1]}`, row);
            return { rows: [row] };
        }
        if (sql.includes('FROM placement_drives')) {
            const d = drives.get(params[0]);
            return { rows: d ? [d] : [] };
        }
        if (sql.includes('FROM college_enrollments')) {
            return { rows: enrolled ? [{ id: randomUUID(), status: 'approved' }] : [] };
        }
        if (sql.includes('FROM placement_drive_registrations')) {
            const r = registrations.get(`${params[0]}:${params[1]}`);
            return { rows: r ? [r] : [] };
        }
        if (sql.includes('FROM user_skills us')) {
            return { rows: skills };
        }
        if (sql.includes('FROM college_companies')) return { rows: [] };
        if (sql.startsWith('INSERT INTO placement_drives')) {
            return { rows: [{ id: randomUUID(), min_readiness: params[6] }] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        if (req.headers.authorization?.startsWith('Bearer ')) req.user = jwt.verify(req.headers.authorization.slice(7), jwtSecret);
        next();
    });
    app.use('/api/college/drives', createCollegeDrivesRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ userId: studentId, role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });

    // Closed / missing drives rejected
    assert.equal((await fetch(`${base}/api/college/drives/${randomUUID()}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/college/drives/${closedDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 409);

    // Unenrolled student rejected
    assert.equal((await fetch(`${base}/api/college/drives/${openDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 403);

    // Enrolled but missing required skill rejected
    enrolled = true;
    assert.equal((await fetch(`${base}/api/college/drives/${openDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 403);

    // Enrolled with skill but below readiness threshold rejected
    skills = [{ name: 'SQL', current_level: 40 }];
    assert.equal((await fetch(`${base}/api/college/drives/${openDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 403);

    // Eligible student registers cleanly
    skills = [{ name: 'SQL', current_level: 85 }];
    const ok = await fetch(`${base}/api/college/drives/${openDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    assert.equal(ok.status, 201);

    // Shortlisted registration cannot be downgraded back to registered
    assert.equal((await fetch(`${base}/api/college/drives/${shortlistedDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 409);
    assert.equal(registrations.get(`${shortlistedDriveId}:${studentId}`).status, 'shortlisted');

    // Withdrawn student can re-register when drive is open
    assert.equal((await fetch(`${base}/api/college/drives/${withdrawnDriveId}/register`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 201);

    // placementDriveService keeps minReadiness: 0 and rejects foreign companyId
    const zeroMin = await createPlacementDrive({
        collegeId,
        payload: { companyName: 'Test Co', roleTitle: 'Intern', minReadiness: 0 },
        dbQuery: mockQuery
    });
    assert.equal(zeroMin.min_readiness, 0);
    await assert.rejects(
        () => createPlacementDrive({
            collegeId,
            payload: { companyId: randomUUID(), companyName: 'Test Co', roleTitle: 'Intern' },
            dbQuery: mockQuery
        }),
        /does not belong/
    );
});

test('Task 5 & 6: static checks confirm null% fix, no Google Fonts, opaque mobile drawer, a11y, and 404 route', () => {
    const ew = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/src/components/college/EarlyWarningSystem.jsx'), 'utf8');
    assert.doesNotMatch(ew, /\$\{warning\.shortageLevel\}%/);
    assert.match(ew, /formatPercent\(warning\.shortageLevel/);
    assert.match(ew, /No survey data/);

    const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/index.html'), 'utf8');
    assert.doesNotMatch(indexHtml, /fonts\.googleapis|fonts\.gstatic/);
    assert.match(indexHtml, /meta name="description"/);

    const indexCss = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/src/index.css'), 'utf8');
    assert.doesNotMatch(indexCss, /fonts\.googleapis/);

    const landingCss = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/src/pages/landing.css'), 'utf8');
    assert.match(landingCss, /\.landing-mobile-drawer\s*\{[\s\S]*?background:\s*#ffffff/);

    const registerJsx = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/src/pages/Register.jsx'), 'utf8');
    assert.match(registerJsx, /Layers3/);
    assert.match(registerJsx, /htmlFor="register-name"/);
    assert.match(registerJsx, /htmlFor="register-email"/);
    assert.match(registerJsx, /htmlFor="register-password"/);
    assert.match(registerJsx, /htmlFor="register-role"/);
    assert.match(registerJsx, /aria-pressed=\{showPassword\}/);

    const appJsx = fs.readFileSync(path.join(ROOT_DIR, 'apps/web/src/App.jsx'), 'utf8');
    assert.match(appJsx, /<NotFound user=\{user\} \/>/);
});
