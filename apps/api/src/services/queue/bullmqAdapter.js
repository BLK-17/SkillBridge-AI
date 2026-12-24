import { hostname } from 'node:os';
import { Queue, Worker } from 'bullmq';
import { query as defaultQuery } from '../db.js';
import { getRedisConfig, checkRedisHealth } from '../../config/redis.js';
import {
    QUEUE_NAMES,
    ALL_WORK_QUEUES,
    DEFAULT_JOB_OPTIONS,
    QUEUE_DEFAULTS,
    assertValidQueueName
} from './queues.js';
import { publishJobEvent } from './jobEventsService.js';
import {
    classifyJobFailure,
    computeNextRetryAt,
    shouldAutoRetryCategory
} from './jobTrackingService.js';

const DEFAULT_LEASE_MS = 5 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeErrorMessage(err) {
    return String(err?.message || err || 'Unknown job error').slice(0, 500);
}

function sanitizeLogMeta(meta = {}) {
    const clean = {};
    for (const [key, value] of Object.entries(meta)) {
        if (/pass|secret|token|authorization|cookie|credential/i.test(key)) continue;
        clean[key] = value;
    }
    return clean;
}

export function logQueueEvent(level, event, meta = {}, logger = console) {
    const entry = JSON.stringify({
        ts: new Date().toISOString(),
        component: 'bullmq-adapter',
        level,
        event,
        ...sanitizeLogMeta(meta)
    });
    if (level === 'error') logger.error(entry);
    else if (level === 'warn') logger.warn(entry);
    else logger.info(entry);
}

/**
 * Creates a reusable BullMQ + PostgreSQL projection queue manager.
 *
 * - BullMQ (Redis) handles transport, delayed scheduling, exponential backoff,
 *   concurrency, and retries for general-purpose async workloads.
 * - PostgreSQL `background_jobs` serves as the durable UI/audit projection
 *   (status, progress_pct, steps, worker_id, lease metadata, retry_of, dead_letter).
 * - Injectable `queueFactory`, `workerFactory`, `healthChecker`, and `dbQuery`
 *   allow deterministic unit testing without a live Redis server.
 */
export function createBullMqManager(deps = {}) {
    const dbQuery = deps.dbQuery || defaultQuery;
    const queueFactory = deps.queueFactory || ((name, opts) => new Queue(name, opts));
    const workerFactory = deps.workerFactory || ((name, processor, opts) => new Worker(name, processor, opts));
    const healthChecker = deps.healthChecker || checkRedisHealth;
    const env = deps.env || process.env;
    const logger = deps.logger || console;
    const workerIdPrefix = deps.workerIdPrefix || `${hostname()}:${process.pid}`;
    const leaseMs = Number.isInteger(deps.leaseMs) && deps.leaseMs > 0 ? deps.leaseMs : DEFAULT_LEASE_MS;

    const queues = new Map();
    const workers = new Map();
    const processors = new Map(); // jobType -> { handler, queueName }
    const stats = {
        activeJobsCount: 0,
        processedCount: 0,
        failedCount: 0,
        lastJobAt: null
    };

    function resolveConnection() {
        return deps.connection || getRedisConfig(env);
    }

    function getQueue(queueName = QUEUE_NAMES.AI_PROCESSING) {
        const name = assertValidQueueName(queueName);
        if (!queues.has(name)) {
            const q = queueFactory(name, {
                connection: resolveConnection(),
                defaultJobOptions: DEFAULT_JOB_OPTIONS
            });
            queues.set(name, q);
            logQueueEvent('info', 'queue_registered', { queueName: name }, logger);
        }
        return queues.get(name);
    }

    function registerJobProcessor(jobType, handler, { queueName = QUEUE_NAMES.AI_PROCESSING } = {}) {
        const normalizedType = String(jobType || '').trim();
        if (!normalizedType) throw new Error('jobType is required');
        if (typeof handler !== 'function') throw new TypeError('Job handler must be a function');
        const targetQueue = assertValidQueueName(queueName);
        processors.set(normalizedType, { handler, queueName: targetQueue });
        logQueueEvent('info', 'processor_registered', { jobType: normalizedType, queueName: targetQueue }, logger);
    }

    async function appendJobStep(jobId, stepName, status, message = null) {
        const entry = {
            name: String(stepName).slice(0, 120),
            status,
            message: message ? String(message).slice(0, 300) : null,
            at: new Date().toISOString()
        };
        await dbQuery(
            `UPDATE background_jobs
             SET steps = COALESCE(steps, '[]'::jsonb) || jsonb_build_array($2::jsonb),
                 heartbeat_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1`,
            [jobId, JSON.stringify(entry)]
        ).catch(() => {});
    }

    async function updateProgress(jobId, progressPct, stepMessage = null, bullJob = null) {
        const bounded = Math.max(0, Math.min(100, Math.round(Number(progressPct) || 0)));
        if (bullJob && typeof bullJob.updateProgress === 'function') {
            await bullJob.updateProgress(bounded).catch(() => {});
        }
        const updRes = await dbQuery(
            `UPDATE background_jobs
             SET progress_pct = $2,
                 current_stage = COALESCE($4::text, current_stage),
                 heartbeat_at = NOW(),
                 lease_expires_at = NOW() + ($3 * INTERVAL '1 millisecond'),
                 updated_at = NOW()
             WHERE id = $1
             RETURNING id, user_id, college_user_id, queue_name, job_type, status, progress_pct, current_stage, attempts, max_attempts, updated_at`,
            [jobId, bounded, leaseMs, stepMessage ? String(stepMessage).slice(0, 120) : null]
        ).catch(() => ({ rows: [] }));
        if (stepMessage) {
            await appendJobStep(jobId, 'progress', 'info', stepMessage);
        }
        if (updRes?.rows?.[0]) {
            try {
                publishJobEvent({ type: 'job.progress', job: updRes.rows[0] });
            } catch { /* non-blocking event broadcast */ }
        }
    }

    async function enqueue({
        queueName = null,
        jobType,
        payload = {},
        userId = null,
        entityType = null,
        entityId = null,
        maxAttempts = null,
        backoffDelayMs = null,
        delayMs = 0,
        priority = undefined,
        retryOf = null,
        idempotencyKey = null
    }) {
        const normalizedType = String(jobType || '').trim();
        if (!normalizedType) throw new Error('jobType is required');
        const registered = processors.get(normalizedType);
        const resolvedQueue = assertValidQueueName(queueName || registered?.queueName || QUEUE_NAMES.AI_PROCESSING);
        const queueCfg = QUEUE_DEFAULTS[resolvedQueue] || { attempts: 3, backoffDelayMs: 2000 };
        const attempts = Number.isInteger(maxAttempts) && maxAttempts >= 1 && maxAttempts <= 10
            ? maxAttempts
            : queueCfg.attempts;
        const delay = Number.isFinite(Number(delayMs)) && Number(delayMs) > 0 ? Math.floor(Number(delayMs)) : 0;
        const backoffDelay = Number.isInteger(backoffDelayMs) && backoffDelayMs >= 50
            ? backoffDelayMs
            : queueCfg.backoffDelayMs;
        const runAfterIso = new Date(Date.now() + delay).toISOString();
        const safeUserId = userId && UUID_RE.test(String(userId)) ? String(userId) : null;
        const safeRetryOf = retryOf && UUID_RE.test(String(retryOf)) ? String(retryOf) : null;

        const inserted = await dbQuery(
            `INSERT INTO background_jobs
                (job_type, queue_name, payload, status, attempts, max_attempts, run_after,
                 user_id, entity_type, entity_id, progress_pct, steps, retry_of)
             VALUES ($1, $2, $3::jsonb, 'queued', 0, $4, $5, $6, $7, $8, 0, '[]'::jsonb, $9)
             RETURNING *`,
            [
                normalizedType,
                resolvedQueue,
                JSON.stringify(payload ?? {}),
                attempts,
                runAfterIso,
                safeUserId,
                entityType ? String(entityType).slice(0, 80) : null,
                entityId ? String(entityId).slice(0, 120) : null,
                safeRetryOf
            ]
        );
        const projection = inserted.rows[0];
        // BullMQ 6.x rejects ':' inside custom jobId values
        const bullJobId = idempotencyKey
            ? `${resolvedQueue}__${String(idempotencyKey).replaceAll(':', '_')}`
            : projection.id;

        const queue = getQueue(resolvedQueue);
        try {
            const bullJob = await queue.add(
                normalizedType,
                {
                    projectionId: projection.id,
                    jobType: normalizedType,
                    payload: payload ?? {},
                    userId: safeUserId,
                    entityType: projection.entity_type,
                    entityId: projection.entity_id
                },
                {
                    jobId: bullJobId,
                    attempts,
                    backoff: { type: 'exponential', delay: backoffDelay },
                    ...(delay > 0 ? { delay } : {}),
                    ...(Number.isInteger(priority) ? { priority } : {})
                }
            );
            const extId = String(bullJob?.id ?? bullJobId);
            const updated = await dbQuery(
                `UPDATE background_jobs SET external_job_id = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
                [projection.id, extId]
            );
            const row = updated.rows[0] || { ...projection, external_job_id: extId };
            logQueueEvent('info', 'job_enqueued', {
                jobId: row.id,
                externalJobId: extId,
                queueName: resolvedQueue,
                jobType: normalizedType,
                attempts
            }, logger);
            try {
                publishJobEvent({ type: 'job.queued', job: row });
            } catch { /* non-blocking event broadcast */ }
            return { backend: 'bullmq', ...row };
        } catch (error) {
            await dbQuery(
                `UPDATE background_jobs
                 SET status = 'failed', error_message = $2, finished_at = NOW(), updated_at = NOW()
                 WHERE id = $1`,
                [projection.id, `Enqueue failed: ${sanitizeErrorMessage(error)}`]
            ).catch(() => {});
            logQueueEvent('error', 'job_enqueue_failed', {
                jobId: projection.id,
                queueName: resolvedQueue,
                jobType: normalizedType,
                error: error?.code || error?.name
            }, logger);
            throw error;
        }
    }

    async function executeBullJob(queueName, bullJob) {
        const data = bullJob?.data || {};
        const projectionId = data.projectionId;
        const jobType = data.jobType || bullJob?.name;
        const attemptNumber = Number(bullJob?.attemptsMade ?? 0) + 1;
        const maxAttempts = Number(bullJob?.opts?.attempts ?? DEFAULT_JOB_OPTIONS.attempts);
        const workerId = `${workerIdPrefix}:${queueName}`;

        if (projectionId) {
            await dbQuery(
                `UPDATE background_jobs
                 SET status = 'running',
                     attempts = $2,
                     worker_id = $3,
                     started_at = COALESCE(started_at, NOW()),
                     heartbeat_at = NOW(),
                     lease_expires_at = NOW() + ($4 * INTERVAL '1 millisecond'),
                     error_message = NULL,
                     updated_at = NOW()
                 WHERE id = $1`,
                [projectionId, attemptNumber, workerId, leaseMs]
            );
        }

        const registration = processors.get(jobType);
        if (!registration) {
            const err = new Error(`No processor registered for jobType "${jobType}"`);
            err.unrecoverable = true;
            throw err;
        }

        const ctx = {
            jobId: projectionId || String(bullJob?.id || ''),
            externalJobId: String(bullJob?.id || ''),
            queueName,
            attempt: attemptNumber,
            maxAttempts,
            workerId,
            reportProgress: (pct, msg) => (projectionId ? updateProgress(projectionId, pct, msg, bullJob) : Promise.resolve())
        };

        logQueueEvent('info', 'job_started', {
            jobId: ctx.jobId,
            queueName,
            jobType,
            attempt: attemptNumber,
            maxAttempts,
            workerId
        }, logger);

        stats.activeJobsCount += 1;
        stats.lastJobAt = new Date().toISOString();
        try {
            if (projectionId) {
                try {
                    publishJobEvent({
                        type: 'job.started',
                        job: {
                            id: projectionId,
                            externalJobId: String(bullJob?.id || ''),
                            queueName,
                            jobType,
                            status: 'running',
                            progressPct: 0,
                            attempts: attemptNumber,
                            maxAttempts,
                            userId: data.userId || null
                        }
                    });
                } catch { /* non-blocking event broadcast */ }
            }
            const result = await registration.handler(data.payload ?? {}, ctx);
            stats.processedCount += 1;
            if (projectionId) {
                const doneRes = await dbQuery(
                    `UPDATE background_jobs
                     SET status = 'completed',
                         progress_pct = 100,
                         current_stage = 'Completed',
                         result = $2::jsonb,
                         error_message = NULL,
                         failure_category = NULL,
                         next_retry_at = NULL,
                         lease_expires_at = NULL,
                         heartbeat_at = NOW(),
                         finished_at = NOW(),
                         updated_at = NOW()
                     WHERE id = $1
                     RETURNING id, user_id, college_user_id, queue_name, job_type, status, progress_pct, current_stage, attempts, max_attempts, updated_at`,
                    [projectionId, JSON.stringify(result ?? {})]
                );
                if (doneRes?.rows?.[0]) {
                    try {
                        publishJobEvent({ type: 'job.completed', job: doneRes.rows[0] });
                    } catch { /* non-blocking */ }
                }
            }
            logQueueEvent('info', 'job_completed', { jobId: ctx.jobId, queueName, jobType, attempt: attemptNumber }, logger);
            return result;
        } catch (error) {
            stats.failedCount += 1;
            const failureCategory = classifyJobFailure(error);
            const autoRetryAllowed = shouldAutoRetryCategory(failureCategory);
            const isTerminal = Boolean(error?.unrecoverable) || !autoRetryAllowed || attemptNumber >= maxAttempts;
            const safeMsg = sanitizeErrorMessage(error);
            const nextStatus = isTerminal ? 'dead_letter' : 'queued';
            const nextRetryAt = isTerminal ? null : computeNextRetryAt(attemptNumber);

            if (projectionId) {
                const errRes = await dbQuery(
                    `UPDATE background_jobs
                     SET status = $2,
                         error_message = $3,
                         last_error_stack = $4,
                         failure_category = $5,
                         next_retry_at = $6,
                         current_stage = CASE WHEN $2 = 'dead_letter' THEN 'Moved to dead-letter queue' ELSE 'Retry scheduled' END,
                         lease_expires_at = NULL,
                         heartbeat_at = NOW(),
                         finished_at = CASE WHEN $2 = 'dead_letter' THEN NOW() ELSE NULL END,
                         updated_at = NOW()
                     WHERE id = $1
                     RETURNING id, user_id, college_user_id, queue_name, job_type, status, progress_pct, current_stage, failure_category, next_retry_at, attempts, max_attempts, updated_at`,
                    [
                        projectionId,
                        nextStatus,
                        safeMsg,
                        String(error?.stack || '').slice(0, 2000) || null,
                        failureCategory,
                        nextRetryAt
                    ]
                );
                if (errRes?.rows?.[0]) {
                    try {
                        publishJobEvent({
                            type: isTerminal ? 'job.dead_letter' : 'job.retry_scheduled',
                            job: errRes.rows[0]
                        });
                    } catch { /* non-blocking */ }
                }
            }

            if (isTerminal && queueName !== QUEUE_NAMES.DEAD_LETTER) {
                try {
                    const dlq = getQueue(QUEUE_NAMES.DEAD_LETTER);
                    await dlq.add(
                        'dead-letter',
                        {
                            originalQueue: queueName,
                            projectionId,
                            jobType,
                            failureCategory,
                            attemptsMade: attemptNumber,
                            maxAttempts,
                            errorMessage: safeMsg,
                            failedAt: new Date().toISOString()
                        },
                        { attempts: 1, removeOnComplete: { count: 1000 } }
                    );
                } catch (dlqError) {
                    logQueueEvent('warn', 'dlq_push_failed', {
                        jobId: ctx.jobId,
                        originalQueue: queueName,
                        error: dlqError?.code || dlqError?.name
                    }, logger);
                }
            }

            logQueueEvent(isTerminal ? 'error' : 'warn', isTerminal ? 'job_dead_lettered' : 'job_retry_scheduled', {
                jobId: ctx.jobId,
                queueName,
                jobType,
                failureCategory,
                attempt: attemptNumber,
                maxAttempts,
                nextStatus,
                nextRetryAt,
                error: safeMsg
            }, logger);
            throw error;
        } finally {
            stats.activeJobsCount = Math.max(0, stats.activeJobsCount - 1);
        }
    }

    function startWorkers({ queueNames = ALL_WORK_QUEUES, concurrencyOverrides = {} } = {}) {
        const started = [];
        for (const rawName of queueNames) {
            const queueName = assertValidQueueName(rawName);
            if (queueName === QUEUE_NAMES.DEAD_LETTER || workers.has(queueName)) continue;
            const concurrency = Number.isInteger(concurrencyOverrides[queueName])
                ? concurrencyOverrides[queueName]
                : (QUEUE_DEFAULTS[queueName]?.concurrency || 2);

            const worker = workerFactory(
                queueName,
                async (bullJob) => executeBullJob(queueName, bullJob),
                {
                    connection: resolveConnection(),
                    concurrency
                }
            );
            worker.on?.('error', (err) => {
                logQueueEvent('error', 'worker_error', { queueName, error: err?.code || err?.message }, logger);
            });
            workers.set(queueName, worker);
            started.push(queueName);
            logQueueEvent('info', 'worker_started', { queueName, concurrency }, logger);
        }
        return started;
    }

    async function recoverStaleLeases() {
        const res = await dbQuery(
            `UPDATE background_jobs
             SET status = CASE WHEN attempts >= max_attempts THEN 'dead_letter' ELSE 'queued' END,
                 worker_id = NULL,
                 lease_expires_at = NULL,
                 error_message = COALESCE(error_message, 'Recovered from expired worker lease'),
                 finished_at = CASE WHEN attempts >= max_attempts THEN NOW() ELSE NULL END,
                 updated_at = NOW()
             WHERE status = 'running'
               AND lease_expires_at IS NOT NULL
               AND lease_expires_at < NOW()
             RETURNING id, queue_name, job_type, status`
        );
        if (res.rows.length > 0) {
            logQueueEvent('warn', 'stale_leases_recovered', { count: res.rows.length }, logger);
        }
        return res.rows;
    }

    async function getJob(jobId, { userId = null, allowAny = false } = {}) {
        if (!UUID_RE.test(String(jobId || ''))) return null;
        const params = allowAny ? [jobId] : [jobId, userId];
        const where = allowAny ? 'WHERE id = $1' : 'WHERE id = $1 AND user_id = $2';
        const res = await dbQuery(`SELECT * FROM background_jobs ${where} LIMIT 1`, params);
        return res.rows[0] ? { backend: 'bullmq', ...res.rows[0] } : null;
    }

    async function retryJob(jobId, { actorId = null, allowAny = false } = {}) {
        const existing = await getJob(jobId, { userId: actorId, allowAny });
        if (!existing) return null;
        if (!['failed', 'dead_letter', 'cancelled'].includes(existing.status)) {
            throw new Error(`Only failed, dead_letter, or cancelled jobs can be retried (current: ${existing.status})`);
        }
        return enqueue({
            queueName: existing.queue_name || QUEUE_NAMES.AI_PROCESSING,
            jobType: existing.job_type,
            payload: existing.payload || {},
            userId: existing.user_id,
            entityType: existing.entity_type,
            entityId: existing.entity_id,
            maxAttempts: existing.max_attempts || 3,
            retryOf: existing.id
        });
    }

    async function cancelJob(jobId, { actorId = null, allowAny = false } = {}) {
        const existing = await getJob(jobId, { userId: actorId, allowAny });
        if (!existing) return null;
        if (!['queued', 'failed'].includes(existing.status)) {
            throw new Error(`Job cannot be cancelled in status "${existing.status}"`);
        }
        if (existing.external_job_id && queues.has(existing.queue_name)) {
            const bullJob = await queues.get(existing.queue_name).getJob?.(existing.external_job_id).catch(() => null);
            await bullJob?.remove?.().catch(() => {});
        }
        const updated = await dbQuery(
            `UPDATE background_jobs
             SET status = 'cancelled', finished_at = NOW(), updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [existing.id]
        );
        logQueueEvent('info', 'job_cancelled', { jobId: existing.id, queueName: existing.queue_name }, logger);
        return updated.rows[0] ? { backend: 'bullmq', ...updated.rows[0] } : null;
    }

    async function getQueueHealth() {
        const redis = await healthChecker(env);
        const queueCounts = {};
        if (redis.ok) {
            for (const name of ALL_WORK_QUEUES) {
                try {
                    const q = getQueue(name);
                    queueCounts[name] = await q.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed', 'paused');
                } catch (error) {
                    queueCounts[name] = { error: error?.code || error?.name || 'QUEUE_STATUS_ERROR' };
                }
            }
        }
        let pgCounts = null;
        try {
            const res = await dbQuery(
                `SELECT status, COUNT(*)::int AS count
                 FROM background_jobs
                 GROUP BY status`
            );
            pgCounts = Object.fromEntries(res.rows.map((r) => [r.status, Number(r.count)]));
        } catch {
            pgCounts = null;
        }
        return {
            ok: redis.ok,
            backend: 'bullmq',
            redis,
            activeWorkers: [...workers.keys()],
            queues: queueCounts,
            postgresProjection: pgCounts
        };
    }

    async function closeAll() {
        const workerEntries = [...workers.entries()];
        workers.clear();
        for (const [name, worker] of workerEntries) {
            try {
                await worker.close?.();
                logQueueEvent('info', 'worker_closed', { queueName: name }, logger);
            } catch (err) {
                logQueueEvent('warn', 'worker_close_error', { queueName: name, error: err?.message }, logger);
            }
        }
        const queueEntries = [...queues.entries()];
        queues.clear();
        for (const [name, queue] of queueEntries) {
            try {
                await queue.close?.();
            } catch (err) {
                logQueueEvent('warn', 'queue_close_error', { queueName: name, error: err?.message }, logger);
            }
        }
    }

    function getWorkerStats() {
        return {
            ...stats,
            activeWorkers: [...workers.keys()]
        };
    }

    return {
        getQueue,
        registerJobProcessor,
        enqueue,
        executeBullJob,
        startWorkers,
        recoverStaleLeases,
        getJob,
        retryJob,
        cancelJob,
        getQueueHealth,
        getWorkerStats,
        closeAll
    };
}

let defaultManager = null;

export function getBullMqManager() {
    if (!defaultManager) {
        defaultManager = createBullMqManager();
    }
    return defaultManager;
}
