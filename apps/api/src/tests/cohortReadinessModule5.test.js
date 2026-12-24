import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, pool } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { cohortReadinessRouter } from '../routes/cohortReadiness.js';
import { facultyRouter } from '../routes/faculty.js';
import { studentMentoringRouter } from '../routes/studentMentoring.js';
import {
    classifyDriftSeverity,
    DEFAULT_COHORT_CONFIG,
    loadSkillResolver
} from '../services/cohortReadinessService.js';
import {
    COHORT_AUDIT_JOB_TYPE,
    registerCohortAuditProcessor,
    scheduleWeeklyCohortAudit
} from '../services/cohortAuditWorker.js';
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

async function startServer() {
    const app = express();
    app.use(express.json());
    app.use('/api/college/me', fakeAuth, cohortReadinessRouter);
    app.use('/api/faculty', fakeAuth, facultyRouter);
    app.use('/api/students/me', fakeAuth, studentMentoringRouter);
    app.use(errorHandler);
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    return { baseUrl: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}

async function reqJson(baseUrl, path, { method = 'GET', token = null, body = undefined } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
}

test('Module 5 Unit — drift severity classification and 6-week critical window rules', () => {
    const now = new Date('2026-12-24T00:00:00Z');
    const in20Days = new Date(now.getTime() + 20 * 86400 * 1000).toISOString();
    const in90Days = new Date(now.getTime() + 90 * 86400 * 1000).toISOString();

    // Insufficient data cases
    assert.equal(classifyDriftSeverity({ totalStudents: 0, evidenceStudentsCount: 0, missingCohortPct: null, now }).severity, 'insufficient_data');
    assert.equal(classifyDriftSeverity({ totalStudents: 10, evidenceStudentsCount: 0, missingCohortPct: 100, now }).severity, 'insufficient_data');
    assert.equal(classifyDriftSeverity({ totalStudents: 10, evidenceStudentsCount: 5, missingCohortPct: 50, hasMarketRequirement: false, now }).severity, 'insufficient_data');

    // Critical: core skill, > 40% missing, inside 6-week window (20 days)
    const crit = classifyDriftSeverity({
        totalStudents: 10, evidenceStudentsCount: 10, missingCohortPct: 45,
        isCoreSkill: true, driveDate: in20Days, now
    });
    assert.equal(crit.severity, 'critical');
    assert.equal(crit.alertWindowType, 'six_week_drive_window');
    assert.equal(crit.inSixWeekWindow, true);

    // Exactly 40% missing is NOT strictly > 40% -> moderate
    const exact40 = classifyDriftSeverity({
        totalStudents: 10, evidenceStudentsCount: 10, missingCohortPct: 40,
        isCoreSkill: true, driveDate: in20Days, now
    });
    assert.equal(exact40.severity, 'moderate');

    // > 40% missing OUTSIDE 6-week window (90 days) -> moderate monitoring, NOT critical
    const outsideWindow = classifyDriftSeverity({
        totalStudents: 10, evidenceStudentsCount: 10, missingCohortPct: 60,
        isCoreSkill: true, driveDate: in90Days, now
    });
    assert.equal(outsideWindow.severity, 'moderate');
    assert.equal(outsideWindow.inSixWeekWindow, false);
    assert.equal(outsideWindow.alertWindowType, 'monitoring');

    // Emerging skill deficit >= 15% -> moderate (emerging_skill)
    const emerging = classifyDriftSeverity({
        totalStudents: 10, evidenceStudentsCount: 10, missingCohortPct: 20,
        isCoreSkill: false, isEmergingSkill: true, driveDate: in90Days, now
    });
    assert.equal(emerging.severity, 'moderate');
    assert.equal(emerging.alertWindowType, 'emerging_skill');

    // Low drift (< 25% core missing)
    const low = classifyDriftSeverity({
        totalStudents: 10, evidenceStudentsCount: 10, missingCohortPct: 15,
        isCoreSkill: true, isEmergingSkill: false, driveDate: in20Days, now
    });
    assert.equal(low.severity, 'low');
    assert.ok(DEFAULT_COHORT_CONFIG.sixWeekWindowDays === 42);
});

test('Module 5 Unit — BullMQ processor registration & weekly repeatable cron scheduling', async () => {
    const registeredProcessors = new Map();
    const addedJobs = [];
    const mockManager = {
        registerJobProcessor(type, fn, opts) {
            registeredProcessors.set(type, { fn, opts });
        },
        getQueue(name) {
            return {
                async add(jobName, payload, opts) {
                    addedJobs.push({ queue: name, jobName, payload, opts });
                    return { id: opts.jobId };
                }
            };
        }
    };
    registerCohortAuditProcessor(mockManager);
    assert.ok(registeredProcessors.has(COHORT_AUDIT_JOB_TYPE));
    assert.equal(registeredProcessors.get(COHORT_AUDIT_JOB_TYPE).opts.queueName, 'cohort-analytics');

    await scheduleWeeklyCohortAudit(mockManager, { cron: '0 2 * * 1', timezone: 'Asia/Kolkata' });
    assert.equal(addedJobs.length, 1);
    assert.equal(addedJobs[0].opts.jobId, 'weekly-cohort-readiness-audit');
    assert.equal(addedJobs[0].opts.repeat.pattern, '0 2 * * 1');
    assert.equal(addedJobs[0].opts.repeat.tz, 'Asia/Kolkata');
});

test('Module 5 Integration — Skill aliases, self-reported exclusion, 6-week drift alerts, audit dedupe, faculty & student isolation', async (t) => {
    const runTag = `m5-${crypto.randomUUID().slice(0, 8)}`;
    const fixtures = createTestFixtureContext(query);
    const srv = await startServer();
    const extraUserIds = [];
    const createdDriveIds = [];
    let queued1JobId = null;

    t.after(async () => {
        await srv.close();
        try {
            if (createdDriveIds.length) {
                await query('DELETE FROM placement_drives WHERE id = ANY($1::uuid[])', [createdDriveIds]).catch(() => {});
            }
            if (extraUserIds.length) {
                await query('DELETE FROM notifications WHERE user_id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
                await query('DELETE FROM audit_log WHERE user_id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
                await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
            }
            if (queued1JobId) {
                await query('DELETE FROM background_jobs WHERE id = $1::uuid', [queued1JobId]).catch(() => {});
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

    // 1. Skill alias normalization check against real PostgreSQL skill_aliases
    const resolver = await loadSkillResolver(query);
    assert.equal(resolver.resolveName('JS'), 'JavaScript');
    assert.equal(resolver.resolveName('ReactJS'), 'React');
    assert.equal(resolver.resolveName('NodeJS'), 'Node.js');
    assert.equal(resolver.resolveName('Postgres'), 'PostgreSQL');

    // Seed College A, College B, faculty, and students
    const collegeA = await fixtures.createCollegeFixture({ name: `${runTag} College A` });
    const collegeB = await fixtures.createCollegeFixture({ name: `${runTag} College B` });

    const s1 = await fixtures.createStudentFixture({ name: `${runTag} S1`, branch: 'CSE', targetRole: 'Backend Developer' });
    const s2 = await fixtures.createStudentFixture({ name: `${runTag} S2`, branch: 'CSE', targetRole: 'Backend Developer' });
    const s3 = await fixtures.createStudentFixture({ name: `${runTag} S3`, branch: 'CSE', targetRole: 'Backend Developer' });
    const sB = await fixtures.createStudentFixture({ name: `${runTag} SB`, branch: 'CSE', targetRole: 'Backend Developer' });

    for (const st of [s1, s2, s3, sB]) {
        await query('UPDATE student_profiles SET cohort_year = 2026 WHERE user_id = $1', [st.id]);
    }

    await query(
        `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
         VALUES ($1, 'test-op', 'm5-ref-a'), ($2, 'test-op', 'm5-ref-b')
         ON CONFLICT (college_id) DO NOTHING`,
        [collegeA.id, collegeB.id]
    );
    const enroll = async (sid, cid) => {
        const inv = (await query(
            `INSERT INTO college_enrollment_invitations (college_id, invited_email, token_hash, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '1 day') RETURNING id`,
            [cid, `${sid}@example.invalid`, crypto.randomBytes(32).toString('hex')]
        )).rows[0];
        await query(
            `INSERT INTO college_enrollments (student_id, college_id, invitation_id, status, sharing_consent)
             VALUES ($1, $2, $3, 'approved', TRUE)`,
            [sid, cid, inv.id]
        );
    };
    await enroll(s1.id, collegeA.id);
    await enroll(s2.id, collegeA.id);
    await enroll(s3.id, collegeA.id);
    await enroll(sB.id, collegeB.id);

    // Create Faculty A (College A) and Faculty B (College B)
    const createFaculty = async (cid, label) => {
        const u = (await query(
            `INSERT INTO users (name, email, password_hash, role, is_active)
             VALUES ($1, $2, 'hash', 'faculty', TRUE) RETURNING id, email`,
            [label, `${runTag}-${label.toLowerCase()}@faculty.test`]
        )).rows[0];
        await query(
            `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation)
             VALUES ($1, $2, 'CSE', 'Associate Professor')`,
            [u.id, cid]
        );
        extraUserIds.push(u.id);
        return u;
    };
    const facA = await createFaculty(collegeA.id, 'FacA');
    const facB = await createFaculty(collegeB.id, 'FacB');

    const [dockerSkill, nodeSkill] = await fixtures.resolveOrCreateSkills(['Docker', 'Node.js']);

    // CRITICAL TRUST TEST: s2 & s3 self-report 95% Docker and self_reported assessment = 100
    // ONLY s1 has a server_verified assessment of 85% Docker.
    // Result MUST be: verifiedMastery=1, insufficientEvidence=2 (66.7% missing!), NEVER 3/3!
    await query(
        `INSERT INTO user_skills (user_id, skill_id, current_level, target_level, source, confidence)
         VALUES ($1, $2, 95, 90, 'manual', 95), ($3, $2, 95, 90, 'manual', 95)`,
        [s2.id, dockerSkill.id, s3.id]
    );
    await query(
        `INSERT INTO assessments (user_id, name, score, max_score, skill_id, verification_level, completed_at)
         VALUES ($1, 'Docker Verified Exam', 85, 100, $2, 'server_verified', NOW()),
                ($3, 'Docker Self Quiz', 100, 100, $2, 'self_reported', NOW()),
                ($4, 'Node Verified Exam', 50, 100, $5, 'proctored_verified', NOW())`,
        [s1.id, dockerSkill.id, s2.id, s3.id, nodeSkill.id]
    );

    // Upcoming placement drive 20 days out (INSIDE 6-week window!) requiring Docker & NodeJS (alias!)
    const driveRes = await query(
        `INSERT INTO placement_drives (college_user_id, company_name, role_title, drive_date, package_lpa, status, required_skills)
         VALUES ($1, $2, 'Backend Developer', CURRENT_DATE + 20, 12.0, 'open', $3::jsonb)
         RETURNING id`,
        [collegeA.id, `${runTag} CloudCorp`, JSON.stringify(['Docker', 'NodeJS'])]
    );
    const driveId = driveRes.rows[0].id;
    createdDriveIds.push(driveId);

    const tokColA = makeToken(collegeA.id, collegeA.email, 'college');
    const tokColB = makeToken(collegeB.id, collegeB.email, 'college');
    const tokFacA = makeToken(facA.id, facA.email, 'faculty');
    const tokFacB = makeToken(facB.id, facB.email, 'faculty');
    const tokS1 = makeToken(s1.id, s1.email, 'student');

    // Auth guards
    assert.equal((await reqJson(srv.baseUrl, '/api/college/me/cohort-readiness')).status, 401);
    assert.equal((await reqJson(srv.baseUrl, '/api/college/me/cohort-readiness', { token: tokS1 })).status, 403);

    // Cohort Readiness Overview (College A sees strictly its 3 students, NOT sB from College B!)
    const ovA = await reqJson(srv.baseUrl, `/api/college/me/cohort-readiness?driveId=${driveId}`, { token: tokColA });
    assert.equal(ovA.status, 200);
    assert.equal(ovA.data.summary.totalStudentsAnalyzed, 3);
    assert.equal(ovA.data.summary.criticalDriftCohorts, 1);

    const dockerRow = ovA.data.skillCoverage.find((x) => x.skillId === dockerSkill.id);
    assert.ok(dockerRow, 'Docker requirement present');
    assert.equal(dockerRow.verifiedMasteryCount, 1, 'Self-reported skills MUST NOT count as verified mastery');
    assert.equal(dockerRow.insufficientEvidenceCount, 2, 'Self-reported students must count as insufficient evidence');

    // Run live BullMQ queue enqueue (when QUEUE_BACKEND=bullmq) OR synchronous fallback, then verify deduplication
    const queued1 = await reqJson(srv.baseUrl, '/api/college/me/cohort-audits', {
        method: 'POST',
        token: tokColA,
        body: { branch: 'CSE', cohortYear: 2026, targetRole: 'Backend Developer', driveId }
    });
    assert.ok([200, 202].includes(queued1.status), `Expected 200 or 202, got ${queued1.status}`);
    if (queued1.status === 202) {
        queued1JobId = queued1.data.jobId || null;
        assert.equal(queued1.data.queued, true);
        assert.equal(queued1.data.backend, 'bullmq');
        // Second call without forceRun MUST deduplicate via idempotency_key
        const queuedDup = await reqJson(srv.baseUrl, '/api/college/me/cohort-audits', {
            method: 'POST',
            token: tokColA,
            body: { branch: 'CSE', cohortYear: 2026, targetRole: 'Backend Developer', driveId }
        });
        assert.equal(queuedDup.status, 200);
        assert.equal(queuedDup.data.deduplicated, true);
    }

    // Run synchronous cohort audits twice in same week -> deduplicates drift alerts (no duplicate rows)
    const audit1 = await reqJson(srv.baseUrl, '/api/college/me/cohort-audits', {
        method: 'POST',
        token: tokColA,
        body: { branch: 'CSE', cohortYear: 2026, targetRole: 'Backend Developer', driveId, forceRun: true }
    });
    assert.equal(audit1.status, 200);
    assert.ok(audit1.data.audit.alerts_created >= 1);

    const audit2 = await reqJson(srv.baseUrl, '/api/college/me/cohort-audits', {
        method: 'POST',
        token: tokColA,
        body: { branch: 'CSE', cohortYear: 2026, targetRole: 'Backend Developer', driveId, forceRun: true }
    });
    assert.equal(audit2.status, 200);
    assert.equal(audit2.data.audit.alerts_created, 0, 'Duplicate alerts MUST NOT be created for same week/skill/cohort/role');

    // Alerts list & lifecycle (acknowledge -> resolve -> re-audit reopens!)
    const alertsA = await reqJson(srv.baseUrl, '/api/college/me/drift-alerts', { token: tokColA });
    assert.equal(alertsA.status, 200);
    const dockerAlert = alertsA.data.alerts.find((a) => a.skill_id === dockerSkill.id);
    assert.ok(dockerAlert, 'Persisted Docker drift alert found');
    assert.equal(dockerAlert.severity, 'critical', 'Inside 6-week window with >40% missing must classify critical');

    // College B CANNOT see College A's alerts
    const alertsB = await reqJson(srv.baseUrl, '/api/college/me/drift-alerts', { token: tokColB });
    assert.equal(alertsB.status, 200);
    assert.equal(alertsB.data.alerts.length, 0);

    const ack = await reqJson(srv.baseUrl, `/api/college/me/drift-alerts/${dockerAlert.id}/acknowledge`, {
        method: 'PATCH', token: tokColA, body: { note: 'Assigned to faculty', assignedTo: facA.id }
    });
    assert.equal(ack.status, 200);
    assert.equal(ack.data.alert.status, 'acknowledged');

    const resv = await reqJson(srv.baseUrl, `/api/college/me/drift-alerts/${dockerAlert.id}/resolve`, {
        method: 'PATCH', token: tokColA, body: { note: 'Workshop scheduled' }
    });
    assert.equal(resv.status, 200);
    assert.equal(resv.data.alert.status, 'resolved');

    // Re-running audit while critical gap persists MUST reopen the resolved alert
    await reqJson(srv.baseUrl, '/api/college/me/cohort-audits', {
        method: 'POST', token: tokColA,
        body: { branch: 'CSE', cohortYear: 2026, targetRole: 'Backend Developer', driveId, forceRun: true }
    });
    const detailAfter = await reqJson(srv.baseUrl, `/api/college/me/drift-alerts/${dockerAlert.id}`, { token: tokColA });
    assert.equal(detailAfter.data.alert.status, 'reopened');
    assert.ok(detailAfter.data.history.length >= 3, 'Immutable alert history recorded');

    // Intervention assignment -> creates student remediation tasks & integrates Faculty
    const intList = await reqJson(srv.baseUrl, '/api/college/me/interventions', { token: tokColA });
    assert.ok(intList.data.interventions.length >= 1, 'Auto-generated planned intervention exists');
    const ivId = intList.data.interventions[0].id;

    // Cross-college faculty cannot update College A intervention
    const crossFac = await reqJson(srv.baseUrl, `/api/faculty/interventions/${ivId}`, {
        method: 'PATCH', token: tokFacB, body: { status: 'active' }
    });
    assert.equal(crossFac.status, 403);

    const assign = await reqJson(srv.baseUrl, `/api/college/me/interventions/${ivId}/assign`, {
        method: 'POST', token: tokColA,
        body: { facultyUserId: facA.id, createRemediationTasks: true }
    });
    assert.equal(assign.status, 200);
    assert.ok(assign.data.remediationTasksCreated >= 1, 'Drift remediation tasks assigned to gap students');

    // Faculty cannot mark intervention completed without evidence (422)
    const noEv = await reqJson(srv.baseUrl, `/api/faculty/interventions/${ivId}`, {
        method: 'PATCH', token: tokFacA, body: { status: 'completed' }
    });
    assert.equal(noEv.status, 422);

    // Faculty completes with evidence
    const withEv = await reqJson(srv.baseUrl, `/api/faculty/interventions/${ivId}`, {
        method: 'PATCH', token: tokFacA,
        body: { status: 'completed', completionEvidence: 'Workshop delivered; attendance log #W-104.' }
    });
    assert.equal(withEv.status, 200);
    assert.equal(withEv.data.intervention.status, 'completed');

    // Faculty sees college drift alerts
    const facAlerts = await reqJson(srv.baseUrl, '/api/faculty/drift-alerts', { token: tokFacA });
    assert.equal(facAlerts.status, 200);
    assert.ok(facAlerts.data.alerts.some((a) => a.id === dockerAlert.id));

    // Student isolation: sees ONLY own gaps & recommendations, ZERO peer info!
    const stGaps = await reqJson(srv.baseUrl, '/api/students/me/skill-gaps', { token: tokS1 });
    assert.equal(stGaps.status, 200);
    const serialized = JSON.stringify(stGaps.data);
    assert.ok(!serialized.includes(`${runTag} S2`) && !serialized.includes(`${runTag} S3`), 'Peer student data must never leak');
    const s1Docker = stGaps.data.gaps.find((g) => g.skillId === dockerSkill.id);
    assert.equal(s1Docker.status, 'verified_mastery');
});
