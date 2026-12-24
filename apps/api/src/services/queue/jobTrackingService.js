import { query as defaultQuery, getClient } from '../db.js';
import {
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError
} from '../../middleware/errorHandler.js';
import { logCriticalAudit, sanitizeAuditDetails } from '../audit.js';
import { getManagedQueueHealth, getQueueBackend } from '../jobQueue.js';
import { QUEUE_NAMES } from './queues.js';
import { publishJobEvent } from './jobEventsService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RETRY_BACKOFF_SCHEDULE_MS = Object.freeze([
    60_000,         // 1 minute
    5 * 60_000,     // 5 minutes
    15 * 60_000,    // 15 minutes
    60 * 60_000     // 1 hour (cap)
]);

export const STALE_WORKER_THRESHOLD_MS = Math.max(
    30_000,
    Number.parseInt(process.env.WORKER_STALE_THRESHOLD_MS, 10) || 60_000
);

export const FAILURE_CATEGORIES = Object.freeze([
    'transient',
    'permanent',
    'validation',
    'authorization',
    'dependency_unavailable',
    'timeout',
    'unknown'
]);

export const NON_AUTO_RETRY_CATEGORIES = new Set([
    'permanent',
    'validation',
    'authorization'
]);

export const JOB_STAGE_TEMPLATES = Object.freeze({
    resume_processing: [
        'Resume PDF uploaded',
        'File validation',
        'PDF text extraction',
        'Resume parsing',
        'Skill extraction',
        'Skill graph generation',
        'ATS analysis',
        'Processing completed'
    ],
    ai_skill_analysis: [
        'Job accepted',
        'Skill requirements extracted',
        'Student evidence retrieved',
        'Skill comparison',
        'Confidence calculation',
        'Recommendation generation',
        'Analysis completed'
    ],
    report_generation: [
        'Request validation',
        'Data collection',
        'Report generation',
        'Formatting export',
        'File storage',
        'Download ready'
    ],
    webhook_delivery: [
        'Event created',
        'Endpoint validation',
        'Payload signing',
        'Delivery attempt',
        'Delivery completed'
    ],
    mock_interview_evaluation: [
        'Session finalization',
        'Answer collection',
        'Rubric evaluation',
        'Weakness identification',
        'Roadmap remediation',
        'Evaluation completed'
    ],
    coding_submission: [
        'Queued for judge',
        'Sandbox preparation',
        'Compilation & execution',
        'Test suite grading',
        'Evaluation completed'
    ]
});

const ELIGIBLE_MANUAL_RETRY_STATUSES = new Set(['failed', 'dead_letter', 'retrying', 'cancelled']);
const ELIGIBLE_CANCEL_STATUSES = new Set(['queued', 'retrying']);
const ELIGIBLE_ABANDON_STATUSES = new Set(['failed', 'dead_letter', 'retrying']);

function isUuid(val) {
    return typeof val === 'string' && UUID_RE.test(val.trim());
}

/**
 * Removes secrets, connection URLs, stack traces, and local filesystem paths from error strings.
 */
export function sanitizeErrorSummary(raw) {
    if (!raw) return null;
    return String(raw)
        .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, 'postgresql://[REDACTED]')
        .replace(/redis(?:s)?:\/\/[^\s"'<>]+/gi, 'redis://[REDACTED]')
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
        .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]')
        .replace(/sbwh_[A-Za-z0-9_-]+/g, '[REDACTED_SECRET]')
        .replace(/sbcal_[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]')
        .replace(/(?:password|passcode|secret|token|api[-_]?key)\s*[:=]\s*[^\s,;]+/gi, '[REDACTED_CREDENTIAL]')
        .replace(/[A-Za-z]:\\[^\s:]+/g, '[PATH]')
        .replace(/\/(?:app|usr|var|home|opt)\/[^\s:]+/g, '[PATH]')
        .split('\n')[0]
        .trim()
        .slice(0, 400) || null;
}

/**
 * Deterministic failure classifier used to decide retry eligibility & backoff policy.
 */
export function classifyJobFailure(error) {
    if (!error) return 'unknown';

    const explicit = String(error.failureCategory || '').trim().toLowerCase();
    if (FAILURE_CATEGORIES.includes(explicit)) return explicit;

    const status = Number(error.statusCode ?? error.status ?? 0);
    const code = String(error.code || '').toUpperCase();
    const name = String(error.name || '').toLowerCase();
    const message = String(error.message || error || '').toLowerCase();

    if (code === 'VALIDATION_ERROR' || status === 400 || status === 422 || name === 'validationerror' || /invalid payload|validation failed|schema mismatch|missing required/.test(message)) {
        return 'validation';
    }
    if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED' || status === 401 || status === 403 || /unauthorized|forbidden|permission denied|access denied|revoked token/.test(message)) {
        return 'authorization';
    }
    if (code === 'ETIMEDOUT' || code === 'ABORT_ERR' || name === 'timeouterror' || /timed?\s*out|deadline exceeded|timeout/.test(message)) {
        return 'timeout';
    }
    if (
        ['ECONNREFUSED', 'ECONNRESET', 'EAI_AGAIN', 'ENOTFOUND', '57P01', '53300', '08006', '08001'].includes(code) ||
        status === 429 || status === 502 || status === 503 || status === 504 ||
        /rate limit|service unavailable|redis|connection refused|temporarily unavailable|upstream unavailable|provider unavailable|ssrf|network error/.test(message)
    ) {
        if (/ssrf|blocked destination|private ip|loopback/.test(message)) {
            return 'permanent';
        }
        return 'dependency_unavailable';
    }
    if (error.unrecoverable === true || status === 404 || status === 409 || /no processor registered|no job handler|unrecoverable|permanently failed|unsupported/.test(message)) {
        return 'permanent';
    }
    if (/transient|retry|deadlock|40001|40p01|serialization failure|econn|socket hang up/.test(message)) {
        return 'transient';
    }
    return 'unknown';
}

export function shouldAutoRetryCategory(category) {
    return !NON_AUTO_RETRY_CATEGORIES.has(String(category || '').toLowerCase());
}

/**
 * Bounded exponential backoff schedule: 1m → 5m → 15m → 1h.
 */
export function computeNextRetryAt(attemptNumber, nowMs = Date.now()) {
    const idx = Math.max(0, Math.min(RETRY_BACKOFF_SCHEDULE_MS.length - 1, (Number(attemptNumber) || 1) - 1));
    return new Date(nowMs + RETRY_BACKOFF_SCHEDULE_MS[idx]).toISOString();
}

function sanitizeSteps(steps) {
    if (!Array.isArray(steps)) return [];
    return steps.slice(-50).map((s) => ({
        name: String(s?.name || s?.stage || 'step').slice(0, 120),
        status: String(s?.status || 'info').slice(0, 40),
        message: s?.message ? sanitizeErrorSummary(s.message) : null,
        progressPct: Number.isFinite(Number(s?.progressPct)) ? Math.max(0, Math.min(100, Number(s.progressPct))) : null,
        metadata: s?.metadata ? sanitizeAuditDetails(s.metadata) : null,
        at: s?.at || null
    }));
}

function normalizeCodingJudgeStatus(rawStatus) {
    const s = String(rawStatus || 'queued').toLowerCase();
    if (s === 'processing') return 'running';
    return s;
}

/**
 * Strips raw payload, stack traces, credentials, and internal secrets from any job row.
 */
export function sanitizeJobRecord(row, { sourceQueue = 'bullmq', includeAdminFields = false } = {}) {
    if (!row) return null;
    const isCoding = sourceQueue === 'coding_judge_pg';
    const status = isCoding ? normalizeCodingJudgeStatus(row.status) : String(row.status || 'queued');
    const startedMs = row.started_at ? Date.parse(row.started_at) : null;
    const finishedMs = row.finished_at ? Date.parse(row.finished_at) : (isCoding && ['completed', 'failed', 'dead_letter', 'cancelled'].includes(status) && row.updated_at ? Date.parse(row.updated_at) : null);
    const durationMs = startedMs && finishedMs && finishedMs >= startedMs
        ? finishedMs - startedMs
        : (isCoding && row.created_at && finishedMs && finishedMs >= Date.parse(row.created_at) ? finishedMs - Date.parse(row.created_at) : null);

    const progressPct = isCoding
        ? (status === 'completed' || status === 'failed' || status === 'dead_letter' || status === 'cancelled'
            ? 100
            : Math.max(0, Math.min(100, Number(row.submission_progress_pct ?? (status === 'running' ? 50 : 0)))))
        : Math.max(0, Math.min(100, Number(row.progress_pct ?? (status === 'completed' ? 100 : 0))));

    const dto = {
        id: String(row.id),
        internalDbId: String(row.id),
        externalJobId: isCoding ? String(row.submission_id || row.id) : (row.external_job_id || null),
        sourceQueue: isCoding ? 'coding_judge_pg' : 'bullmq',
        queueName: isCoding ? 'coding-judge-postgres' : (row.queue_name || 'default'),
        jobType: isCoding ? 'coding_submission' : String(row.job_type || 'unknown'),
        status,
        rawStatus: String(row.status || status),
        progressPct,
        currentStage: isCoding
            ? (row.problem_title ? `Evaluating: ${String(row.problem_title).slice(0, 80)}` : (status === 'running' ? 'Running in sandbox' : status))
            : (row.current_stage || null),
        steps: isCoding ? [] : sanitizeSteps(row.steps),
        attempts: Number(row.attempts ?? 0),
        maxAttempts: Number(row.max_attempts ?? 0),
        nextRetryAt: isCoding ? null : (row.next_retry_at || null),
        workerId: row.worker_id || null,
        errorMessage: sanitizeErrorSummary(isCoding ? row.last_error : row.error_message),
        failureCategory: isCoding ? (row.last_error ? classifyJobFailure({ message: row.last_error }) : null) : (row.failure_category || null),
        entityType: isCoding ? 'coding_submission' : (row.entity_type || null),
        entityId: isCoding ? String(row.submission_id || '') : (row.entity_id || null),
        language: isCoding ? (row.language || null) : null,
        verdict: isCoding ? (row.submission_verdict || null) : null,
        problemTitle: isCoding ? (row.problem_title || null) : null,
        userId: row.user_id || null,
        retryOf: isCoding ? null : (row.retry_of || null),
        retryReason: isCoding ? null : (row.retry_reason || null),
        resultRef: isCoding
            ? { submissionId: row.submission_id || null, problemId: row.problem_id || null, verdict: row.submission_verdict || null }
            : (row.result_ref ? sanitizeAuditDetails(row.result_ref) : null),
        createdAt: row.created_at || null,
        startedAt: row.started_at || (isCoding ? row.heartbeat_at : null),
        finishedAt: row.finished_at || (isCoding && ['completed', 'failed', 'dead_letter', 'cancelled'].includes(status) ? row.updated_at : null),
        updatedAt: row.updated_at || null,
        durationMs,
        canRetry: !isCoding && ELIGIBLE_MANUAL_RETRY_STATUSES.has(status),
        canCancel: !isCoding && ELIGIBLE_CANCEL_STATUSES.has(status),
        isDeadLetter: status === 'dead_letter'
    };

    if (includeAdminFields) {
        dto.collegeUserId = row.college_user_id || null;
        dto.retriedBy = isCoding ? null : (row.retried_by || null);
        dto.abandonedAt = isCoding ? null : (row.abandoned_at || null);
        dto.abandonedBy = isCoding ? null : (row.abandoned_by || null);
        dto.adminNotes = isCoding ? null : (row.admin_notes || null);
    }

    return dto;
}

/**
 * Persists a monotonic stage progress update with duplicate suppression and SSE broadcast.
 */
export async function recordJobStage({
    jobId,
    stageName,
    progressPct = null,
    status = 'info',
    message = null,
    metadata = null,
    dbQuery = defaultQuery,
    emitEvent = true
}) {
    if (!isUuid(jobId)) throw new ValidationError('Invalid job ID.');
    const cleanStage = String(stageName || '').trim().slice(0, 120);
    if (!cleanStage) throw new ValidationError('stageName is required.');

    const existingRes = await dbQuery(
        `SELECT id, user_id, college_user_id, queue_name, job_type, status, progress_pct,
                current_stage, steps, attempts, max_attempts, external_job_id, next_retry_at, updated_at
         FROM background_jobs
         WHERE id = $1
         LIMIT 1`,
        [jobId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Background job', jobId);

    const boundedNext = progressPct === null || progressPct === undefined
        ? Number(existing.progress_pct || 0)
        : Math.max(Number(existing.progress_pct || 0), Math.min(100, Math.max(0, Math.round(Number(progressPct) || 0))));

    const cleanMessage = message ? sanitizeErrorSummary(message) : null;
    const cleanStatus = String(status || 'info').slice(0, 40);
    const steps = Array.isArray(existing.steps) ? existing.steps : [];
    const lastStep = steps.length > 0 ? steps[steps.length - 1] : null;

    const isDuplicate = lastStep
        && String(lastStep.name) === cleanStage
        && String(lastStep.status) === cleanStatus
        && String(lastStep.message || '') === String(cleanMessage || '')
        && Number(existing.progress_pct || 0) === boundedNext;

    if (isDuplicate) {
        return { duplicate: true, job: sanitizeJobRecord(existing, { sourceQueue: 'bullmq' }) };
    }

    const newStep = {
        name: cleanStage,
        status: cleanStatus,
        message: cleanMessage,
        progressPct: boundedNext,
        metadata: metadata ? sanitizeAuditDetails(metadata) : null,
        at: new Date().toISOString()
    };

    const updatedRes = await dbQuery(
        `UPDATE background_jobs
         SET progress_pct = GREATEST(progress_pct, $2::numeric),
             current_stage = $3::text,
             steps = COALESCE(steps, '[]'::jsonb) || jsonb_build_array($4::jsonb),
             heartbeat_at = NOW(),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [jobId, boundedNext, cleanStage, JSON.stringify(newStep)]
    );
    const updatedRow = updatedRes.rows[0];
    const safeJob = sanitizeJobRecord(updatedRow, { sourceQueue: 'bullmq' });
    if (emitEvent) {
        publishJobEvent({ type: 'job.progress', job: { ...safeJob, collegeUserId: updatedRow.college_user_id } });
    }
    return { duplicate: false, job: safeJob };
}

export async function resolveActorContext(actor = {}, dbQuery = defaultQuery) {
    const userId = actor.userId || actor.id || null;
    const role = String(actor.role || '').toLowerCase();
    let collegeUserId = actor.collegeUserId || null;

    if (role === 'faculty' && userId && !collegeUserId && isUuid(userId)) {
        const res = await dbQuery(
            'SELECT college_user_id FROM faculty_profiles WHERE user_id = $1 LIMIT 1',
            [userId]
        ).catch(() => ({ rows: [] }));
        collegeUserId = res.rows[0]?.college_user_id || null;
    }

    return {
        userId: isUuid(userId) ? userId : null,
        role,
        email: actor.email || null,
        collegeUserId: isUuid(collegeUserId) ? collegeUserId : null
    };
}

async function canActorViewJob(actorCtx, jobRow, dbQuery = defaultQuery) {
    if (!actorCtx?.userId) return false;
    if (actorCtx.role === 'admin') return true;
    if (jobRow.user_id && String(jobRow.user_id) === actorCtx.userId) return true;

    const scopeCollegeId = actorCtx.role === 'college'
        ? actorCtx.userId
        : (actorCtx.role === 'faculty' ? actorCtx.collegeUserId : null);

    if (!scopeCollegeId) return false;
    if (jobRow.college_user_id && String(jobRow.college_user_id) === scopeCollegeId) return true;
    if (jobRow.user_id && isUuid(jobRow.user_id)) {
        const enrolled = await dbQuery(
            `SELECT 1 FROM college_enrollments
             WHERE student_id = $1::uuid AND college_id = $2::uuid AND status = 'approved'
             LIMIT 1`,
            [jobRow.user_id, scopeCollegeId]
        ).catch(() => ({ rows: [] }));
        return enrolled.rows.length > 0;
    }
    return false;
}

function buildScopeWhere(actorCtx, alias, params, includeCollegeColumn = true) {
    if (actorCtx.role === 'admin') return '1=1';
    if (actorCtx.role === 'college') {
        params.push(actorCtx.userId);
        const p = `$${params.length}::uuid`;
        const directCol = includeCollegeColumn ? `${alias}.college_user_id = ${p} OR ` : '';
        return `(${alias}.user_id = ${p} OR ${directCol}EXISTS (
            SELECT 1 FROM college_enrollments ce
            WHERE ce.student_id = ${alias}.user_id AND ce.college_id = ${p} AND ce.status = 'approved'
        ))`;
    }
    if (actorCtx.role === 'faculty') {
        params.push(actorCtx.userId);
        const pUser = `$${params.length}::uuid`;
        if (!actorCtx.collegeUserId) {
            return `${alias}.user_id = ${pUser}`;
        }
        params.push(actorCtx.collegeUserId);
        const pCol = `$${params.length}::uuid`;
        const directCol = includeCollegeColumn ? `${alias}.college_user_id = ${pCol} OR ` : '';
        return `(${alias}.user_id = ${pUser} OR ${directCol}EXISTS (
            SELECT 1 FROM college_enrollments ce
            WHERE ce.student_id = ${alias}.user_id AND ce.college_id = ${pCol} AND ce.status = 'approved'
        ))`;
    }
    // student / industry / any other role: strictly own jobs only
    params.push(actorCtx.userId);
    return `${alias}.user_id = $${params.length}::uuid`;
}

/**
 * Lists jobs across BOTH preserved queues (`background_jobs` + `coding_judge_jobs`)
 * with strict backend RBAC filtering and sanitized payloads.
 */
export async function listUnifiedJobs({ actor, filters = {}, dbQuery = defaultQuery }) {
    const actorCtx = await resolveActorContext(actor, dbQuery);
    if (!actorCtx.userId) throw new AuthorizationError('Authentication required.');

    const sourceQueue = String(filters.sourceQueue || 'all').toLowerCase();
    const statusFilter = filters.status ? String(filters.status).toLowerCase() : null;
    const jobTypeFilter = filters.jobType ? String(filters.jobType).trim() : null;
    const queueFilter = filters.queueName ? String(filters.queueName).trim() : null;
    const search = filters.search ? String(filters.search).trim().toLowerCase() : '';
    const fromDate = filters.fromDate && !Number.isNaN(new Date(filters.fromDate).getTime()) ? new Date(filters.fromDate).toISOString() : null;
    const toDate = filters.toDate && !Number.isNaN(new Date(filters.toDate).getTime()) ? new Date(filters.toDate).toISOString() : null;
    const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, Number.parseInt(filters.limit, 10) || 25));
    const isAdmin = actorCtx.role === 'admin';

    const combined = [];

    // 1. BullMQ PostgreSQL Projection (`background_jobs`)
    if (sourceQueue === 'all' || sourceQueue === 'bullmq') {
        const params = [];
        const where = [buildScopeWhere(actorCtx, 'bj', params, true)];
        if (statusFilter) {
            params.push(statusFilter);
            where.push(`bj.status = $${params.length}::text`);
        }
        if (jobTypeFilter) {
            params.push(jobTypeFilter);
            where.push(`LOWER(bj.job_type) = LOWER($${params.length}::text)`);
        }
        if (queueFilter) {
            params.push(queueFilter);
            where.push(`bj.queue_name = $${params.length}::text`);
        }
        if (fromDate) {
            params.push(fromDate);
            where.push(`bj.created_at >= $${params.length}::timestamptz`);
        }
        if (toDate) {
            params.push(toDate);
            where.push(`bj.created_at <= $${params.length}::timestamptz`);
        }
        if (search) {
            params.push(`%${search}%`);
            const p = `$${params.length}::text`;
            where.push(`(LOWER(bj.job_type) LIKE ${p} OR LOWER(COALESCE(bj.queue_name, '')) LIKE ${p} OR LOWER(COALESCE(bj.current_stage, '')) LIKE ${p} OR LOWER(COALESCE(bj.entity_type, '')) LIKE ${p})`);
        }
        const bjRes = await dbQuery(
            `SELECT bj.id, bj.job_type, bj.queue_name, bj.external_job_id, bj.status,
                    bj.attempts, bj.max_attempts, bj.error_message, bj.failure_category,
                    bj.progress_pct, bj.current_stage, bj.steps, bj.worker_id,
                    bj.user_id, bj.college_user_id, bj.entity_type, bj.entity_id,
                    bj.next_retry_at, bj.retry_of, bj.retry_reason, bj.retried_by,
                    bj.abandoned_at, bj.abandoned_by, bj.admin_notes, bj.result_ref,
                    bj.created_at, bj.started_at, bj.finished_at, bj.updated_at
             FROM background_jobs bj
             WHERE ${where.join(' AND ')}
             ORDER BY bj.created_at DESC
             LIMIT 250`,
            params
        );
        for (const r of bjRes.rows) {
            combined.push(sanitizeJobRecord(r, { sourceQueue: 'bullmq', includeAdminFields: isAdmin }));
        }
    }

    // 2. Coding Arena PostgreSQL Durable Queue (`coding_judge_jobs`)
    if (
        (sourceQueue === 'all' || sourceQueue === 'coding_judge_pg') &&
        (!jobTypeFilter || jobTypeFilter.toLowerCase() === 'coding_submission') &&
        (!queueFilter || queueFilter === 'coding-judge-postgres')
    ) {
        const params = [];
        const where = [buildScopeWhere(actorCtx, 'cjj', params, false)];
        if (statusFilter) {
            const mapped = statusFilter === 'running' ? 'processing' : statusFilter;
            params.push(mapped);
            where.push(`cjj.status = $${params.length}::text`);
        }
        if (fromDate) {
            params.push(fromDate);
            where.push(`cjj.created_at >= $${params.length}::timestamptz`);
        }
        if (toDate) {
            params.push(toDate);
            where.push(`cjj.created_at <= $${params.length}::timestamptz`);
        }
        if (search) {
            params.push(`%${search}%`);
            const p = `$${params.length}::text`;
            where.push(`(LOWER(COALESCE(cp.title, '')) LIKE ${p} OR LOWER(COALESCE(cjj.language, '')) LIKE ${p} OR 'coding_submission' LIKE ${p})`);
        }
        const cjRes = await dbQuery(
            `SELECT cjj.id, cjj.submission_id, cjj.user_id, cjj.problem_id, cjj.problem_version,
                    cjj.language, cjj.status, cjj.priority, cjj.attempts, cjj.max_attempts,
                    cjj.worker_id, cjj.lease_expires_at, cjj.heartbeat_at, cjj.last_error,
                    cjj.created_at, cjj.updated_at,
                    cs.progress_pct AS submission_progress_pct,
                    cs.verdict AS submission_verdict,
                    cp.title AS problem_title
             FROM coding_judge_jobs cjj
             LEFT JOIN coding_submissions cs ON cs.id = cjj.submission_id
             LEFT JOIN coding_problems cp ON cp.id = cjj.problem_id
             WHERE ${where.join(' AND ')}
             ORDER BY cjj.created_at DESC
             LIMIT 250`,
            params
        ).catch(() => ({ rows: [] }));
        for (const r of cjRes.rows) {
            combined.push(sanitizeJobRecord(r, { sourceQueue: 'coding_judge_pg', includeAdminFields: isAdmin }));
        }
    }

    combined.sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    const summary = {
        total: combined.length,
        queued: 0,
        running: 0,
        retrying: 0,
        completed: 0,
        failed: 0,
        deadLetter: 0,
        cancelled: 0,
        abandoned: 0
    };
    for (const item of combined) {
        if (item.status === 'queued') summary.queued += 1;
        else if (item.status === 'running') summary.running += 1;
        else if (item.status === 'retrying') summary.retrying += 1;
        else if (item.status === 'completed') summary.completed += 1;
        else if (item.status === 'failed') summary.failed += 1;
        else if (item.status === 'dead_letter') summary.deadLetter += 1;
        else if (item.status === 'cancelled') summary.cancelled += 1;
        else if (item.status === 'abandoned') summary.abandoned += 1;
    }

    const total = combined.length;
    const offset = (page - 1) * limit;
    const items = combined.slice(offset, offset + limit);

    return {
        items,
        summary,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit))
        }
    };
}

async function fetchRawUnifiedJob(jobId, dbQuery = defaultQuery) {
    if (!isUuid(jobId)) throw new ValidationError('Invalid job ID.');

    const bjRes = await dbQuery('SELECT * FROM background_jobs WHERE id = $1::uuid LIMIT 1', [jobId]);
    if (bjRes.rows.length) {
        return { sourceQueue: 'bullmq', row: bjRes.rows[0] };
    }

    const cjRes = await dbQuery(
        `SELECT cjj.*, cs.progress_pct AS submission_progress_pct, cs.verdict AS submission_verdict, cp.title AS problem_title
         FROM coding_judge_jobs cjj
         LEFT JOIN coding_submissions cs ON cs.id = cjj.submission_id
         LEFT JOIN coding_problems cp ON cp.id = cjj.problem_id
         WHERE cjj.id = $1::uuid
         LIMIT 1`,
        [jobId]
    ).catch(() => ({ rows: [] }));
    if (cjRes.rows.length) {
        return { sourceQueue: 'coding_judge_pg', row: cjRes.rows[0] };
    }

    throw new NotFoundError('Job', jobId);
}

export async function getUnifiedJobDetail({ jobId, actor, dbQuery = defaultQuery }) {
    const actorCtx = await resolveActorContext(actor, dbQuery);
    const { sourceQueue, row } = await fetchRawUnifiedJob(jobId, dbQuery);
    if (!(await canActorViewJob(actorCtx, row, dbQuery))) {
        throw new AuthorizationError('You do not have permission to view this job.');
    }
    return {
        job: sanitizeJobRecord(row, { sourceQueue, includeAdminFields: actorCtx.role === 'admin' })
    };
}

export async function getUnifiedJobHistory({ jobId, actor, dbQuery = defaultQuery }) {
    const actorCtx = await resolveActorContext(actor, dbQuery);
    const { sourceQueue, row } = await fetchRawUnifiedJob(jobId, dbQuery);
    if (!(await canActorViewJob(actorCtx, row, dbQuery))) {
        throw new AuthorizationError('You do not have permission to view this job history.');
    }

    const isAdmin = actorCtx.role === 'admin';
    const current = sanitizeJobRecord(row, { sourceQueue, includeAdminFields: isAdmin });

    if (sourceQueue === 'coding_judge_pg') {
        return {
            job: current,
            steps: [
                { name: 'Queued for judge', status: 'completed', at: row.created_at, message: `Language: ${row.language}` },
                {
                    name: 'Execution status',
                    status: current.status,
                    at: row.heartbeat_at || row.updated_at,
                    message: current.verdict ? `Verdict: ${current.verdict}` : current.errorMessage
                }
            ],
            attemptsChain: [current]
        };
    }

    // Walk full retry lineage (ancestors + descendants via retry_of)
    const chainRes = await dbQuery(
        `WITH RECURSIVE lineage AS (
             SELECT id, retry_of FROM background_jobs WHERE id = $1::uuid
             UNION
             SELECT bj.id, bj.retry_of FROM background_jobs bj JOIN lineage l ON bj.id = l.retry_of OR bj.retry_of = l.id
         )
         SELECT bj.*
         FROM background_jobs bj
         JOIN lineage l ON l.id = bj.id
         ORDER BY bj.created_at ASC
         LIMIT 25`,
        [row.id]
    ).catch(() => ({ rows: [row] }));

    return {
        job: current,
        steps: current.steps,
        attemptsChain: chainRes.rows.map((r) => sanitizeJobRecord(r, { sourceQueue: 'bullmq', includeAdminFields: isAdmin }))
    };
}

/**
 * Safe manual retry preserving original attempt row, enforcing ownership,
 * state eligibility, retry idempotency, and bounded backoff.
 */
export async function retryUnifiedJob({
    jobId,
    actor,
    reason = null,
    idempotencyKey = null,
    reqMeta = {},
    dbQuery = defaultQuery,
    enqueueFn = null
}) {
    const actorCtx = await resolveActorContext(actor, dbQuery);
    const { sourceQueue, row } = await fetchRawUnifiedJob(jobId, dbQuery);

    if (sourceQueue !== 'bullmq') {
        throw new ValidationError('Coding Arena jobs are managed by the Coding Judge queue; submit or re-run via Coding Arena.');
    }

    const isAdmin = actorCtx.role === 'admin';
    const isOwner = row.user_id && String(row.user_id) === actorCtx.userId;
    if (!isAdmin && !isOwner) {
        throw new AuthorizationError('Only the job owner or an administrator may retry this job.');
    }

    if (!ELIGIBLE_MANUAL_RETRY_STATUSES.has(String(row.status))) {
        throw new ConflictError(`Job in status "${row.status}" cannot be retried.`);
    }

    const cleanIdempotencyKey = idempotencyKey
        ? `retry:${row.id}:${String(idempotencyKey).trim().replace(/[^\w.:-]/g, '').slice(0, 80)}`
        : null;

    if (cleanIdempotencyKey) {
        const dupRes = await dbQuery(
            'SELECT * FROM background_jobs WHERE idempotency_key = $1::text LIMIT 1',
            [cleanIdempotencyKey]
        );
        if (dupRes.rows.length) {
            return {
                duplicate: true,
                job: sanitizeJobRecord(dupRes.rows[0], { sourceQueue: 'bullmq', includeAdminFields: isAdmin })
            };
        }
    }

    // Prevent concurrent duplicate retries on the same original job
    const pendingRes = await dbQuery(
        `SELECT id, status FROM background_jobs
         WHERE retry_of = $1::uuid AND status IN ('queued', 'running', 'retrying')
         LIMIT 1`,
        [row.id]
    );
    if (pendingRes.rows.length) {
        throw new ConflictError('A retry attempt for this job is already queued or running.');
    }

    const cleanReason = reason ? String(reason).trim().slice(0, 300) : 'Manual retry requested';
    const nextRetryAt = computeNextRetryAt(Number(row.attempts || 0) + 1);
    const delayMs = enqueueFn || getQueueBackend() === 'bullmq' ? 0 : 0;

    let newJobRow;
    if (enqueueFn) {
        newJobRow = await enqueueFn({
            queueName: row.queue_name || QUEUE_NAMES.AI_PROCESSING,
            jobType: row.job_type,
            payload: row.payload || {},
            userId: row.user_id,
            collegeUserId: row.college_user_id,
            entityType: row.entity_type,
            entityId: row.entity_id,
            maxAttempts: Math.max(1, Math.min(10, Number(row.max_attempts || 3))),
            retryOf: row.id,
            retryReason: cleanReason,
            retriedBy: actorCtx.userId,
            idempotencyKey: cleanIdempotencyKey,
            delayMs
        });
    } else if (getQueueBackend() === 'bullmq') {
        const { getBullMqManager } = await import('./bullmqAdapter.js');
        newJobRow = await getBullMqManager().enqueue({
            queueName: row.queue_name || QUEUE_NAMES.AI_PROCESSING,
            jobType: row.job_type,
            payload: row.payload || {},
            userId: row.user_id,
            entityType: row.entity_type,
            entityId: row.entity_id,
            maxAttempts: Math.max(1, Math.min(10, Number(row.max_attempts || 3))),
            retryOf: row.id,
            idempotencyKey: cleanIdempotencyKey || `retry_${row.id}_${Date.now()}`
        });
        await dbQuery(
            `UPDATE background_jobs
             SET retry_reason = $2::text,
                 retried_by = $3::uuid,
                 college_user_id = COALESCE(college_user_id, $4::uuid),
                 idempotency_key = COALESCE(idempotency_key, $5::text),
                 current_stage = 'Manual retry queued',
                 next_retry_at = $6::timestamptz,
                 updated_at = NOW()
             WHERE id = $1::uuid`,
            [newJobRow.id, cleanReason, actorCtx.userId, row.college_user_id || null, cleanIdempotencyKey, nextRetryAt]
        );
        const refreshed = await dbQuery('SELECT * FROM background_jobs WHERE id = $1::uuid LIMIT 1', [newJobRow.id]);
        newJobRow = refreshed.rows[0] || newJobRow;
    } else {
        const ins = await dbQuery(
            `INSERT INTO background_jobs
                (job_type, queue_name, payload, status, attempts, max_attempts, run_after,
                 user_id, college_user_id, entity_type, entity_id, progress_pct, steps,
                 current_stage, next_retry_at, retry_of, retry_reason, retried_by, idempotency_key)
             VALUES ($1, $2, $3::jsonb, 'queued', 0, $4, NOW(),
                     $5::uuid, $6::uuid, $7, $8, 0, $9::jsonb,
                     'Manual retry queued', $10::timestamptz, $11::uuid, $12::text, $13::uuid, $14::text)
             RETURNING *`,
            [
                row.job_type,
                row.queue_name || QUEUE_NAMES.AI_PROCESSING,
                JSON.stringify(row.payload || {}),
                Math.max(1, Math.min(10, Number(row.max_attempts || 3))),
                row.user_id || null,
                row.college_user_id || null,
                row.entity_type || null,
                row.entity_id || null,
                JSON.stringify([{ name: 'Manual retry queued', status: 'queued', message: cleanReason, progressPct: 0, at: new Date().toISOString() }]),
                nextRetryAt,
                row.id,
                cleanReason,
                actorCtx.userId,
                cleanIdempotencyKey
            ]
        );
        newJobRow = ins.rows[0];
    }

    await logCriticalAudit({
        userId: actorCtx.userId,
        userEmail: actorCtx.email,
        userRole: actorCtx.role,
        action: 'JOB_MANUAL_RETRY',
        entityType: 'background_job',
        entityId: row.id,
        sourceModule: 'async_jobs',
        severity: 'info',
        requestId: reqMeta.requestId || null,
        ipAddress: reqMeta.ipAddress || null,
        userAgent: reqMeta.userAgent || null,
        details: {
            originalJobId: row.id,
            newJobId: newJobRow.id,
            jobType: row.job_type,
            queueName: row.queue_name,
            previousStatus: row.status,
            reason: cleanReason
        },
        dbQuery
    }).catch(() => {});

    const safeNew = sanitizeJobRecord(newJobRow, { sourceQueue: 'bullmq', includeAdminFields: isAdmin });
    publishJobEvent({ type: 'job.retried', job: { ...safeNew, collegeUserId: newJobRow.college_user_id } });
    return { duplicate: false, originalJobId: row.id, job: safeNew };
}

export async function cancelUnifiedJob({ jobId, actor, reqMeta = {}, dbQuery = defaultQuery }) {
    const actorCtx = await resolveActorContext(actor, dbQuery);
    const { sourceQueue, row } = await fetchRawUnifiedJob(jobId, dbQuery);

    if (sourceQueue !== 'bullmq') {
        throw new ValidationError('Cancel Coding Arena submissions through the Coding Arena cancellation endpoint.');
    }

    const isAdmin = actorCtx.role === 'admin';
    const isOwner = row.user_id && String(row.user_id) === actorCtx.userId;
    if (!isAdmin && !isOwner) {
        throw new AuthorizationError('Only the job owner or an administrator may cancel this job.');
    }
    if (!ELIGIBLE_CANCEL_STATUSES.has(String(row.status))) {
        throw new ConflictError(`Job cannot be cancelled in status "${row.status}".`);
    }

    const upd = await dbQuery(
        `UPDATE background_jobs
         SET status = 'cancelled',
             current_stage = 'Cancelled by user',
             finished_at = NOW(),
             updated_at = NOW()
         WHERE id = $1::uuid AND status IN ('queued', 'retrying')
         RETURNING *`,
        [row.id]
    );
    if (!upd.rows.length) throw new ConflictError('Job status changed before cancellation completed.');

    await logCriticalAudit({
        userId: actorCtx.userId,
        userEmail: actorCtx.email,
        userRole: actorCtx.role,
        action: 'JOB_CANCELLED',
        entityType: 'background_job',
        entityId: row.id,
        sourceModule: 'async_jobs',
        severity: 'warning',
        requestId: reqMeta.requestId || null,
        ipAddress: reqMeta.ipAddress || null,
        userAgent: reqMeta.userAgent || null,
        details: { jobType: row.job_type, queueName: row.queue_name, previousStatus: row.status },
        dbQuery
    }).catch(() => {});

    const safeJob = sanitizeJobRecord(upd.rows[0], { sourceQueue: 'bullmq', includeAdminFields: isAdmin });
    publishJobEvent({ type: 'job.cancelled', job: { ...safeJob, collegeUserId: upd.rows[0].college_user_id } });
    return { job: safeJob };
}

// =========================================================
// Admin Dead-Letter Queue Operations & Operational Metrics
// =========================================================

export async function listDeadLetterJobs({ filters = {}, dbQuery = defaultQuery }) {
    const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, Number.parseInt(filters.limit, 10) || 25));
    const offset = (page - 1) * limit;
    const params = [];
    const where = ["status IN ('dead_letter', 'failed', 'abandoned')"];

    if (filters.status && ['dead_letter', 'failed', 'abandoned'].includes(String(filters.status))) {
        params.push(String(filters.status));
        where.push(`status = $${params.length}::text`);
    }
    if (filters.failureCategory && FAILURE_CATEGORIES.includes(String(filters.failureCategory))) {
        params.push(String(filters.failureCategory));
        where.push(`failure_category = $${params.length}::text`);
    }
    if (filters.queueName) {
        params.push(String(filters.queueName).trim());
        where.push(`queue_name = $${params.length}::text`);
    }

    const cntRes = await dbQuery(`SELECT COUNT(*)::int AS total FROM background_jobs WHERE ${where.join(' AND ')}`, params);
    const total = Number(cntRes.rows[0]?.total || 0);

    const listParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT * FROM background_jobs
         WHERE ${where.join(' AND ')}
         ORDER BY updated_at DESC
         LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int`,
        listParams
    );

    return {
        items: rowsRes.rows.map((r) => sanitizeJobRecord(r, { sourceQueue: 'bullmq', includeAdminFields: true })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
    };
}

export async function requeueDeadLetterJob({
    jobId,
    actor,
    notes = null,
    idempotencyKey = null,
    reqMeta = {},
    dbQuery = defaultQuery,
    enqueueFn = null
}) {
    if (String(actor?.role || '').toLowerCase() !== 'admin') {
        throw new AuthorizationError('Administrator privileges required.');
    }
    const cleanNotes = notes ? String(notes).trim().slice(0, 1000) : null;
    const result = await retryUnifiedJob({
        jobId,
        actor,
        reason: cleanNotes || 'Admin DLQ requeue',
        idempotencyKey,
        reqMeta,
        dbQuery,
        enqueueFn
    });
    if (cleanNotes) {
        await dbQuery(
            `UPDATE background_jobs SET admin_notes = $2::text, updated_at = NOW() WHERE id = $1::uuid`,
            [jobId, cleanNotes]
        );
    }
    await logCriticalAudit({
        userId: actor.userId,
        userEmail: actor.email,
        userRole: actor.role,
        action: 'JOB_DLQ_REQUEUE',
        entityType: 'background_job',
        entityId: jobId,
        sourceModule: 'async_jobs',
        severity: 'high',
        requestId: reqMeta.requestId || null,
        ipAddress: reqMeta.ipAddress || null,
        userAgent: reqMeta.userAgent || null,
        details: { newJobId: result.job?.id, duplicate: result.duplicate, notes: cleanNotes },
        dbQuery
    }).catch(() => {});
    return result;
}

export async function abandonDeadLetterJob({ jobId, actor, notes = null, reqMeta = {}, dbQuery = defaultQuery }) {
    if (String(actor?.role || '').toLowerCase() !== 'admin') {
        throw new AuthorizationError('Administrator privileges required.');
    }
    if (!isUuid(jobId)) throw new ValidationError('Invalid job ID.');
    const cleanNotes = notes ? String(notes).trim().slice(0, 1000) : 'Abandoned after administrator review';

    const client = await getClient();
    try {
        await client.query('BEGIN');
        const curRes = await client.query('SELECT * FROM background_jobs WHERE id = $1::uuid FOR UPDATE', [jobId]);
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Background job', jobId);
        if (!ELIGIBLE_ABANDON_STATUSES.has(String(cur.status))) {
            throw new ConflictError(`Only failed, dead_letter, or retrying jobs can be abandoned (current: ${cur.status}).`);
        }

        const updRes = await client.query(
            `UPDATE background_jobs
             SET status = 'abandoned',
                 current_stage = 'Abandoned by administrator',
                 abandoned_at = NOW(),
                 abandoned_by = $2::uuid,
                 admin_notes = $3::text,
                 finished_at = COALESCE(finished_at, NOW()),
                 updated_at = NOW()
             WHERE id = $1::uuid
             RETURNING *`,
            [jobId, actor.userId, cleanNotes]
        );
        const updated = updRes.rows[0];

        await logCriticalAudit({
            client,
            userId: actor.userId,
            userEmail: actor.email,
            userRole: actor.role,
            action: 'JOB_DLQ_ABANDON',
            entityType: 'background_job',
            entityId: jobId,
            sourceModule: 'async_jobs',
            severity: 'high',
            requestId: reqMeta.requestId || null,
            ipAddress: reqMeta.ipAddress || null,
            userAgent: reqMeta.userAgent || null,
            details: { previousStatus: cur.status, jobType: cur.job_type, notes: cleanNotes }
        });

        await client.query('COMMIT');
        const safeJob = sanitizeJobRecord(updated, { sourceQueue: 'bullmq', includeAdminFields: true });
        publishJobEvent({ type: 'job.abandoned', job: { ...safeJob, collegeUserId: updated.college_user_id } });
        return { job: safeJob };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

export async function getOperationalWorkerMetrics({
    staleAfterMs = STALE_WORKER_THRESHOLD_MS,
    dbQuery = defaultQuery,
    queueHealthFn = null
} = {}) {
    const [liveQueue, bjByQueueRes, bjRatesRes, staleLeasesRes, codingRes, workersRes] = await Promise.all([
        (queueHealthFn ? queueHealthFn() : getManagedQueueHealth()).catch((e) => ({ ok: false, error: sanitizeErrorSummary(e?.message) })),
        dbQuery(
            `SELECT queue_name, status, COUNT(*)::int AS count
             FROM background_jobs
             GROUP BY queue_name, status
             ORDER BY queue_name, status`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT
                 COUNT(*) FILTER (WHERE status = 'completed' AND finished_at >= NOW() - make_interval(hours => 24))::int AS completed_24h,
                 COUNT(*) FILTER (WHERE status IN ('failed', 'dead_letter') AND updated_at >= NOW() - make_interval(hours => 24))::int AS failed_24h,
                 COUNT(*) FILTER (WHERE status = 'dead_letter')::int AS dead_letter_total,
                 COUNT(*) FILTER (WHERE status = 'abandoned')::int AS abandoned_total,
                 ROUND(AVG(EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000)
                     FILTER (WHERE status = 'completed' AND started_at IS NOT NULL AND finished_at >= started_at AND finished_at >= NOW() - make_interval(hours => 24)))::int AS avg_duration_ms_24h
             FROM background_jobs`
        ).catch(() => ({ rows: [{}] })),
        dbQuery(
            `SELECT COUNT(*)::int AS stale_leases
             FROM background_jobs
             WHERE status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < NOW()`
        ).catch(() => ({ rows: [{ stale_leases: 0 }] })),
        dbQuery(
            `SELECT status, COUNT(*)::int AS count
             FROM coding_judge_jobs
             GROUP BY status`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT worker_id, queues, status, last_job_at, last_heartbeat_at,
                    started_at, stopped_at, active_jobs_count, processed_count,
                    failed_count, restart_count, metadata
             FROM worker_heartbeats
             ORDER BY last_heartbeat_at DESC
             LIMIT 50`
        ).catch(() => ({ rows: [] }))
    ]);

    const nowMs = Date.now();
    const workers = workersRes.rows.map((w) => {
        const hbMs = w.last_heartbeat_at ? Date.parse(w.last_heartbeat_at) : 0;
        const ageMs = hbMs ? Math.max(0, nowMs - hbMs) : null;
        let effectiveStatus = w.status || 'online';
        let isStale = false;
        if (w.status === 'offline') {
            effectiveStatus = 'offline';
        } else if (ageMs === null || ageMs > staleAfterMs * 2) {
            effectiveStatus = 'offline';
            isStale = true;
        } else if (ageMs > staleAfterMs) {
            effectiveStatus = 'degraded';
            isStale = true;
        }
        return {
            workerId: w.worker_id,
            queues: Array.isArray(w.queues) ? w.queues : [],
            reportedStatus: w.status,
            effectiveStatus,
            isStale,
            heartbeatAgeMs: ageMs,
            lastHeartbeatAt: w.last_heartbeat_at,
            lastJobAt: w.last_job_at,
            startedAt: w.started_at,
            stoppedAt: w.stopped_at,
            activeJobsCount: Number(w.active_jobs_count || 0),
            processedCount: Number(w.processed_count || 0),
            failedCount: Number(w.failed_count || 0),
            restartCount: Number(w.restart_count || 0),
            metadata: sanitizeAuditDetails(w.metadata || {})
        };
    });

    const rates = bjRatesRes.rows[0] || {};
    const completed24h = Number(rates.completed_24h || 0);
    const failed24h = Number(rates.failed_24h || 0);
    const denom = completed24h + failed24h;
    const failureRatePct = denom > 0 ? Number(((failed24h / denom) * 100).toFixed(1)) : 0;

    const codingCounts = { queued: 0, processing: 0, completed: 0, failed: 0, dead_letter: 0, cancelled: 0 };
    for (const r of codingRes.rows) {
        if (r.status in codingCounts) codingCounts[r.status] = Number(r.count || 0);
    }

    return {
        checkedAt: new Date(nowMs).toISOString(),
        staleThresholdMs: staleAfterMs,
        bullmq: {
            live: liveQueue,
            postgresProjectionBreakdown: bjByQueueRes.rows,
            staleLeasesCount: Number(staleLeasesRes.rows[0]?.stale_leases || 0),
            throughput24h: {
                completed: completed24h,
                failed: failed24h,
                failureRatePct,
                avgDurationMs: rates.avg_duration_ms_24h !== null && rates.avg_duration_ms_24h !== undefined ? Number(rates.avg_duration_ms_24h) : null,
                deadLetterTotal: Number(rates.dead_letter_total || 0),
                abandonedTotal: Number(rates.abandoned_total || 0)
            }
        },
        codingJudgePg: {
            queueName: 'coding-judge-postgres',
            counts: codingCounts,
            total: Object.values(codingCounts).reduce((a, b) => a + b, 0)
        },
        workers: {
            items: workers,
            onlineCount: workers.filter((w) => w.effectiveStatus === 'online').length,
            degradedCount: workers.filter((w) => w.effectiveStatus === 'degraded').length,
            offlineCount: workers.filter((w) => w.effectiveStatus === 'offline').length,
            staleCount: workers.filter((w) => w.isStale).length
        }
    };
}
