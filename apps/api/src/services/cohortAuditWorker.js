import crypto from 'node:crypto';
import { pool, query as defaultQuery } from './db.js';
import { enqueueManagedJob, getQueueBackend } from './jobQueue.js';
import { QUEUE_NAMES } from './queue/queues.js';
import {
    createIntervention,
    evaluateCohortReadiness,
    getSnapshotWeekIso,
    listCollegeCohorts,
    loadSkillResolver,
    upsertCohortDriftAlert
} from './cohortReadinessService.js';
import { dispatchPlacementNotification } from './placementNotificationHelper.js';
import { emitWebhookEventSafe } from './webhooks/webhookService.js';

export const COHORT_AUDIT_JOB_TYPE = 'cohort_readiness_audit';
export const DEFAULT_WEEKLY_AUDIT_CRON = process.env.COHORT_AUDIT_CRON || '0 2 * * 1'; // Mondays 02:00 IST

function buildAuditIdempotencyKey({ collegeUserId, cohortBranch, cohortYear, targetRole, snapshotWeek, triggerType }) {
    const raw = `${collegeUserId}|${cohortBranch || '*'}|${cohortYear ?? '*'}|${targetRole || '*'}|${snapshotWeek}|${triggerType}`;
    return `cohort-audit-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24)}`;
}

/**
 * Executes a college-isolated cohort readiness & skill drift audit.
 * Prevents overlapping duplicate runs via PostgreSQL advisory transaction lock
 * and idempotency_key uniqueness.
 */
export async function executeCohortAuditRun({
    collegeUserId,
    cohortBranch = null,
    cohortYear = null,
    targetRole = null,
    targetDriveId = null,
    triggerType = 'manual',
    createdBy = null,
    idempotencyKey = null,
    existingRunId = null,
    dbQuery = defaultQuery,
    onProgress = null
}) {
    const snapshotWeek = getSnapshotWeekIso();
    const resolvedKey = idempotencyKey || buildAuditIdempotencyKey({
        collegeUserId,
        cohortBranch,
        cohortYear,
        targetRole,
        snapshotWeek,
        triggerType
    });

    const lockKey = `cohort_audit:${collegeUserId}:${cohortBranch || '*'}:${cohortYear ?? '*'}:${targetRole || '*'}`;
    const client = await pool.connect();
    let run;
    let lockAcquired = false;
    try {
        // Session-level advisory lock avoids tying up an open transaction while inner helpers run via pool
        const lockRes = await client.query(
            'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
            [lockKey]
        );
        lockAcquired = Boolean(lockRes.rows[0]?.locked);
        if (!lockAcquired) {
            return { skipped: true, reason: 'An overlapping cohort audit is already running for this scope.' };
        }

        if (existingRunId) {
            const upd = await dbQuery(
                `UPDATE cohort_audit_runs SET status = 'running', started_at = NOW(), updated_at = NOW()
                 WHERE id = $1 RETURNING *`,
                [existingRunId]
            );
            run = upd.rows[0];
        } else {
            const ins = await dbQuery(
                `INSERT INTO cohort_audit_runs
                    (college_user_id, cohort_branch, cohort_year, target_role, target_drive_id,
                     trigger_type, status, idempotency_key, created_by, started_at)
                 VALUES ($1, $2, $3, $4, $5, $6, 'running', $7, $8, NOW())
                 ON CONFLICT (idempotency_key) DO UPDATE
                     SET updated_at = NOW()
                 RETURNING *`,
                [
                    collegeUserId,
                    cohortBranch || null,
                    cohortYear != null ? Number.parseInt(cohortYear, 10) : null,
                    targetRole || null,
                    targetDriveId || null,
                    triggerType,
                    resolvedKey,
                    createdBy || null
                ]
            );
            run = ins.rows[0];
        }

        const resolver = await loadSkillResolver(dbQuery);
        const cohorts = await listCollegeCohorts(collegeUserId, {
            branch: cohortBranch || undefined,
            cohortYear: cohortYear ?? undefined,
            targetRole: targetRole || undefined
        }, dbQuery);

        const targetCohorts = cohorts.length
            ? cohorts
            : [{ branch: cohortBranch || 'All Branches', cohortYear: cohortYear ?? null, targetRole: targetRole || null }];

        let totalStudentsAnalyzed = 0;
        let alertsCreated = 0;
        let alertsUpdated = 0;
        let lastFreshness = {};
        const severityTotals = { critical: 0, moderate: 0, low: 0, insufficient_data: 0 };

        for (let i = 0; i < targetCohorts.length; i += 1) {
            const c = targetCohorts[i];
            if (typeof onProgress === 'function') {
                await onProgress(Math.round(((i + 0.2) / targetCohorts.length) * 90), `Evaluating cohort ${c.branch} (${c.cohortYear || 'All'})`);
            }
            const evalRes = await evaluateCohortReadiness({
                collegeUserId,
                branch: c.branch === 'All Branches' ? null : c.branch,
                cohortYear: c.cohortYear,
                targetRole: targetRole || c.targetRole,
                driveId: targetDriveId || null,
                resolver,
                dbQuery
            });
            totalStudentsAnalyzed += evalRes.totalStudents;
            lastFreshness = evalRes.marketFreshness || {};

            for (const skill of evalRes.skills) {
                severityTotals[skill.severity] = (severityTotals[skill.severity] || 0) + 1;
                const upserted = await upsertCohortDriftAlert({
                    collegeUserId,
                    cohortId: evalRes.cohortId,
                    cohortBranch: evalRes.branch,
                    department: evalRes.department,
                    cohortYear: evalRes.cohortYear,
                    targetRole: evalRes.targetRole,
                    targetDriveId: evalRes.targetDriveId,
                    skillId: skill.skillId,
                    batchProficiencyPct: skill.coveragePct,
                    marketDemandPct: skill.demandScore,
                    missingCohortPct: skill.missingCohortPct,
                    weeksToDrive: skill.weeksToDrive,
                    severity: skill.severity,
                    alertWindowType: skill.alertWindowType,
                    reason: skill.reason,
                    studentsAnalyzed: skill.totalStudents,
                    verifiedMasteryCount: skill.verifiedMasteryCount,
                    belowThresholdCount: skill.belowThresholdCount,
                    insufficientEvidenceCount: skill.insufficientEvidenceCount,
                    avgVerifiedConfidence: skill.avgVerifiedConfidence,
                    recommendedActions: skill.recommendedActions,
                    dataSourceSummary: {
                        sources: evalRes.dataSources,
                        freshness: evalRes.marketFreshness,
                        postingsMatched: evalRes.postingsMatched
                    },
                    snapshotWeek
                }, dbQuery);

                if (upserted.action === 'created') {
                    alertsCreated += 1;
                    // Auto-create planned intervention suggestion for new moderate/critical drift alerts only
                    if (['moderate', 'critical'].includes(skill.severity) && skill.recommendedActions?.length) {
                        const firstRec = skill.recommendedActions[0];
                        await createIntervention({
                            collegeUserId,
                            payload: {
                                driftAlertId: upserted.alert.id,
                                skillId: skill.skillId,
                                cohortBranch: evalRes.branch,
                                cohortYear: evalRes.cohortYear,
                                targetRole: evalRes.targetRole,
                                actionKey: firstRec.actionKey,
                                title: firstRec.title,
                                description: firstRec.description,
                                priority: firstRec.priority || (skill.severity === 'critical' ? 'critical' : 'high'),
                                expectedHours: firstRec.expectedHours || 6,
                                observedDemandPct: skill.demandScore
                            },
                            dbQuery
                        }).catch(() => {});

                        dispatchPlacementNotification({
                            userId: collegeUserId,
                            title: `${skill.severity === 'critical' ? 'CRITICAL' : 'Moderate'} Cohort Drift: ${skill.skillName}`,
                            message: `${evalRes.branch}${evalRes.cohortYear ? ` (${evalRes.cohortYear})` : ''} — ${skill.reason}`,
                            link: '/college/early-warning',
                            category: 'cohort_drift',
                            eventType: `drift_alert_${skill.severity}`,
                            metadata: { alertId: upserted.alert.id, severity: skill.severity },
                            dbQuery
                        });
                        emitWebhookEventSafe({
                            ownerUserId: collegeUserId,
                            eventType: 'drift.alert_raised',
                            resourceRef: { type: 'cohort_drift_alert', id: upserted.alert.id },
                            data: {
                                alertId: upserted.alert.id,
                                cohortBranch: evalRes.branch,
                                cohortYear: evalRes.cohortYear,
                                targetRole: evalRes.targetRole,
                                skillName: skill.skillName,
                                severity: skill.severity,
                                missingCohortPct: skill.missingCohortPct,
                                weeksToDrive: skill.weeksToDrive,
                                alertWindowType: skill.alertWindowType
                            },
                            dbQuery
                        });
                    }
                } else if (upserted.action === 'updated' || upserted.action === 'reopened') {
                    alertsUpdated += 1;
                }
            }
        }

        const summary = { snapshotWeek, severityTotals, cohortsProcessed: targetCohorts.length };
        const finished = await dbQuery(
            `UPDATE cohort_audit_runs
             SET status = 'completed',
                 students_analyzed = $2,
                 cohorts_analyzed = $3,
                 alerts_created = $4,
                 alerts_updated = $5,
                 data_freshness = $6::jsonb,
                 summary = $7::jsonb,
                 completed_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [
                run.id,
                totalStudentsAnalyzed,
                targetCohorts.length,
                alertsCreated,
                alertsUpdated,
                JSON.stringify(lastFreshness),
                JSON.stringify(summary)
            ]
        );
        if (typeof onProgress === 'function') await onProgress(100, 'Cohort audit completed.');
        return { skipped: false, audit: finished.rows[0] };
    } catch (err) {
        if (run?.id) {
            await dbQuery(
                `UPDATE cohort_audit_runs
                 SET status = 'failed', error_message = $2, completed_at = NOW(), updated_at = NOW()
                 WHERE id = $1`,
                [run.id, String(err?.message || err).slice(0, 500)]
            ).catch(() => {});
        }
        throw err;
    } finally {
        if (lockAcquired) {
            await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]).catch(() => {});
        }
        client.release();
    }
}

/**
 * Triggers a manual cohort audit via BullMQ (when `QUEUE_BACKEND=bullmq`)
 * or runs immediately with durable PostgreSQL `cohort_audit_runs` ledger tracking.
 */
export async function triggerCohortAudit({
    collegeUserId,
    cohortBranch = null,
    cohortYear = null,
    targetRole = null,
    targetDriveId = null,
    triggerType = 'manual',
    createdBy = null,
    forceRun = false,
    dbQuery = defaultQuery
}) {
    const snapshotWeek = getSnapshotWeekIso();
    const idempotencyKey = forceRun
        ? `manual-${collegeUserId}-${crypto.randomUUID().slice(0, 12)}`
        : buildAuditIdempotencyKey({ collegeUserId, cohortBranch, cohortYear, targetRole, snapshotWeek, triggerType });

    const backend = getQueueBackend();
    if (backend === 'bullmq' && !forceRun) {
        const queuedRun = await dbQuery(
            `INSERT INTO cohort_audit_runs
                (college_user_id, cohort_branch, cohort_year, target_role, target_drive_id,
                 trigger_type, status, idempotency_key, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, 'queued', $7, $8)
             ON CONFLICT (idempotency_key) DO NOTHING
             RETURNING *`,
            [collegeUserId, cohortBranch, cohortYear != null ? Number(cohortYear) : null, targetRole, targetDriveId, triggerType, idempotencyKey, createdBy]
        );
        if (!queuedRun.rows.length) {
            const existing = await dbQuery('SELECT * FROM cohort_audit_runs WHERE idempotency_key = $1 LIMIT 1', [idempotencyKey]);
            return { queued: false, deduplicated: true, backend, audit: existing.rows[0] };
        }
        const runRow = queuedRun.rows[0];
        const job = await enqueueManagedJob({
            queueName: QUEUE_NAMES.COHORT_ANALYTICS,
            jobType: COHORT_AUDIT_JOB_TYPE,
            userId: createdBy || collegeUserId,
            entityType: 'cohort_audit_run',
            entityId: runRow.id,
            idempotencyKey,
            payload: {
                existingRunId: runRow.id,
                collegeUserId,
                cohortBranch,
                cohortYear,
                targetRole,
                targetDriveId,
                triggerType,
                createdBy
            }
        });
        await dbQuery('UPDATE cohort_audit_runs SET background_job_id = $2 WHERE id = $1', [runRow.id, job?.id || null]).catch(() => {});
        return { queued: true, backend: 'bullmq', jobId: job?.id || null, audit: runRow };
    }

    const result = await executeCohortAuditRun({
        collegeUserId,
        cohortBranch,
        cohortYear,
        targetRole,
        targetDriveId,
        triggerType,
        createdBy,
        idempotencyKey,
        dbQuery
    });
    return { queued: false, backend: backend, ...result };
}

export async function listCohortAuditRuns(collegeUserId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT * FROM cohort_audit_runs
         WHERE college_user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [collegeUserId]
    );
    return { audits: res.rows };
}

export async function getCohortAuditRun(collegeUserId, auditId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        'SELECT * FROM cohort_audit_runs WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [auditId, collegeUserId]
    );
    return res.rows[0] || null;
}

/**
 * Registers the weekly cohort readiness audit processor on BullMQ `cohort-analytics`.
 */
export function registerCohortAuditProcessor(manager) {
    manager.registerJobProcessor(
        COHORT_AUDIT_JOB_TYPE,
        async (payload, _bullJob, ctx) => {
            if (payload?.scope === 'all_colleges') {
                const colleges = await defaultQuery("SELECT id FROM users WHERE role = 'college' AND COALESCE(is_active, TRUE) = TRUE");
                const results = [];
                for (const col of colleges.rows || []) {
                    const out = await executeCohortAuditRun({
                        collegeUserId: col.id,
                        triggerType: 'scheduled_weekly'
                    });
                    results.push({ collegeUserId: col.id, skipped: out.skipped, auditId: out.audit?.id || null });
                }
                return { collegesProcessed: results.length, results };
            }
            return executeCohortAuditRun({
                ...payload,
                onProgress: ctx?.updateProgress
            });
        },
        { queueName: QUEUE_NAMES.COHORT_ANALYTICS }
    );
}

/**
 * Registers a timezone-aware weekly repeatable job in BullMQ (`cohort-analytics`).
 */
export async function scheduleWeeklyCohortAudit(manager, {
    cron = DEFAULT_WEEKLY_AUDIT_CRON,
    timezone = process.env.APP_TIMEZONE || 'Asia/Kolkata'
} = {}) {
    const queue = manager.getQueue(QUEUE_NAMES.COHORT_ANALYTICS);
    return queue.add(
        COHORT_AUDIT_JOB_TYPE,
        { jobType: COHORT_AUDIT_JOB_TYPE, payload: { scope: 'all_colleges' } },
        {
            jobId: 'weekly-cohort-readiness-audit',
            repeat: { pattern: cron, tz: timezone },
            removeOnComplete: { age: 60 * 60 * 24 * 14, count: 50 },
            removeOnFail: { age: 60 * 60 * 24 * 30, count: 50 }
        }
    );
}
