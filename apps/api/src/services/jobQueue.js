import { randomUUID } from 'node:crypto';
import { query as defaultQuery, withDatabaseClient } from './db.js';
import { withTransaction } from './txHelper.js';

const handlers = new Map();
const memoryJobs = new Map();

function isMissingQueueTableError(error) {
    return error?.code === '42P01' || /background_jobs/i.test(String(error?.message || ''));
}

/**
 * Register a job processor function for a specific `jobType`.
 */
export function registerJobHandler(jobType, handler) {
    if (typeof jobType !== 'string' || !jobType.trim()) {
        throw new Error('Job type must be a non-empty string');
    }
    if (typeof handler !== 'function') {
        throw new TypeError('Job handler must be a function');
    }
    handlers.set(jobType.trim(), handler);
}

export function clearJobHandlers() {
    handlers.clear();
}

export function clearMemoryJobs() {
    memoryJobs.clear();
}

/**
 * Enqueue a background job in PostgreSQL `background_jobs` with graceful
 * in-memory fallback when the table has not yet been migrated.
 */
export async function enqueueJob(jobType, payload = {}, options = {}) {
    if (typeof jobType !== 'string' || !jobType.trim()) {
        throw new Error('jobType is required');
    }
    const normalizedType = jobType.trim();
    const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts >= 1 && options.maxAttempts <= 10
        ? options.maxAttempts
        : 3;
    const delayMs = Number.isFinite(Number(options.delayMs)) && Number(options.delayMs) > 0
        ? Math.floor(Number(options.delayMs))
        : 0;
    const runAfter = options.runAfter ? new Date(options.runAfter) : new Date(Date.now() + delayMs);
    const useMemoryOnly = Boolean(options.memoryOnly);

    if (!useMemoryOnly) {
        try {
            const dbQuery = options.query || defaultQuery;
            const res = await dbQuery(
                `INSERT INTO background_jobs (job_type, payload, status, max_attempts, run_after)
                 VALUES ($1, $2::jsonb, 'queued', $3, $4)
                 RETURNING id, job_type, payload, status, attempts, max_attempts, run_after, created_at, updated_at`,
                [normalizedType, JSON.stringify(payload ?? {}), maxAttempts, runAfter.toISOString()]
            );
            return { backend: 'postgres', ...res.rows[0] };
        } catch (error) {
            if (!isMissingQueueTableError(error) && options.strictDb) {
                throw error;
            }
        }
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const record = {
        id,
        job_type: normalizedType,
        payload: structuredClone(payload ?? {}),
        status: 'queued',
        attempts: 0,
        max_attempts: maxAttempts,
        result: null,
        error_message: null,
        run_after: runAfter.toISOString(),
        created_at: now,
        updated_at: now,
        backend: 'memory'
    };
    memoryJobs.set(id, record);
    return structuredClone(record);
}

/**
 * Claim and process the next eligible queued job.
 * Returns null if no eligible jobs are waiting.
 */
export async function processNextJob(options = {}) {
    const useMemoryOnly = Boolean(options.memoryOnly);

    if (!useMemoryOnly) {
        try {
            const claimed = await withTransaction(async (client) => {
                const picked = await client.query(
                    `SELECT id, job_type, payload, attempts, max_attempts
                     FROM background_jobs
                     WHERE status = 'queued' AND run_after <= NOW()
                     ORDER BY run_after ASC, created_at ASC
                     FOR UPDATE SKIP LOCKED
                     LIMIT 1`
                );
                if (!picked.rows.length) return null;
                const job = picked.rows[0];
                const updated = await client.query(
                    `UPDATE background_jobs
                     SET status = 'running', attempts = attempts + 1, updated_at = NOW()
                     WHERE id = $1
                     RETURNING id, job_type, payload, status, attempts, max_attempts`,
                    [job.id]
                );
                return updated.rows[0];
            }, { clientFactory: options.clientFactory });

            if (claimed) {
                const handler = handlers.get(claimed.job_type);
                if (!handler) {
                    const msg = `No job handler registered for ${claimed.job_type}`;
                    await defaultQuery(
                        `UPDATE background_jobs
                         SET status = 'failed', error_message = $2, updated_at = NOW()
                         WHERE id = $1`,
                        [claimed.id, msg]
                    );
                    return { ...claimed, status: 'failed', error_message: msg, backend: 'postgres' };
                }
                try {
                    const result = await handler(claimed.payload, claimed);
                    const done = await defaultQuery(
                        `UPDATE background_jobs
                         SET status = 'completed', result = $2::jsonb, error_message = NULL, updated_at = NOW()
                         WHERE id = $1
                         RETURNING *`,
                        [claimed.id, JSON.stringify(result ?? {})]
                    );
                    return { backend: 'postgres', ...done.rows[0] };
                } catch (err) {
                    const nextStatus = claimed.attempts < claimed.max_attempts ? 'queued' : 'failed';
                    const retryDelaySec = Math.min(300, 2 ** claimed.attempts);
                    const failed = await defaultQuery(
                        `UPDATE background_jobs
                         SET status = $2,
                             error_message = $3,
                             run_after = CASE WHEN $2 = 'queued' THEN NOW() + ($4 * INTERVAL '1 second') ELSE run_after END,
                             updated_at = NOW()
                         WHERE id = $1
                         RETURNING *`,
                        [claimed.id, nextStatus, String(err?.message || err).slice(0, 500), retryDelaySec]
                    );
                    return { backend: 'postgres', ...failed.rows[0] };
                }
            }
        } catch (error) {
            if (!isMissingQueueTableError(error) && options.strictDb) {
                throw error;
            }
        }
    }

    const nowMs = Date.now();
    const candidates = Array.from(memoryJobs.values())
        .filter((j) => j.status === 'queued' && Date.parse(j.run_after) <= nowMs)
        .sort((a, b) => Date.parse(a.run_after) - Date.parse(b.run_after));

    if (!candidates.length) return null;
    const job = candidates[0];
    job.status = 'running';
    job.attempts += 1;
    job.updated_at = new Date().toISOString();

    const handler = handlers.get(job.job_type);
    if (!handler) {
        job.status = 'failed';
        job.error_message = `No job handler registered for ${job.job_type}`;
        job.updated_at = new Date().toISOString();
        return structuredClone(job);
    }

    try {
        job.result = await handler(structuredClone(job.payload), structuredClone(job));
        job.status = 'completed';
        job.error_message = null;
    } catch (err) {
        job.error_message = String(err?.message || err).slice(0, 500);
        if (job.attempts < job.max_attempts) {
            job.status = 'queued';
            job.run_after = new Date(Date.now() + (options.retryDelayMs ?? 10)).toISOString();
        } else {
            job.status = 'failed';
        }
    }
    job.updated_at = new Date().toISOString();
    return structuredClone(job);
}

/**
 * Retrieve current status of a queued/running/completed/failed job.
 */
export async function getJobStatus(jobId, options = {}) {
    if (memoryJobs.has(jobId)) {
        return structuredClone(memoryJobs.get(jobId));
    }
    if (!options.memoryOnly) {
        try {
            const dbQuery = options.query || defaultQuery;
            const res = await dbQuery('SELECT * FROM background_jobs WHERE id = $1 LIMIT 1', [jobId]);
            if (res.rows.length) {
                return { backend: 'postgres', ...res.rows[0] };
            }
        } catch (error) {
            if (!isMissingQueueTableError(error) && options.strictDb) {
                throw error;
            }
        }
    }
    return null;
}

export { withDatabaseClient };

/**
 * Clean queue-backend selector for new general-purpose async workloads.
 * Defaults to BullMQ when `QUEUE_BACKEND=bullmq`; falls back to `postgres`
 * for isolated tests or legacy callers. Never replaces Coding Arena's
 * PostgreSQL `coding_judge_jobs` dispatcher.
 */
export function getQueueBackend(env = process.env) {
    const configured = String(env.QUEUE_BACKEND || '').trim().toLowerCase();
    if (configured === 'bullmq' || configured === 'postgres' || configured === 'memory') {
        return configured;
    }
    return env.NODE_ENV === 'test' ? 'memory' : 'postgres';
}

export async function enqueueManagedJob(options = {}) {
    if (getQueueBackend() === 'bullmq' && !options.memoryOnly) {
        const { getBullMqManager } = await import('./queue/bullmqAdapter.js');
        return getBullMqManager().enqueue(options);
    }
    return enqueueJob(options.jobType, options.payload ?? {}, options);
}

export async function getManagedQueueHealth() {
    if (getQueueBackend() === 'bullmq') {
        const { getBullMqManager } = await import('./queue/bullmqAdapter.js');
        return getBullMqManager().getQueueHealth();
    }
    return {
        ok: true,
        backend: getQueueBackend(),
        memoryJobs: memoryJobs.size,
        registeredHandlers: [...handlers.keys()]
    };
}
