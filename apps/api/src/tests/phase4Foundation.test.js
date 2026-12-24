import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { jwtSecret } from '../config/env.js';
import { getRedisConfig, getRedisConfigSummary } from '../config/redis.js';
import { createBullMqManager, logQueueEvent } from '../services/queue/bullmqAdapter.js';
import { QUEUE_NAMES, assertValidQueueName } from '../services/queue/queues.js';
import { getQueueBackend } from '../services/jobQueue.js';
import {
    ASSESSMENT_VERIFICATION_LEVELS,
    stripClientVerificationMetadata,
    assertTrustedVerificationElevation,
    isAssessmentServerVerified,
    resolveEffectiveVerificationLevel
} from '../services/assessmentVerification.js';
import { authRouter } from '../routes/auth.js';
import { createAdminRouter } from '../routes/admin.js';
import { createFacultyRouter } from '../routes/faculty.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { pool } from '../services/db.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const SQL_DIR = path.join(ROOT_DIR, 'apps/api/src/sql');

test('Redis config distinguishes host, Docker, and TLS URL modes without leaking credentials', () => {
    const local = getRedisConfig({ NODE_ENV: 'development', REDIS_PASSWORD: 'secret-local-value' });
    assert.equal(local.host, '127.0.0.1');
    assert.equal(local.port, 16379);
    assert.equal(local.tls, undefined);
    assert.equal(local.maxRetriesPerRequest, null);

    const docker = getRedisConfig({ NODE_ENV: 'production', REDIS_HOST: 'redis', REDIS_PORT: '6379', REDIS_PASSWORD: 'x' });
    assert.equal(docker.host, 'redis');
    assert.equal(docker.port, 6379);

    const uri = getRedisConfig({ REDIS_URL: 'rediss://default:topsecret@cache.example.invalid:6380/2' });
    assert.equal(uri.host, 'cache.example.invalid');
    assert.equal(uri.port, 6380);
    assert.equal(uri.db, 2);
    assert.deepEqual(uri.tls, { rejectUnauthorized: true });

    const summary = getRedisConfigSummary({ REDIS_URL: 'rediss://default:topsecret@cache.example.invalid:6380/2' });
    assert.equal(summary.passwordConfigured, true);
    assert.equal('password' in summary, false);
    assert.equal(JSON.stringify(summary).includes('topsecret'), false);

    assert.equal(getQueueBackend({ QUEUE_BACKEND: 'bullmq' }), 'bullmq');
    assert.equal(getQueueBackend({ NODE_ENV: 'test' }), 'memory');
    assert.throws(() => assertValidQueueName('nonexistent-queue'), /Unknown queue name/);
});

test('BullMQ adapter tracks projection lifecycle: enqueue, progress, complete, retry, dead-letter, lease recovery, cancel, and shutdown', async () => {
    const rows = new Map();
    const addedJobs = [];
    const dlqJobs = [];
    const logs = [];
    let closedWorkers = 0;
    let closedQueues = 0;

    const fakeLogger = {
        info: (msg) => logs.push(JSON.parse(msg)),
        warn: (msg) => logs.push(JSON.parse(msg)),
        error: (msg) => logs.push(JSON.parse(msg))
    };

    const fakeDbQuery = async (sql, params = []) => {
        if (/INSERT INTO background_jobs/i.test(sql)) {
            const id = randomUUID();
            const row = {
                id,
                job_type: params[0],
                queue_name: params[1],
                payload: JSON.parse(params[2]),
                status: 'queued',
                attempts: 0,
                max_attempts: params[3],
                run_after: params[4],
                user_id: params[5],
                entity_type: params[6],
                entity_id: params[7],
                progress_pct: 0,
                steps: [],
                retry_of: params[8],
                external_job_id: null,
                worker_id: null,
                lease_expires_at: null,
                result: null,
                error_message: null
            };
            rows.set(id, row);
            return { rows: [{ ...row }] };
        }
        if (/SET external_job_id = \$2/i.test(sql)) {
            const r = rows.get(params[0]);
            r.external_job_id = params[1];
            return { rows: [{ ...r }] };
        }
        if (/SET status = 'running'/i.test(sql)) {
            const r = rows.get(params[0]);
            r.status = 'running';
            r.attempts = params[1];
            r.worker_id = params[2];
            r.lease_expires_at = new Date(Date.now() + params[3]).toISOString();
            return { rows: [{ ...r }] };
        }
        if (/SET progress_pct = \$2/i.test(sql)) {
            const r = rows.get(params[0]);
            r.progress_pct = params[1];
            return { rows: [{ ...r }] };
        }
        if (/SET steps =/i.test(sql)) {
            const r = rows.get(params[0]);
            r.steps = [...(r.steps || []), JSON.parse(params[1])];
            return { rows: [{ ...r }] };
        }
        if (/SET status = 'completed'/i.test(sql)) {
            const r = rows.get(params[0]);
            r.status = 'completed';
            r.progress_pct = 100;
            r.result = JSON.parse(params[1]);
            r.lease_expires_at = null;
            return { rows: [{ ...r }] };
        }
        if (/SET status = \$2,\s*error_message = \$3/i.test(sql)) {
            const r = rows.get(params[0]);
            r.status = params[1];
            r.error_message = params[2];
            r.last_error_stack = params[3];
            r.lease_expires_at = null;
            return { rows: [{ ...r }] };
        }
        if (/SET status = 'cancelled'/i.test(sql)) {
            const r = rows.get(params[0]);
            r.status = 'cancelled';
            return { rows: [{ ...r }] };
        }
        if (/WHERE status = 'running'\s+AND lease_expires_at IS NOT NULL/i.test(sql)) {
            const recovered = [];
            for (const r of rows.values()) {
                if (r.status === 'running' && r.lease_expires_at && Date.parse(r.lease_expires_at) < Date.now()) {
                    r.status = r.attempts >= r.max_attempts ? 'dead_letter' : 'queued';
                    r.worker_id = null;
                    r.lease_expires_at = null;
                    recovered.push({ id: r.id, queue_name: r.queue_name, job_type: r.job_type, status: r.status });
                }
            }
            return { rows: recovered };
        }
        if (/FROM background_jobs WHERE id = \$1 AND user_id = \$2/i.test(sql)) {
            const r = rows.get(params[0]);
            return { rows: r && r.user_id === params[1] ? [{ ...r }] : [] };
        }
        if (/FROM background_jobs WHERE id = \$1 LIMIT 1/i.test(sql)) {
            const r = rows.get(params[0]);
            return { rows: r ? [{ ...r }] : [] };
        }
        if (/GROUP BY status/i.test(sql)) {
            const counts = new Map();
            for (const r of rows.values()) counts.set(r.status, (counts.get(r.status) || 0) + 1);
            return { rows: [...counts.entries()].map(([status, count]) => ({ status, count })) };
        }
        throw new Error(`Unexpected SQL in mock: ${sql}`);
    };

    const manager = createBullMqManager({
        dbQuery: fakeDbQuery,
        logger: fakeLogger,
        connection: { host: '127.0.0.1', port: 16379 },
        healthChecker: async () => ({ ok: true, status: 'healthy', latencyMs: 1 }),
        queueFactory: (name) => ({
            add: async (jobName, data, opts) => {
                const entry = { name, jobName, data, opts, id: opts.jobId || randomUUID() };
                if (name === QUEUE_NAMES.DEAD_LETTER) dlqJobs.push(entry);
                else addedJobs.push(entry);
                return entry;
            },
            getJob: async (id) => ({ remove: async () => { addedJobs.push({ removed: id }); } }),
            getJobCounts: async () => ({ waiting: 0, active: 0, delayed: 0, completed: 1, failed: 0, paused: 0 }),
            close: async () => { closedQueues += 1; }
        }),
        workerFactory: (_name, _processor) => ({
            on: () => {},
            close: async () => { closedWorkers += 1; }
        })
    });

    const userId = randomUUID();
    manager.registerJobProcessor('parse_resume', async (payload, ctx) => {
        await ctx.reportProgress(50, 'Extracting skills');
        return { parsed: true, resumeId: payload.resumeId };
    }, { queueName: QUEUE_NAMES.AI_PROCESSING });

    // Enqueue + execute success path
    const job1 = await manager.enqueue({
        jobType: 'parse_resume',
        payload: { resumeId: 'res-1' },
        userId,
        entityType: 'resume',
        entityId: 'res-1'
    });
    assert.equal(job1.backend, 'bullmq');
    assert.equal(job1.queue_name, QUEUE_NAMES.AI_PROCESSING);

    const out = await manager.executeBullJob(QUEUE_NAMES.AI_PROCESSING, {
        id: job1.external_job_id,
        name: 'parse_resume',
        data: { projectionId: job1.id, jobType: 'parse_resume', payload: { resumeId: 'res-1' } },
        attemptsMade: 0,
        opts: { attempts: 3 }
    });
    assert.deepEqual(out, { parsed: true, resumeId: 'res-1' });
    const completed = await manager.getJob(job1.id, { userId });
    assert.equal(completed.status, 'completed');
    assert.equal(completed.progress_pct, 100);
    assert.equal(completed.steps.length, 1);
    assert.equal(await manager.getJob(job1.id, { userId: randomUUID() }), null);

    // Retry & dead-letter exhaustion path
    manager.registerJobProcessor('flaky_webhook', async () => {
        throw new Error('Upstream 502');
    }, { queueName: QUEUE_NAMES.WEBHOOKS_OUTBOUND });

    const job2 = await manager.enqueue({
        jobType: 'flaky_webhook',
        payload: { endpointId: 'ep-1' },
        userId,
        maxAttempts: 2
    });
    await assert.rejects(() => manager.executeBullJob(QUEUE_NAMES.WEBHOOKS_OUTBOUND, {
        id: job2.external_job_id,
        name: 'flaky_webhook',
        data: { projectionId: job2.id, jobType: 'flaky_webhook', payload: {} },
        attemptsMade: 0,
        opts: { attempts: 2 }
    }), /Upstream 502/);
    assert.equal((await manager.getJob(job2.id, { userId })).status, 'queued');
    assert.equal(dlqJobs.length, 0);

    await assert.rejects(() => manager.executeBullJob(QUEUE_NAMES.WEBHOOKS_OUTBOUND, {
        id: job2.external_job_id,
        name: 'flaky_webhook',
        data: { projectionId: job2.id, jobType: 'flaky_webhook', payload: {} },
        attemptsMade: 1,
        opts: { attempts: 2 }
    }), /Upstream 502/);
    assert.equal((await manager.getJob(job2.id, { userId })).status, 'dead_letter');
    assert.equal(dlqJobs.length, 1);

    // Manual retry creates new row with retry_of lineage
    const retried = await manager.retryJob(job2.id, { actorId: userId });
    assert.equal(retried.retry_of, job2.id);
    assert.equal(retried.status, 'queued');

    // Cancel queued retry
    const cancelled = await manager.cancelJob(retried.id, { actorId: userId });
    assert.equal(cancelled.status, 'cancelled');

    // Stale lease recovery
    const stale = await manager.enqueue({ jobType: 'parse_resume', userId });
    rows.get(stale.id).status = 'running';
    rows.get(stale.id).attempts = 1;
    rows.get(stale.id).max_attempts = 3;
    rows.get(stale.id).lease_expires_at = new Date(Date.now() - 60000).toISOString();
    const recovered = await manager.recoverStaleLeases();
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].status, 'queued');

    // Secret scrubbing in logs
    logQueueEvent('info', 'secret_check', { password: 'should-not-appear', apiToken: 'nope', jobId: 'ok' }, fakeLogger);
    assert.equal(JSON.stringify(logs).includes('should-not-appear'), false);
    assert.equal(JSON.stringify(logs).includes('nope'), false);

    // Workers start, health checks report accurately, graceful close
    const started = manager.startWorkers();
    assert.equal(started.length, 5);
    const health = await manager.getQueueHealth();
    assert.equal(health.ok, true);
    assert.equal(health.activeWorkers.length, 5);
    await manager.closeAll();
    assert.equal(closedWorkers, 5);
    assert.ok(closedQueues >= 5);
});

test('Assessment verification levels enforce server-controlled trust boundaries', () => {
    const cleaned = stripClientVerificationMetadata({
        note: 'Practice attempt',
        verificationLevel: 'proctored_verified',
        verification_level: 'server_verified',
        verified: true,
        serverGraded: true,
        source: 'server_practice_v1',
        proctored: true
    });
    assert.deepEqual(cleaned, { note: 'Practice attempt' });

    assert.deepEqual(
        assertTrustedVerificationElevation({
            targetLevel: ASSESSMENT_VERIFICATION_LEVELS.SERVER_VERIFIED,
            serviceName: 'practice_assessments_router'
        }),
        { verificationLevel: 'server_verified', verifiedByService: 'practice_assessments_router' }
    );
    assert.throws(
        () => assertTrustedVerificationElevation({
            targetLevel: ASSESSMENT_VERIFICATION_LEVELS.PROCTORED_VERIFIED,
            serviceName: 'client_browser'
        }),
        (err) => err.statusCode === 403 && err.code === 'VERIFICATION_ELEVATION_FORBIDDEN'
    );

    // self_reported is always rejected even if metadata claims server_practice_v1
    assert.equal(isAssessmentServerVerified({
        verification_level: 'self_reported',
        metadata: { source: 'server_practice_v1' }
    }), false);
    assert.equal(isAssessmentServerVerified({
        verification_level: 'server_verified',
        verified_by_service: 'practice_assessments_router',
        metadata: { source: 'server_practice_v1' }
    }), true);
    assert.equal(isAssessmentServerVerified({
        verification_level: 'proctored_verified',
        verified_by_service: 'proctored_assessment_engine',
        metadata: {}
    }), true);
    assert.equal(resolveEffectiveVerificationLevel({ metadata: {} }), 'self_reported');
});

test('Faculty role foundation blocks self-registration, supports admin provisioning, and enforces RBAC', async (t) => {
    const users = new Map();
    const facultyProfiles = new Map();
    const origQuery = pool.query;
    t.mock.method(pool, 'query', async (sql, params = []) => {
        if (/FROM revoked_access_tokens/i.test(sql)) return { rows: [] };
        if (/FROM users\s+WHERE id = \$1/i.test(sql)) {
            const u = users.get(params[0]);
            return { rows: u ? [u] : [] };
        }
        if (/INSERT INTO audit_log/i.test(sql)) return { rows: [] };
        return origQuery.call(pool, sql, params);
    });

    const mockDb = async (sql, params = []) => {
        if (/SELECT id FROM users WHERE LOWER\(email\)/i.test(sql)) {
            const found = [...users.values()].find((u) => u.email.toLowerCase() === params[0]);
            return { rows: found ? [{ id: found.id }] : [] };
        }
        if (/INSERT INTO users/i.test(sql)) {
            const id = randomUUID();
            const row = { id, name: params[0], email: params[1], password_hash: params[2], role: 'faculty', is_active: true, created_at: new Date().toISOString() };
            users.set(id, row);
            return { rows: [row] };
        }
        if (/INSERT INTO faculty_profiles/i.test(sql)) {
            const fp = { user_id: params[0], college_user_id: params[1], department: params[2], designation: params[3], employee_code: params[4], specialization: params[5], office_location: null, institution_name: null };
            facultyProfiles.set(params[0], fp);
            return { rows: [fp] };
        }
        if (/FROM users u\s+LEFT JOIN faculty_profiles/i.test(sql)) {
            const u = users.get(params[0]);
            const fp = facultyProfiles.get(params[0]);
            return { rows: u ? [{ ...u, ...(fp || {}) }] : [] };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
    };

    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter);
    app.use('/api/admin', authenticateToken, createAdminRouter({ query: mockDb }));
    app.use('/api/faculty', authenticateToken, createFacultyRouter({ query: mockDb }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;

    // Public self-registration as faculty is forbidden
    const regFaculty = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Self Faculty', email: 'selffac@example.invalid', password: 'StrongPassword123!', role: 'faculty' })
    });
    assert.equal(regFaculty.status, 400);

    const adminToken = jwt.sign({ userId: randomUUID(), email: 'admin@example.invalid', role: 'admin', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
    const studentToken = jwt.sign({ userId: randomUUID(), email: 'student@example.invalid', role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });

    // Student cannot provision faculty or access faculty routes
    assert.equal((await fetch(`${base}/api/admin/users/faculty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ name: 'No', email: 'no@example.invalid', password: 'StrongPassword123!' })
    })).status, 403);
    assert.equal((await fetch(`${base}/api/faculty/status`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    })).status, 403);

    // Admin provisions faculty successfully
    const createdRes = await fetch(`${base}/api/admin/users/faculty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
            name: 'Dr. Meera Kulkarni',
            email: 'meera.kulkarni@example.invalid',
            password: 'StrongPassword123!',
            department: 'Computer Engineering',
            designation: 'Associate Professor'
        })
    });
    assert.equal(createdRes.status, 201);
    const createdBody = await createdRes.json();
    assert.equal(createdBody.user.role, 'faculty');

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${base}/api/admin/users/faculty`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
            name: 'Dup',
            email: 'meera.kulkarni@example.invalid',
            password: 'StrongPassword123!'
        })
    });
    assert.equal(dupRes.status, 409);

    // Faculty token works on /api/auth/me and /api/faculty/*
    const facultyToken = jwt.sign({
        userId: createdBody.user.id,
        email: createdBody.user.email,
        role: 'faculty',
        jti: randomUUID()
    }, jwtSecret, { expiresIn: '1h' });

    const meRes = await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${facultyToken}` } });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.role, 'faculty');

    const statusRes = await fetch(`${base}/api/faculty/status`, { headers: { Authorization: `Bearer ${facultyToken}` } });
    assert.equal(statusRes.status, 200);
    assert.equal((await statusRes.json()).role, 'faculty');

    const profileRes = await fetch(`${base}/api/faculty/me`, { headers: { Authorization: `Bearer ${facultyToken}` } });
    assert.equal(profileRes.status, 200);
    assert.equal((await profileRes.json()).profile.department, 'Computer Engineering');
});

test('Migrations 033–040 exist in initDb.js, contain zero destructive DDL, and do not enable unavailable pgvector', () => {
    const expected = [
        '033_roles_and_academic_profiles.sql',
        '034_audit_and_background_jobs_foundation.sql',
        '035_remediation_tasks.sql',
        '036_placement_drives_stages_and_offers.sql',
        '037_mock_interview_rubric_extensions.sql',
        '038_evidence_packets_and_github_telemetry.sql',
        '039_faculty_annotations_and_office_hours.sql',
        '040_cohort_drift_and_webhooks.sql'
    ];
    const initDbSrc = fs.readFileSync(path.join(ROOT_DIR, 'apps/api/src/initDb.js'), 'utf8');
    for (const file of expected) {
        const fullPath = path.join(SQL_DIR, file);
        assert.ok(fs.existsSync(fullPath), `Missing migration file ${file}`);
        assert.ok(initDbSrc.includes(`'${file}'`), `${file} not registered in initDb.js`);
        const sql = fs.readFileSync(fullPath, 'utf8');
        const stripped = sql.replace(/--.*$/gm, '');
        assert.equal(/\b(DROP\s+TABLE|TRUNCATE|DELETE\s+FROM|DROP\s+DATABASE|DROP\s+SCHEMA|DROP\s+COLUMN)\b/i.test(stripped), false, `Destructive SQL found in ${file}`);
        assert.equal(/\bCREATE\s+EXTENSION\s+(IF\s+NOT\s+EXISTS\s+)?vector\b/i.test(stripped), false, `Unguarded pgvector extension in ${file}`);
    }
});
