import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { query as defaultQuery } from '../db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { defaultExecutionQueue } from './executionQueue.js';

export async function enqueueDurableJob({
    submissionId,
    userId,
    problemId,
    problemVersion = 1,
    language = 'javascript',
    priority = 5,
    maxAttempts = 2
}, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `INSERT INTO coding_judge_jobs
         (submission_id, user_id, problem_id, problem_version, language, status, priority, max_attempts)
         VALUES ($1, $2, $3, $4, $5, 'queued', $6, $7)
         ON CONFLICT (submission_id) DO UPDATE SET updated_at = NOW()
         RETURNING id, submission_id, status, attempts, max_attempts, created_at`,
        [submissionId, userId, problemId, problemVersion, language, priority, maxAttempts]
    );
    return res.rows[0] || null;
}

export async function claimNextDurableJob(workerId, { leaseSeconds = 45 } = {}, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `UPDATE coding_judge_jobs
         SET status = 'processing',
             worker_id = $1,
             heartbeat_at = NOW(),
             lease_expires_at = NOW() + ($2 || ' seconds')::interval,
             attempts = attempts + 1,
             updated_at = NOW()
         WHERE id = (
             SELECT id FROM coding_judge_jobs
             WHERE status = 'queued'
             ORDER BY priority ASC, created_at ASC
             FOR UPDATE SKIP LOCKED
             LIMIT 1
         )
         RETURNING *`,
        [workerId, String(Math.max(10, Number(leaseSeconds) || 45))]
    );
    return res.rows[0] || null;
}

export async function heartbeatDurableJob(jobId, workerId, { leaseSeconds = 45 } = {}, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `UPDATE coding_judge_jobs
         SET heartbeat_at = NOW(),
             lease_expires_at = NOW() + ($3 || ' seconds')::interval,
             updated_at = NOW()
         WHERE id = $1 AND worker_id = $2 AND status = 'processing'
         RETURNING id, lease_expires_at, heartbeat_at`,
        [jobId, workerId, String(Math.max(10, Number(leaseSeconds) || 45))]
    ).catch(() => ({ rows: [] }));
    return res.rows[0] || null;
}

export async function completeDurableJob(jobId, { failed = false, error = null } = {}, dbQuery = defaultQuery) {
    const nextStatus = failed ? 'failed' : 'completed';
    const res = await dbQuery(
        `UPDATE coding_judge_jobs
         SET status = $2,
             last_error = $3,
             lease_expires_at = NULL,
             updated_at = NOW()
         WHERE id = $1 AND status = 'processing'
         RETURNING id, status`,
        [jobId, nextStatus, error ? String(error).slice(0, 300) : null]
    ).catch(() => ({ rows: [] }));
    return res.rows[0] || null;
}

export async function recoverStaleDurableJobs(dbQuery = defaultQuery) {
    const requeued = await dbQuery(
        `UPDATE coding_judge_jobs
         SET status = 'queued',
             worker_id = NULL,
             lease_expires_at = NULL,
             last_error = 'Re-queued automatically after expired worker lease',
             updated_at = NOW()
         WHERE status = 'processing'
           AND lease_expires_at IS NOT NULL
           AND lease_expires_at < NOW()
           AND attempts < max_attempts
         RETURNING id, submission_id`
    ).catch(() => ({ rows: [] }));

    for (const r of requeued.rows) {
        await dbQuery(
            `UPDATE coding_submissions
             SET status = 'queued', verdict = 'queued', updated_at = NOW()
             WHERE id = $1 AND status IN ('processing', 'compiling', 'running')`,
            [r.submission_id]
        ).catch(() => {});
    }

    const deadLettered = await dbQuery(
        `UPDATE coding_judge_jobs
         SET status = 'dead_letter',
             lease_expires_at = NULL,
             last_error = COALESCE(last_error, 'Exceeded max judge worker retry attempts'),
             updated_at = NOW()
         WHERE status = 'processing'
           AND lease_expires_at IS NOT NULL
           AND lease_expires_at < NOW()
           AND attempts >= max_attempts
         RETURNING id, submission_id`
    ).catch(() => ({ rows: [] }));

    for (const dl of deadLettered.rows) {
        await dbQuery(
            `UPDATE coding_submissions
             SET status = 'internal_judge_error',
                 verdict = 'internal_judge_error',
                 progress_pct = 100,
                 points_earned = 0,
                 compile_output = 'Judge worker failed to complete before lease expiration.',
                 updated_at = NOW()
             WHERE id = $1 AND status IN ('queued', 'processing', 'compiling', 'running')`,
            [dl.submission_id]
        ).catch(() => {});
    }

    return {
        requeuedCount: requeued.rows.length,
        deadLetterCount: deadLettered.rows.length
    };
}

export async function cancelDurableSubmissionJob(submissionId, userId, dbQuery = defaultQuery) {
    const subRes = await dbQuery(
        `SELECT id, status FROM coding_submissions WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [submissionId, userId]
    );
    const sub = subRes.rows[0];
    if (!sub) throw new AppError('Coding submission not found.', 404, 'NOT_FOUND');
    if (!['queued', 'processing', 'compiling', 'running'].includes(sub.status)) {
        throw new AppError('Only queued or in-progress submissions can be cancelled.', 400, 'VALIDATION_ERROR');
    }

    await dbQuery(
        `UPDATE coding_judge_jobs
         SET status = 'cancelled', last_error = 'Cancelled by student', lease_expires_at = NULL, updated_at = NOW()
         WHERE submission_id = $1 AND status IN ('queued', 'processing')`,
        [submissionId]
    ).catch(() => {});

    const updated = await dbQuery(
        `UPDATE coding_submissions
         SET status = 'cancelled', verdict = 'cancelled', progress_pct = 100, points_earned = 0, updated_at = NOW()
         WHERE id = $1 AND status IN ('queued', 'processing', 'compiling', 'running')
         RETURNING id, status, verdict, progress_pct`,
        [submissionId]
    );
    return updated.rows[0] || { id: submissionId, status: 'cancelled', verdict: 'cancelled' };
}

export async function getDurableQueueMetrics(dbQuery = defaultQuery) {
    const rowsRes = await dbQuery(
        `SELECT status, COUNT(*)::int AS count
         FROM coding_judge_jobs
         GROUP BY status`
    ).catch(() => ({ rows: [] }));
    const counts = { queued: 0, processing: 0, completed: 0, failed: 0, dead_letter: 0, cancelled: 0 };
    for (const r of rowsRes.rows) {
        if (r.status in counts) counts[r.status] = Number(r.count || 0);
    }
    const workersRes = await dbQuery(
        `SELECT DISTINCT worker_id, MAX(heartbeat_at) AS last_heartbeat
         FROM coding_judge_jobs
         WHERE worker_id IS NOT NULL AND heartbeat_at > NOW() - INTERVAL '5 minutes'
         GROUP BY worker_id`
    ).catch(() => ({ rows: [] }));

    return {
        inMemoryQueue: defaultExecutionQueue.getStatus(),
        durableJobs: counts,
        activeWorkers: workersRes.rows
    };
}

let activeDispatcher = null;

export function startJudgeDispatcher({
    executeJobFn,
    dbQuery = defaultQuery,
    workerId = `api-worker-${os.hostname()}-${process.pid}-${randomUUID().slice(0, 6)}`,
    pollMs = 450,
    recoveryMs = 15000
} = {}) {
    if (activeDispatcher) return activeDispatcher;
    let stopped = false;
    let busy = false;

    const tick = async () => {
        if (stopped || busy || typeof executeJobFn !== 'function') return;
        busy = true;
        try {
            const job = await claimNextDurableJob(workerId, { leaseSeconds: 45 }, dbQuery);
            if (!job) return;
            const hb = setInterval(() => {
                heartbeatDurableJob(job.id, workerId, { leaseSeconds: 45 }, dbQuery).catch(() => {});
            }, 10000);
            hb.unref?.();
            try {
                await executeJobFn(job, workerId);
                await completeDurableJob(job.id, { failed: false }, dbQuery);
            } catch (err) {
                await completeDurableJob(job.id, { failed: true, error: err?.message }, dbQuery);
            } finally {
                clearInterval(hb);
            }
        } catch { /* tolerate transient pool ticks */ } finally {
            busy = false;
        }
    };

    recoverStaleDurableJobs(dbQuery).catch(() => {});
    const pollTimer = setInterval(tick, pollMs);
    const recoverTimer = setInterval(() => {
        if (!stopped) recoverStaleDurableJobs(dbQuery).catch(() => {});
    }, recoveryMs);
    pollTimer.unref?.();
    recoverTimer.unref?.();

    activeDispatcher = {
        workerId,
        tick,
        stop: () => {
            stopped = true;
            clearInterval(pollTimer);
            clearInterval(recoverTimer);
            activeDispatcher = null;
        }
    };
    return activeDispatcher;
}

export function stopJudgeDispatcher() {
    if (activeDispatcher) activeDispatcher.stop();
}

export function isJudgeDispatcherRunning() {
    return Boolean(activeDispatcher);
}
