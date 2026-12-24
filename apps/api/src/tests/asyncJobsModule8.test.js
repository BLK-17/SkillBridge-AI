import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, pool } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createJobsQueueRouter } from '../routes/jobsQueue.js';
import { getBullMqManager } from '../services/queue/bullmqAdapter.js';
import {
    classifyJobFailure,
    computeNextRetryAt,
    recordJobStage,
    sanitizeErrorSummary,
    sanitizeJobRecord,
    shouldAutoRetryCategory
} from '../services/queue/jobTrackingService.js';
import {
    canActorReceiveJobEvent,
    publishJobEvent,
    resetJobEventsBufferForTests
} from '../services/queue/jobEventsService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

const TEST_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';

function makeToken(userId, email, role) {
    return jwt.sign({ userId, email, role }, TEST_SECRET, { expiresIn: '1h' });
}

function fakeAuth(req, _res, next) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return next();
    try {
        req.user = jwt.verify(auth.slice(7), TEST_SECRET);
    } catch {
        return next();
    }
    return next();
}

test('Module 8 Unit — failure classification, auto-retry rules, backoff schedule, and secret scrubbing', () => {
    assert.equal(classifyJobFailure({ statusCode: 422, message: 'Invalid payload' }), 'validation');
    assert.equal(classifyJobFailure({ statusCode: 403, message: 'Forbidden' }), 'authorization');
    assert.equal(classifyJobFailure({ code: 'ETIMEDOUT', message: 'Request timed out' }), 'timeout');
    assert.equal(classifyJobFailure({ code: 'ECONNREFUSED', message: 'Redis down' }), 'dependency_unavailable');
    assert.equal(classifyJobFailure({ message: 'Blocked SSRF destination loopback IP' }), 'permanent');
    assert.equal(classifyJobFailure({ unrecoverable: true, message: 'No processor registered' }), 'permanent');
    assert.equal(classifyJobFailure({ message: 'PostgreSQL deadlock detected' }), 'transient');
    assert.equal(classifyJobFailure({ message: 'Unexpected glitch' }), 'unknown');

    assert.equal(shouldAutoRetryCategory('validation'), false);
    assert.equal(shouldAutoRetryCategory('authorization'), false);
    assert.equal(shouldAutoRetryCategory('permanent'), false);
    assert.equal(shouldAutoRetryCategory('transient'), true);
    assert.equal(shouldAutoRetryCategory('timeout'), true);
    assert.equal(shouldAutoRetryCategory('dependency_unavailable'), true);
    assert.equal(shouldAutoRetryCategory('unknown'), true);

    const base = Date.UTC(2026, 0, 1, 0, 0, 0);
    assert.equal(Date.parse(computeNextRetryAt(1, base)) - base, 60_000);
    assert.equal(Date.parse(computeNextRetryAt(2, base)) - base, 5 * 60_000);
    assert.equal(Date.parse(computeNextRetryAt(3, base)) - base, 15 * 60_000);
    assert.equal(Date.parse(computeNextRetryAt(4, base)) - base, 60 * 60_000);
    assert.equal(Date.parse(computeNextRetryAt(9, base)) - base, 60 * 60_000);

    const scrubbed = sanitizeErrorSummary(
        'Failed connecting to postgresql://user:pass@host:5432/db and redis://:pw@127.0.0.1:16379 with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig token=abc\nat C:\\secret\\file.js:12'
    );
    assert.ok(!scrubbed.includes('pass'));
    assert.ok(!scrubbed.includes('pw@'));
    assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));
    assert.ok(!scrubbed.includes('C:\\secret\\file.js'));

    const rawRow = {
        id: crypto.randomUUID(),
        job_type: 'resume_processing',
        queue_name: 'ai-processing',
        status: 'dead_letter',
        progress_pct: 40,
        payload: { resumeText: 'PRIVATE_PII', token: 'SUPER_SECRET' },
        last_error_stack: 'Error: secret\n at /app/src/secret.js:1',
        error_message: 'timeout connecting to redis://:pw@redis:6379',
        admin_notes: 'Internal ops note',
        attempts: 3,
        max_attempts: 3,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
    };
    const studentDto = sanitizeJobRecord(rawRow, { sourceQueue: 'bullmq', includeAdminFields: false });
    assert.equal('payload' in studentDto, false);
    assert.equal('last_error_stack' in studentDto, false);
    assert.equal('adminNotes' in studentDto, false);
    assert.ok(!JSON.stringify(studentDto).includes('PRIVATE_PII'));
    assert.ok(!JSON.stringify(studentDto).includes('SUPER_SECRET'));
    assert.equal(studentDto.canRetry, true);
    assert.equal(studentDto.isDeadLetter, true);

    const adminDto = sanitizeJobRecord(rawRow, { sourceQueue: 'bullmq', includeAdminFields: true });
    assert.equal(adminDto.adminNotes, 'Internal ops note');

    // Event visibility scoping
    const stuA = { userId: 'u-a', role: 'student' };
    const stuB = { userId: 'u-b', role: 'student' };
    const colA = { userId: 'c-a', role: 'college' };
    const facA = { userId: 'f-a', role: 'faculty', collegeUserId: 'c-a' };
    const adm = { userId: 'adm-1', role: 'admin' };
    const evJob = { userId: 'u-a', collegeUserId: 'c-a' };
    assert.equal(canActorReceiveJobEvent(stuA, evJob), true);
    assert.equal(canActorReceiveJobEvent(stuB, evJob), false);
    assert.equal(canActorReceiveJobEvent(colA, evJob), true);
    assert.equal(canActorReceiveJobEvent(facA, evJob), true);
    assert.equal(canActorReceiveJobEvent(adm, evJob), true);
});

test('Module 8 Integration — unified jobs, RBAC, monotonic stages, retry/idempotency, DLQ, heartbeats & SSE', async (t) => {
    const fx = createTestFixtureContext(query);
    const createdJobIds = [];
    const createdWorkerIds = [];
    const createdInviteIds = [];
    const createdEnrollmentIds = [];
    const createdSubIds = [];
    const createdProblemIds = [];
    let server;

    t.after(async () => {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await getBullMqManager().closeAll().catch(() => {});
        if (createdJobIds.length) {
            await query('DELETE FROM background_jobs WHERE id = ANY($1::uuid[]) OR retry_of = ANY($1::uuid[])', [createdJobIds]).catch(() => {});
            await query('DELETE FROM audit_log WHERE entity_type = $1 AND entity_id = ANY($2::text[])', ['background_job', createdJobIds]).catch(() => {});
        }
        if (createdWorkerIds.length) {
            await query('DELETE FROM worker_heartbeats WHERE worker_id = ANY($1::text[])', [createdWorkerIds]).catch(() => {});
        }
        if (createdSubIds.length) {
            await query('DELETE FROM coding_judge_jobs WHERE submission_id = ANY($1::uuid[])', [createdSubIds]).catch(() => {});
            await query('DELETE FROM coding_submissions WHERE id = ANY($1::uuid[])', [createdSubIds]).catch(() => {});
        }
        if (createdProblemIds.length) {
            await query('DELETE FROM coding_problems WHERE id = ANY($1::uuid[])', [createdProblemIds]).catch(() => {});
        }
        if (createdEnrollmentIds.length) {
            await query('DELETE FROM college_enrollments WHERE id = ANY($1::uuid[])', [createdEnrollmentIds]).catch(() => {});
        }
        if (createdInviteIds.length) {
            await query('DELETE FROM college_enrollment_invitations WHERE id = ANY($1::uuid[])', [createdInviteIds]).catch(() => {});
        }
        await fx.cleanup();
        resetJobEventsBufferForTests();
        await pool.end();
    });

    const studentA = await fx.createUser({ role: 'student', name: 'M8 Student A', emailPrefix: 'm8-stu-a' });
    const studentB = await fx.createUser({ role: 'student', name: 'M8 Student B', emailPrefix: 'm8-stu-b' });
    const collegeA = await fx.createUser({ role: 'college', name: 'M8 College A', emailPrefix: 'm8-col-a' });
    const facultyA = await fx.createUser({ role: 'faculty', name: 'M8 Faculty A', emailPrefix: 'm8-fac-a' });
    const admin = await fx.createUser({ role: 'admin', name: 'M8 Admin', emailPrefix: 'm8-adm' });

    await query(
        `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation)
         VALUES ($1, $2, 'CSE', 'Professor')`,
        [facultyA.id, collegeA.id]
    );
    await query(
        `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
         VALUES ($1, 'm8-test', 'm8-ref')
         ON CONFLICT (college_id) DO NOTHING`,
        [collegeA.id]
    );
    const invRes = await query(
        `INSERT INTO college_enrollment_invitations (college_id, invited_email, token_hash, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '1 day')
         RETURNING id`,
        [collegeA.id, studentA.email, crypto.createHash('sha256').update(crypto.randomBytes(16)).digest('hex')]
    );
    createdInviteIds.push(invRes.rows[0].id);
    const enrRes = await query(
        `INSERT INTO college_enrollments (student_id, college_id, invitation_id, status, sharing_consent)
         VALUES ($1, $2, $3, 'approved', TRUE)
         RETURNING id`,
        [studentA.id, collegeA.id, invRes.rows[0].id]
    );
    createdEnrollmentIds.push(enrRes.rows[0].id);

    // Seed BullMQ projection rows
    const dlqJobRes = await query(
        `INSERT INTO background_jobs
            (job_type, queue_name, payload, status, attempts, max_attempts, error_message, failure_category,
             user_id, college_user_id, progress_pct, current_stage, steps, started_at, finished_at)
         VALUES ('resume_processing', 'ai-processing', '{"secret":"m8-hide"}'::jsonb, 'dead_letter', 3, 3,
                 'timeout calling postgresql://u:p@db/x', 'timeout',
                 $1, $2, 60, 'PDF text extraction', '[]'::jsonb, NOW() - INTERVAL '5 seconds', NOW())
         RETURNING id`,
        [studentA.id, collegeA.id]
    );
    const jobAId = dlqJobRes.rows[0].id;
    createdJobIds.push(jobAId);

    const queuedJobRes = await query(
        `INSERT INTO background_jobs (job_type, queue_name, status, user_id, college_user_id, max_attempts)
         VALUES ('report_generation', 'ai-processing', 'queued', $1, $2, 3)
         RETURNING id`,
        [studentA.id, collegeA.id]
    );
    const queuedAId = queuedJobRes.rows[0].id;
    createdJobIds.push(queuedAId);

    const completedJobRes = await query(
        `INSERT INTO background_jobs (job_type, queue_name, status, user_id, progress_pct, started_at, finished_at)
         VALUES ('ai_skill_analysis', 'ai-processing', 'completed', $1, 100, NOW() - INTERVAL '2 seconds', NOW())
         RETURNING id`,
        [studentB.id]
    );
    const jobBId = completedJobRes.rows[0].id;
    createdJobIds.push(jobBId);

    // Seed Coding Arena durable job row for Student A
    const probRes = await query(
        `INSERT INTO coding_problems (slug, title, difficulty, category, description, starter_code, test_cases, topic_tags)
         VALUES ($1, 'M8 Test Problem', 'easy', 'Arrays', 'Desc', '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)
         RETURNING id`,
        [`m8-prob-${crypto.randomUUID().slice(0, 8)}`]
    );
    const probId = probRes.rows[0].id;
    createdProblemIds.push(probId);

    const subRes = await query(
        `INSERT INTO coding_submissions (user_id, problem_id, language, code, status, verdict, progress_pct)
         VALUES ($1, $2, 'javascript', 'return 1;', 'queued', 'queued', 20)
         RETURNING id`,
        [studentA.id, probId]
    );
    const subId = subRes.rows[0].id;
    createdSubIds.push(subId);

    const cjRes = await query(
        `INSERT INTO coding_judge_jobs (submission_id, user_id, problem_id, language, status, attempts, max_attempts)
         VALUES ($1, $2, $3, 'javascript', 'queued', 0, 2)
         RETURNING id`,
        [subId, studentA.id, probId]
    );
    const codingJobId = cjRes.rows[0].id;

    // Seed fresh + stale worker heartbeats
    const freshWorkerId = `m8-worker-fresh-${crypto.randomUUID().slice(0, 6)}`;
    const staleWorkerId = `m8-worker-stale-${crypto.randomUUID().slice(0, 6)}`;
    createdWorkerIds.push(freshWorkerId, staleWorkerId);
    await query(
        `INSERT INTO worker_heartbeats (worker_id, queues, status, last_heartbeat_at, started_at, active_jobs_count, processed_count, failed_count)
         VALUES ($1, '["ai-processing"]'::jsonb, 'online', NOW(), NOW(), 1, 12, 1),
                ($2, '["maintenance"]'::jsonb, 'online', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '1 hour', 0, 5, 0)`,
        [freshWorkerId, staleWorkerId]
    );

    // 1. Monotonic stage tracking & duplicate suppression
    const s1 = await recordJobStage({ jobId: jobAId, stageName: 'Skill extraction', progressPct: 75, status: 'info', message: 'Parsing skills' });
    assert.equal(s1.duplicate, false);
    assert.equal(s1.job.progressPct, 75);
    const sDup = await recordJobStage({ jobId: jobAId, stageName: 'Skill extraction', progressPct: 75, status: 'info', message: 'Parsing skills' });
    assert.equal(sDup.duplicate, true);
    const sRegress = await recordJobStage({ jobId: jobAId, stageName: 'ATS analysis', progressPct: 30, status: 'info', message: 'Should not regress' });
    assert.equal(sRegress.job.progressPct, 75, 'Progress must stay monotonic');

    // Mount Express router with mock enqueueFn so Redis worker is not required for deterministic assertions
    const app = express();
    app.use(express.json());
    app.use('/api/jobs-queue', fakeAuth, createJobsQueueRouter({
        query,
        queueHealthFn: async () => ({ ok: true, backend: 'bullmq', queues: { 'ai-processing': { waiting: 1, active: 0, delayed: 0, completed: 2, failed: 1, paused: 0 } } }),
        enqueueFn: async (opts) => {
            const ins = await query(
                `INSERT INTO background_jobs
                    (job_type, queue_name, payload, status, attempts, max_attempts,
                     user_id, college_user_id, retry_of, retry_reason, retried_by, idempotency_key, current_stage, steps)
                 VALUES ($1, $2, $3::jsonb, 'queued', 0, $4, $5, $6, $7, $8, $9, $10, 'Manual retry queued', '[]'::jsonb)
                 RETURNING *`,
                [
                    opts.jobType,
                    opts.queueName,
                    JSON.stringify(opts.payload || {}),
                    opts.maxAttempts,
                    opts.userId,
                    opts.collegeUserId || null,
                    opts.retryOf || null,
                    opts.retryReason || null,
                    opts.retriedBy || null,
                    opts.idempotencyKey || null
                ]
            );
            createdJobIds.push(ins.rows[0].id);
            return ins.rows[0];
        }
    }));
    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/jobs-queue`;

    const tokA = makeToken(studentA.id, studentA.email, 'student');
    const tokB = makeToken(studentB.id, studentB.email, 'student');
    const tokColA = makeToken(collegeA.id, collegeA.email, 'college');
    const tokFacA = makeToken(facultyA.id, facultyA.email, 'faculty');
    const tokAdm = makeToken(admin.id, admin.email, 'admin');

    // 2. Unauth blocked
    assert.equal((await fetch(base)).status, 401);

    // 3. Student A sees BOTH BullMQ + Coding Judge jobs, NOT Student B's job
    const listA = await (await fetch(base, { headers: { Authorization: `Bearer ${tokA}` } })).json();
    assert.ok(listA.items.some((j) => j.id === jobAId && j.sourceQueue === 'bullmq'));
    assert.ok(listA.items.some((j) => j.id === codingJobId && j.sourceQueue === 'coding_judge_pg'));
    assert.equal(listA.items.some((j) => j.id === jobBId), false);
    assert.ok(!JSON.stringify(listA).includes('m8-hide'));

    // 4. Cross-user RBAC isolation (Student B blocked on Student A's job)
    assert.equal((await fetch(`${base}/${jobAId}`, { headers: { Authorization: `Bearer ${tokB}` } })).status, 403);
    assert.equal((await fetch(`${base}/${jobAId}/retry`, { method: 'POST', headers: { Authorization: `Bearer ${tokB}` } })).status, 403);

    // 5. College A & Faculty A can view Student A's job but NOT Student B's
    const colList = await (await fetch(base, { headers: { Authorization: `Bearer ${tokColA}` } })).json();
    assert.ok(colList.items.some((j) => j.id === jobAId));
    assert.equal(colList.items.some((j) => j.id === jobBId), false);

    const facList = await (await fetch(base, { headers: { Authorization: `Bearer ${tokFacA}` } })).json();
    assert.ok(facList.items.some((j) => j.id === jobAId));
    assert.equal(facList.items.some((j) => j.id === jobBId), false);

    // 6. Non-admin blocked from admin queue endpoints
    assert.equal((await fetch(`${base}/admin/metrics`, { headers: { Authorization: `Bearer ${tokA}` } })).status, 403);
    assert.equal((await fetch(`${base}/admin/dead-letter`, { headers: { Authorization: `Bearer ${tokColA}` } })).status, 403);

    // 7. Manual retry + idempotency + duplicate pending conflict + completed retry rejection + coding job guard
    const retry1Res = await fetch(`${base}/${jobAId}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Transient timeout', idempotencyKey: 'm8-idem-1' })
    });
    assert.equal(retry1Res.status, 202);
    const retry1 = await retry1Res.json();
    assert.equal(retry1.duplicate, false);
    assert.equal(retry1.job.retryOf, jobAId);

    const retryDupRes = await fetch(`${base}/${jobAId}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Transient timeout', idempotencyKey: 'm8-idem-1' })
    });
    assert.equal(retryDupRes.status, 200);
    assert.equal((await retryDupRes.json()).duplicate, true);

    const retryConflictRes = await fetch(`${base}/${jobAId}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Duplicate click' })
    });
    assert.equal(retryConflictRes.status, 409);

    assert.equal((await fetch(`${base}/${jobBId}/retry`, { method: 'POST', headers: { Authorization: `Bearer ${tokB}` } })).status, 409);
    assert.equal((await fetch(`${base}/${codingJobId}/retry`, { method: 'POST', headers: { Authorization: `Bearer ${tokA}` } })).status, 422);

    // 8. History endpoint preserves original + retry lineage
    const hist = await (await fetch(`${base}/${jobAId}/history`, { headers: { Authorization: `Bearer ${tokA}` } })).json();
    assert.ok(hist.attemptsChain.length >= 2);
    assert.ok(hist.steps.length >= 2);

    // 9. Cancel queued job
    const cancelRes = await fetch(`${base}/${queuedAId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokA}` }
    });
    assert.equal(cancelRes.status, 200);
    assert.equal((await cancelRes.json()).job.status, 'cancelled');

    // 10. Admin DLQ & abandon & metrics + stale-worker detection
    const dlqRes = await (await fetch(`${base}/admin/dead-letter`, { headers: { Authorization: `Bearer ${tokAdm}` } })).json();
    assert.ok(dlqRes.items.some((j) => j.id === jobAId));

    const abandonRes = await fetch(`${base}/admin/dead-letter/${jobAId}/abandon`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokAdm}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: 'Confirmed stale test payload' })
    });
    assert.equal(abandonRes.status, 200);
    assert.equal((await abandonRes.json()).job.status, 'abandoned');

    const metricsRes = await (await fetch(`${base}/admin/metrics`, { headers: { Authorization: `Bearer ${tokAdm}` } })).json();
    const freshW = metricsRes.workers.items.find((w) => w.workerId === freshWorkerId);
    const staleW = metricsRes.workers.items.find((w) => w.workerId === staleWorkerId);
    assert.equal(freshW.effectiveStatus, 'online');
    assert.equal(freshW.isStale, false);
    assert.equal(staleW.effectiveStatus, 'offline');
    assert.equal(staleW.isStale, true);
    assert.ok(metricsRes.codingJudgePg.counts.queued >= 1);

    // 11. Live SSE stream enforces ownership isolation
    const abortCtrl = new AbortController();
    const sseRes = await fetch(`${base}/events`, {
        headers: { Authorization: `Bearer ${tokA}` },
        signal: abortCtrl.signal
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let collected = '';
    const firstChunk = await reader.read();
    collected += decoder.decode(firstChunk.value, { stream: true });
    assert.ok(collected.includes('event: connected'));

    publishJobEvent({ type: 'job.progress', job: { id: jobBId, userId: studentB.id, jobType: 'secret_b', status: 'running', progressPct: 50 } });
    publishJobEvent({ type: 'job.progress', job: { id: jobAId, userId: studentA.id, collegeUserId: collegeA.id, jobType: 'visible_a', status: 'running', progressPct: 80 } });

    const secondChunk = await reader.read();
    collected += decoder.decode(secondChunk.value, { stream: true });
    assert.ok(collected.includes('visible_a'));
    assert.ok(!collected.includes('secret_b'));
    abortCtrl.abort();
    await reader.cancel().catch(() => {});

    // Verify audit records written
    const auditRes = await query(
        `SELECT action FROM audit_log WHERE entity_type = 'background_job' AND entity_id = ANY($1::text[])`,
        [createdJobIds]
    );
    const actions = new Set(auditRes.rows.map((r) => r.action));
    assert.ok(actions.has('JOB_MANUAL_RETRY'));
    assert.ok(actions.has('JOB_CANCELLED'));
    assert.ok(actions.has('JOB_DLQ_ABANDON'));
});
