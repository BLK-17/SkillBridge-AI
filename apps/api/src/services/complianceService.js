import { query as defaultQuery, getClient, checkDatabaseLatency, getPoolStats } from './db.js';
import { checkRedisHealth } from '../config/redis.js';
import { getManagedQueueHealth } from './jobQueue.js';
import { sanitizeAuditDetails, logCriticalAudit } from './audit.js';
import { buildCsvBuffer } from './reporting/exportBuilders.js';
import { AppError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ALERT_SEVERITIES = new Set(['info', 'warning', 'high', 'critical']);
const VALID_ALERT_STATUSES = new Set(['open', 'acknowledged', 'resolved', 'reopened']);

export const ALERT_THRESHOLDS = Object.freeze({
    failedLoginCount: Math.max(3, Number(process.env.SEC_ALERT_FAILED_LOGINS) || 5),
    passcodeFailureCount: Math.max(3, Number(process.env.SEC_ALERT_PASSCODE_FAILURES) || 5),
    deniedAccessCount: Math.max(3, Number(process.env.SEC_ALERT_DENIED_ACCESS) || 6),
    exportBurstCount: Math.max(5, Number(process.env.SEC_ALERT_EXPORT_BURST) || 15),
    lookbackMinutes: 60
});

const RETENTION_TABLE_WHITELIST = Object.freeze({
    audit_logs: { table: 'audit_log', dateCol: 'created_at', supportsLegalHold: true, protectAudit: true },
    webhook_deliveries: { table: 'webhook_deliveries', dateCol: 'created_at', supportsLegalHold: false },
    evidence_access_logs: { table: 'evidence_packet_access_logs', dateCol: 'accessed_at', supportsLegalHold: false },
    background_jobs_finished: { table: 'background_jobs', dateCol: 'created_at', supportsLegalHold: false, extraWhere: "status IN ('completed', 'cancelled')" }
});

function isUuid(v) {
    return typeof v === 'string' && UUID_RE.test(v.trim());
}

function buildAuditFilterSql(filters = {}, params = []) {
    const where = ['1=1'];
    if (filters.actor) {
        params.push(`%${String(filters.actor).trim()}%`);
        const p = `$${params.length}`;
        where.push(`(COALESCE(al.user_email, '') ILIKE ${p} OR COALESCE(u.name, '') ILIKE ${p} OR al.user_id::text = $${params.length})`);
    }
    if (filters.targetUser && isUuid(filters.targetUser)) {
        params.push(String(filters.targetUser).trim());
        where.push(`al.target_user_id = $${params.length}::uuid`);
    }
    if (filters.action) {
        params.push(String(filters.action).trim());
        where.push(`UPPER(al.action) = UPPER($${params.length})`);
    }
    if (filters.entityType) {
        params.push(String(filters.entityType).trim());
        where.push(`LOWER(al.entity_type) = LOWER($${params.length})`);
    }
    if (filters.module || filters.sourceModule) {
        params.push(String(filters.module || filters.sourceModule).trim());
        where.push(`LOWER(al.source_module) = LOWER($${params.length})`);
    }
    if (filters.status && ['success', 'failure', 'denied'].includes(String(filters.status).toLowerCase())) {
        params.push(String(filters.status).toLowerCase());
        where.push(`al.status = $${params.length}`);
    }
    if (filters.severity && VALID_ALERT_SEVERITIES.has(String(filters.severity).toLowerCase())) {
        params.push(String(filters.severity).toLowerCase());
        where.push(`al.severity = $${params.length}`);
    }
    if (filters.requestId) {
        params.push(String(filters.requestId).trim());
        where.push(`al.request_id = $${params.length}`);
    }
    if (filters.fromDate && !Number.isNaN(new Date(filters.fromDate).getTime())) {
        params.push(new Date(filters.fromDate).toISOString());
        where.push(`al.created_at >= $${params.length}::timestamptz`);
    }
    if (filters.toDate && !Number.isNaN(new Date(filters.toDate).getTime())) {
        params.push(new Date(filters.toDate).toISOString());
        where.push(`al.created_at <= $${params.length}::timestamptz`);
    }
    return where.join(' AND ');
}

export async function queryAuditLogs(filters = {}, dbQuery = defaultQuery) {
    const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, Number.parseInt(filters.limit, 10) || 25));
    const offset = (page - 1) * limit;
    const sortDir = String(filters.sort || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const params = [];
    const whereSql = buildAuditFilterSql(filters, params);

    const countRes = await dbQuery(
        `SELECT COUNT(*)::int AS total
         FROM audit_log al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE ${whereSql}`,
        params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    const listParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT al.id, al.user_id, al.user_email, al.user_role, u.name AS actor_name,
                al.target_user_id, tu.email AS target_email,
                al.action, al.entity_type, al.entity_id, al.source_module,
                al.severity, al.status, al.request_id, al.latency_ms, al.legal_hold,
                al.ip_address, al.user_agent, al.details, al.created_at
         FROM audit_log al
         LEFT JOIN users u ON u.id = al.user_id
         LEFT JOIN users tu ON tu.id = al.target_user_id
         WHERE ${whereSql}
         ORDER BY al.created_at ${sortDir}
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
    );

    return {
        items: rowsRes.rows.map((r) => ({ ...r, details: sanitizeAuditDetails(r.details) })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    };
}

export async function getAuditLogDetail(id, dbQuery = defaultQuery) {
    if (!isUuid(id)) throw new ValidationError('Invalid audit log identifier.');
    const res = await dbQuery(
        `SELECT al.*, u.name AS actor_name, tu.name AS target_name, tu.email AS target_email
         FROM audit_log al
         LEFT JOIN users u ON u.id = al.user_id
         LEFT JOIN users tu ON tu.id = al.target_user_id
         WHERE al.id = $1
         LIMIT 1`,
        [id]
    );
    if (!res.rows.length) throw new NotFoundError('Audit log entry');
    const row = res.rows[0];
    return { ...row, details: sanitizeAuditDetails(row.details) };
}

export async function setAuditLegalHold({ auditId, legalHold, actor, dbQuery = defaultQuery }) {
    if (!isUuid(auditId)) throw new ValidationError('Invalid audit log identifier.');
    const res = await dbQuery(
        'UPDATE audit_log SET legal_hold = $2 WHERE id = $1 RETURNING id, legal_hold',
        [auditId, Boolean(legalHold)]
    );
    if (!res.rows.length) throw new NotFoundError('Audit log entry');
    await logCriticalAudit({
        userId: actor.userId,
        userEmail: actor.email,
        userRole: actor.role,
        action: legalHold ? 'LEGAL_HOLD_SET' : 'LEGAL_HOLD_RELEASED',
        entityType: 'audit_log',
        entityId: auditId,
        sourceModule: 'compliance',
        severity: 'high',
        details: { legalHold: Boolean(legalHold) },
        dbQuery
    });
    return res.rows[0];
}

export async function getAuditSummary(days = 30, dbQuery = defaultQuery) {
    const safeDays = Math.max(1, Math.min(365, Number.parseInt(days, 10) || 30));
    const countsRes = await dbQuery(
        `SELECT
             COUNT(*)::int AS total_events,
             COUNT(*) FILTER (WHERE action = 'LOGIN' AND status = 'success')::int AS successful_logins,
             COUNT(*) FILTER (WHERE action IN ('LOGIN_FAILED', 'AUTH_FAILED') OR (source_module = 'auth' AND status IN ('failure', 'denied')))::int AS failed_logins,
             COUNT(*) FILTER (WHERE source_module = 'iam' OR action IN ('ROLE_CHANGE', 'USER_SUSPEND', 'USER_ACTIVATE'))::int AS permission_changes,
             COUNT(*) FILTER (WHERE action = 'EXPORT')::int AS document_exports,
             COUNT(*) FILTER (WHERE severity IN ('high', 'critical'))::int AS high_severity_events,
             COUNT(*) FILTER (WHERE status = 'failure')::int AS failure_events,
             COUNT(*) FILTER (WHERE status = 'denied')::int AS denied_events
         FROM audit_log
         WHERE created_at >= NOW() - make_interval(days => $1::int)`,
        [safeDays]
    );

    const byModuleRes = await dbQuery(
        `SELECT source_module, COUNT(*)::int AS count
         FROM audit_log
         WHERE created_at >= NOW() - make_interval(days => $1::int)
         GROUP BY source_module
         ORDER BY count DESC`,
        [safeDays]
    );

    const trendRes = await dbQuery(
        `SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status IN ('failure', 'denied'))::int AS failures
         FROM audit_log
         WHERE created_at >= NOW() - make_interval(days => $1::int)
         GROUP BY DATE_TRUNC('day', created_at)
         ORDER BY DATE_TRUNC('day', created_at) ASC
         LIMIT 31`,
        [safeDays]
    );

    const extraRes = await dbQuery(
        `SELECT
             (SELECT COUNT(*)::int FROM evidence_packet_access_logs WHERE accessed_at >= NOW() - make_interval(days => $1::int)) AS evidence_access_events,
             (SELECT COUNT(*)::int FROM background_jobs WHERE status IN ('failed', 'dead_letter')) AS failed_background_jobs,
             (SELECT COUNT(*)::int FROM security_alerts WHERE status IN ('open', 'acknowledged', 'reopened')) AS open_security_alerts,
             (SELECT COUNT(*)::int FROM system_maintenance_runs WHERE ran_at >= NOW() - make_interval(days => $1::int)) AS maintenance_runs`,
        [safeDays]
    );

    const c = countsRes.rows[0] || {};
    const ex = extraRes.rows[0] || {};
    return {
        windowDays: safeDays,
        totals: {
            totalEvents: Number(c.total_events || 0),
            successfulLogins: Number(c.successful_logins || 0),
            failedLogins: Number(c.failed_logins || 0),
            permissionChanges: Number(c.permission_changes || 0),
            documentExports: Number(c.document_exports || 0),
            highSeverityEvents: Number(c.high_severity_events || 0),
            failureEvents: Number(c.failure_events || 0),
            deniedEvents: Number(c.denied_events || 0),
            evidenceAccessEvents: Number(ex.evidence_access_events || 0),
            failedBackgroundJobs: Number(ex.failed_background_jobs || 0),
            openSecurityAlerts: Number(ex.open_security_alerts || 0),
            maintenanceRuns: Number(ex.maintenance_runs || 0)
        },
        byModule: byModuleRes.rows,
        dailyTrend: trendRes.rows
    };
}

export async function exportAuditSummaryCsv(filters = {}, dbQuery = defaultQuery) {
    const data = await queryAuditLogs({ ...filters, page: 1, limit: 100 }, dbQuery);
    const cols = [
        { key: 'created_at', label: 'Timestamp' },
        { key: 'source_module', label: 'Module' },
        { key: 'action', label: 'Event Type' },
        { key: 'entity_type', label: 'Entity' },
        { key: 'status', label: 'Status' },
        { key: 'severity', label: 'Severity' },
        { key: 'user_email', label: 'Actor' },
        { key: 'request_id', label: 'Request ID' },
        { key: 'ip_address', label: 'IP Address' }
    ];
    return buildCsvBuffer(cols, data.items);
}

/**
 * Threshold-based security alert scanner (conservative wording — never labels every anomaly as an attack).
 */
export async function scanAndDetectSecurityAlerts({
    thresholds = ALERT_THRESHOLDS,
    dbQuery = defaultQuery
} = {}) {
    const mins = thresholds.lookbackMinutes || 60;
    const raised = [];

    const upsertAlert = async ({ alertType, severity, title, reason, sourceModule, actorUserId = null, eventIds = [], eventCount = 1, dedupeKey }) => {
        const res = await dbQuery(
            `INSERT INTO security_alerts
                (alert_type, severity, status, title, reason, source_module, actor_user_id, supporting_event_ids, event_count, dedupe_key)
             VALUES ($1, $2, 'open', $3, $4, $5, $6, $7::jsonb, $8, $9)
             ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('open', 'acknowledged', 'reopened')
             DO UPDATE SET event_count = GREATEST(security_alerts.event_count, EXCLUDED.event_count),
                           supporting_event_ids = EXCLUDED.supporting_event_ids,
                           updated_at = NOW()
             RETURNING *`,
            [alertType, severity, title, reason, sourceModule, actorUserId, JSON.stringify(eventIds.slice(0, 20)), eventCount, dedupeKey]
        );
        if (res.rows[0]) raised.push(res.rows[0]);
    };

    // 1. Repeated failed login attempts grouped by email or IP
    const failedRes = await dbQuery(
        `SELECT COALESCE(NULLIF(ip_address, ''), 'unknown') AS ip_key,
                COUNT(*)::int AS cnt,
                ARRAY_AGG(id::text ORDER BY created_at DESC) AS ids
         FROM audit_log
         WHERE action IN ('LOGIN_FAILED', 'AUTH_FAILED')
           AND created_at >= NOW() - make_interval(mins => $1::int)
         GROUP BY COALESCE(NULLIF(ip_address, ''), 'unknown')
         HAVING COUNT(*) >= $2::int`,
        [mins, thresholds.failedLoginCount]
    );
    for (const r of failedRes.rows) {
        await upsertAlert({
            alertType: 'repeated_failed_logins',
            severity: r.cnt >= thresholds.failedLoginCount * 2 ? 'critical' : 'high',
            title: `Repeated failed authentication attempts (${r.cnt})`,
            reason: `Detected ${r.cnt} failed authentication attempts from IP ${r.ip_key} within ${mins} minutes (review for misconfigured client or brute-force risk).`,
            sourceModule: 'auth',
            eventIds: r.ids || [],
            eventCount: r.cnt,
            dedupeKey: `failed-login:${r.ip_key}:${new Date().toISOString().slice(0, 13)}`
        });
    }

    // 2. Repeated evidence packet passcode failures
    const passRes = await dbQuery(
        `SELECT packet_id, COUNT(*)::int AS cnt
         FROM evidence_packet_access_logs
         WHERE status IN ('invalid_passcode', 'locked')
           AND accessed_at >= NOW() - make_interval(mins => $1::int)
         GROUP BY packet_id
         HAVING COUNT(*) >= $2::int`,
        [mins, thresholds.passcodeFailureCount]
    ).catch(() => ({ rows: [] }));
    for (const r of passRes.rows) {
        await upsertAlert({
            alertType: 'evidence_passcode_failures',
            severity: 'high',
            title: `Repeated evidence packet passcode failures (${r.cnt})`,
            reason: `Packet ${r.packet_id} received ${r.cnt} failed passcode attempts in the last ${mins} minutes.`,
            sourceModule: 'evidence',
            eventIds: [String(r.packet_id)],
            eventCount: r.cnt,
            dedupeKey: `evidence-pass:${r.packet_id}:${new Date().toISOString().slice(0, 13)}`
        });
    }

    // 3. Unusual export burst per actor
    const expRes = await dbQuery(
        `SELECT user_id, COUNT(*)::int AS cnt, ARRAY_AGG(id::text ORDER BY created_at DESC) AS ids
         FROM audit_log
         WHERE action = 'EXPORT' AND user_id IS NOT NULL
           AND created_at >= NOW() - make_interval(mins => $1::int)
         GROUP BY user_id
         HAVING COUNT(*) >= $2::int`,
        [mins, thresholds.exportBurstCount]
    );
    for (const r of expRes.rows) {
        await upsertAlert({
            alertType: 'unusual_export_activity',
            severity: 'warning',
            title: `Elevated export volume detected (${r.cnt} exports)`,
            reason: `User executed ${r.cnt} report exports in ${mins} minutes (threshold: ${thresholds.exportBurstCount}). Verify authorized batch reporting activity.`,
            sourceModule: 'connectors',
            actorUserId: r.user_id,
            eventIds: r.ids || [],
            eventCount: r.cnt,
            dedupeKey: `export-burst:${r.user_id}:${new Date().toISOString().slice(0, 13)}`
        });
    }

    return { scannedWindowMinutes: mins, alertsDetected: raised.length, alerts: raised };
}

export async function listSecurityAlerts(filters = {}, dbQuery = defaultQuery) {
    const params = [];
    const where = ['1=1'];
    if (filters.status && VALID_ALERT_STATUSES.has(filters.status)) {
        params.push(filters.status);
        where.push(`sa.status = $${params.length}`);
    }
    if (filters.severity && VALID_ALERT_SEVERITIES.has(filters.severity)) {
        params.push(filters.severity);
        where.push(`sa.severity = $${params.length}`);
    }
    const res = await dbQuery(
        `SELECT sa.*, u.email AS actor_email, ack.email AS acknowledged_by_email, rv.email AS resolved_by_email
         FROM security_alerts sa
         LEFT JOIN users u ON u.id = sa.actor_user_id
         LEFT JOIN users ack ON ack.id = sa.acknowledged_by
         LEFT JOIN users rv ON rv.id = sa.resolved_by
         WHERE ${where.join(' AND ')}
         ORDER BY CASE sa.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'warning' THEN 2 ELSE 3 END,
                  sa.created_at DESC
         LIMIT 100`,
        params
    );
    return { alerts: res.rows };
}

export async function getSecurityAlertDetail(alertId, dbQuery = defaultQuery) {
    if (!isUuid(alertId)) throw new ValidationError('Invalid security alert ID.');
    const res = await dbQuery('SELECT * FROM security_alerts WHERE id = $1 LIMIT 1', [alertId]);
    if (!res.rows.length) throw new NotFoundError('Security alert');
    return { alert: res.rows[0] };
}

export async function updateSecurityAlertState({ alertId, status, actor, note = null, dbQuery = defaultQuery }) {
    if (!isUuid(alertId)) throw new ValidationError('Invalid security alert ID.');
    if (!['acknowledged', 'resolved', 'reopened'].includes(status)) {
        throw new ValidationError('Invalid security alert status transition.');
    }
    const upd = await dbQuery(
        `UPDATE security_alerts
         SET status = $2,
             investigation_notes = COALESCE($3::text, investigation_notes),
             acknowledged_by = CASE WHEN $2 = 'acknowledged' THEN $4::uuid ELSE acknowledged_by END,
             acknowledged_at = CASE WHEN $2 = 'acknowledged' THEN NOW() ELSE acknowledged_at END,
             resolved_by = CASE WHEN $2 = 'resolved' THEN $4::uuid ELSE resolved_by END,
             resolved_at = CASE WHEN $2 = 'resolved' THEN NOW() ELSE resolved_at END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [alertId, status, note ? String(note).slice(0, 2000) : null, actor.userId]
    );
    if (!upd.rows.length) throw new NotFoundError('Security alert');
    await logCriticalAudit({
        userId: actor.userId,
        userEmail: actor.email,
        userRole: actor.role,
        action: `SECURITY_ALERT_${status.toUpperCase()}`,
        entityType: 'security_alert',
        entityId: alertId,
        sourceModule: 'compliance',
        severity: 'warning',
        details: { status, note },
        dbQuery
    });
    return { alert: upd.rows[0] };
}

// =========================================================
// Retention Policies & Approval-Controlled Cleanup
// =========================================================

export async function listRetentionPolicies(dbQuery = defaultQuery) {
    const res = await dbQuery('SELECT * FROM data_retention_policies ORDER BY policy_key ASC');
    return { policies: res.rows };
}

export async function updateRetentionPolicy({ policyKey, retentionDays, legalHoldEnabled, actor, dbQuery = defaultQuery }) {
    if (!RETENTION_TABLE_WHITELIST[policyKey]) {
        throw new ValidationError('Unknown retention policy key.');
    }
    const parsedDays = retentionDays === null || retentionDays === '' ? null : Number.parseInt(retentionDays, 10);
    if (parsedDays !== null && (!Number.isInteger(parsedDays) || parsedDays < 30 || parsedDays > 3650)) {
        throw new ValidationError('Retention duration must be between 30 and 3650 days (or null to leave unconfigured).');
    }
    const isConfigured = parsedDays !== null;
    const upd = await dbQuery(
        `UPDATE data_retention_policies
         SET retention_days = $2,
             is_configured = $3,
             status = CASE WHEN $3 THEN 'active' ELSE 'unconfigured' END,
             legal_hold_enabled = COALESCE($4::boolean, legal_hold_enabled),
             updated_by = $5::uuid,
             updated_at = NOW()
         WHERE policy_key = $1
         RETURNING *`,
        [policyKey, parsedDays, isConfigured, typeof legalHoldEnabled === 'boolean' ? legalHoldEnabled : null, actor.userId]
    );
    if (!upd.rows.length) throw new NotFoundError('Retention policy');
    await logCriticalAudit({
        userId: actor.userId,
        userEmail: actor.email,
        userRole: actor.role,
        action: 'RETENTION_POLICY_UPDATED',
        entityType: 'data_retention_policy',
        entityId: upd.rows[0].id,
        sourceModule: 'compliance',
        severity: 'high',
        details: { policyKey, retentionDays: parsedDays, isConfigured },
        dbQuery
    });
    return { policy: upd.rows[0] };
}

export async function previewRetentionCleanup({ policyKey = null, dbQuery = defaultQuery } = {}) {
    const params = [];
    let sql = 'SELECT * FROM data_retention_policies';
    if (policyKey) {
        if (!RETENTION_TABLE_WHITELIST[policyKey]) throw new ValidationError('Unknown retention policy key.');
        params.push(policyKey);
        sql += ' WHERE policy_key = $1';
    }
    sql += ' ORDER BY policy_key ASC';
    const polRes = await dbQuery(sql, params);
    const previews = [];

    for (const pol of polRes.rows) {
        const meta = RETENTION_TABLE_WHITELIST[pol.policy_key];
        if (!meta) continue;
        if (!pol.is_configured || !pol.retention_days) {
            previews.push({
                policyKey: pol.policy_key,
                policyName: pol.policy_name,
                configured: false,
                status: 'unconfigured',
                retentionDays: null,
                eligibleCount: 0,
                protectedLegalHoldCount: 0,
                retainedCount: 0,
                note: 'No retention duration configured. Records are preserved until an authorized policy is set.'
            });
            continue;
        }
        const extra = meta.extraWhere ? `AND ${meta.extraWhere}` : '';
        const holdFilter = meta.supportsLegalHold ? 'AND legal_hold = FALSE' : '';
        const cntRes = await dbQuery(
            `SELECT
                 COUNT(*) FILTER (WHERE ${meta.dateCol} < NOW() - make_interval(days => $1::int) ${extra} ${holdFilter})::int AS eligible,
                 ${meta.supportsLegalHold ? `COUNT(*) FILTER (WHERE ${meta.dateCol} < NOW() - make_interval(days => $1::int) AND legal_hold = TRUE)::int` : '0'} AS held,
                 COUNT(*) FILTER (WHERE ${meta.dateCol} >= NOW() - make_interval(days => $1::int))::int AS retained
             FROM ${meta.table}`,
            [pol.retention_days]
        );
        const c = cntRes.rows[0] || {};
        previews.push({
            policyKey: pol.policy_key,
            policyName: pol.policy_name,
            configured: true,
            status: pol.status,
            retentionDays: pol.retention_days,
            eligibleCount: Number(c.eligible || 0),
            protectedLegalHoldCount: Number(c.held || 0),
            retainedCount: Number(c.retained || 0),
            note: 'Dry-run preview only; zero rows modified.'
        });
    }
    return { generatedAt: new Date().toISOString(), mode: 'dry_run_preview', previews };
}

/**
 * Approval-controlled cleanup execution.
 * Refuses unconfigured policies, missing explicit approval, or legal-hold records.
 */
export async function executeApprovedRetentionCleanup({
    policyKey,
    approved,
    confirmationText,
    actor
}) {
    const meta = RETENTION_TABLE_WHITELIST[policyKey];
    if (!meta) throw new ValidationError('Unknown retention policy key.');
    if (approved !== true || confirmationText !== 'APPROVE_CLEANUP') {
        throw new AppError(
            'Explicit administrator approval (approved=true and confirmationText="APPROVE_CLEANUP") is required.',
            403,
            'RETENTION_APPROVAL_REQUIRED'
        );
    }

    const client = await getClient();
    try {
        await client.query('BEGIN');
        const polRes = await client.query(
            'SELECT * FROM data_retention_policies WHERE policy_key = $1 FOR UPDATE',
            [policyKey]
        );
        const pol = polRes.rows[0];
        if (!pol || !pol.is_configured || !pol.retention_days) {
            throw new ValidationError('This retention policy is unconfigured; configure retention_days before executing cleanup.');
        }

        const extra = meta.extraWhere ? `AND ${meta.extraWhere}` : '';
        const holdFilter = meta.supportsLegalHold ? 'AND legal_hold = FALSE' : '';

        let protectedCount = 0;
        if (meta.supportsLegalHold) {
            const heldRes = await client.query(
                `SELECT COUNT(*)::int AS cnt FROM ${meta.table}
                 WHERE ${meta.dateCol} < NOW() - make_interval(days => $1::int) AND legal_hold = TRUE`,
                [pol.retention_days]
            );
            protectedCount = Number(heldRes.rows[0]?.cnt || 0);
        }

        // Batch-capped safe deletion (max 5000 rows per approved execution)
        const delRes = await client.query(
            `DELETE FROM ${meta.table}
             WHERE id IN (
                 SELECT id FROM ${meta.table}
                 WHERE ${meta.dateCol} < NOW() - make_interval(days => $1::int) ${extra} ${holdFilter}
                 ORDER BY ${meta.dateCol} ASC
                 LIMIT 5000
             )`,
            [pol.retention_days]
        );
        const deleted = Number(delRes.rowCount || 0);

        const runRes = await client.query(
            `INSERT INTO retention_cleanup_runs
                (policy_id, policy_key, mode, status, rows_eligible, rows_deleted, rows_protected_legal_hold,
                 approved_by, approval_confirmed, details)
             VALUES ($1, $2, 'execute', 'completed', $3, $4, $5, $6, TRUE, $7::jsonb)
             RETURNING *`,
            [pol.id, policyKey, deleted, deleted, protectedCount, actor.userId, JSON.stringify({ retentionDays: pol.retention_days })]
        );

        await client.query(
            `UPDATE data_retention_policies
             SET last_cleanup_at = NOW(), last_eligible_count = 0, updated_at = NOW()
             WHERE id = $1`,
            [pol.id]
        );

        await logCriticalAudit({
            client,
            userId: actor.userId,
            userEmail: actor.email,
            userRole: actor.role,
            action: 'RETENTION_EXECUTE',
            entityType: 'data_retention_policy',
            entityId: pol.id,
            sourceModule: 'compliance',
            severity: 'high',
            details: { policyKey, deleted, protectedLegalHold: protectedCount, retentionDays: pol.retention_days }
        });

        await client.query('COMMIT');
        return { run: runRes.rows[0] };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

export async function listRetentionHistory(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT r.*, u.email AS approved_by_email
         FROM retention_cleanup_runs r
         LEFT JOIN users u ON u.id = r.approved_by
         ORDER BY r.created_at DESC
         LIMIT 50`
    );
    return { history: res.rows };
}

// =========================================================
// Read-Only System, Worker, Queue Health & Maintenance History
// =========================================================

export async function getWorkersHealth(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT worker_id, queues, status, last_job_at, last_heartbeat_at, metadata
         FROM worker_heartbeats
         ORDER BY last_heartbeat_at DESC
         LIMIT 50`
    ).catch(() => ({ rows: [] }));
    return { workers: res.rows, checkedAt: new Date().toISOString() };
}

export async function getQueuesHealth(dbQuery = defaultQuery) {
    const liveQueue = await getManagedQueueHealth().catch((err) => ({ ok: false, error: err?.message || 'Queue unavailable' }));
    const pgJobsRes = await dbQuery(
        `SELECT queue_name, status, COUNT(*)::int AS count
         FROM background_jobs
         GROUP BY queue_name, status
         ORDER BY queue_name, status`
    ).catch(() => ({ rows: [] }));
    return { live: liveQueue, projectionBreakdown: pgJobsRes.rows, checkedAt: new Date().toISOString() };
}

export async function getMaintenanceHistory(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT id, task_name, status, rows_affected, duration_ms, details, ran_at
         FROM system_maintenance_runs
         ORDER BY ran_at DESC
         LIMIT 50`
    ).catch(() => ({ rows: [] }));
    return { runs: res.rows };
}

export async function getComplianceSystemHealth(dbQuery = defaultQuery) {
    const [dbLatency, redisHealth, queues, workers, migrationsRes, retentionRes] = await Promise.all([
        checkDatabaseLatency().catch((e) => ({ ok: false, error: e?.message })),
        checkRedisHealth().catch((e) => ({ ok: false, error: e?.message })),
        getQueuesHealth(dbQuery),
        getWorkersHealth(dbQuery),
        dbQuery('SELECT COUNT(*)::int AS count, MAX(name) AS latest FROM skillbridge_migrations').catch(() => ({ rows: [{ count: 0, latest: null }] })),
        listRetentionPolicies(dbQuery)
    ]);

    return {
        checkedAt: new Date().toISOString(),
        readOnly: true,
        postgres: { ...dbLatency, pool: getPoolStats() },
        redis: redisHealth,
        migrations: migrationsRes.rows[0] || { count: 0, latest: null },
        queues,
        workers,
        retentionConfiguredCount: (retentionRes.policies || []).filter((p) => p.is_configured).length,
        retentionTotalPolicies: (retentionRes.policies || []).length
    };
}

export async function recordWorkerHeartbeat({ workerId, queues = [], status = 'online', metadata = {}, dbQuery = defaultQuery }) {
    if (!workerId) return;
    await dbQuery(
        `INSERT INTO worker_heartbeats (worker_id, queues, status, last_heartbeat_at, metadata)
         VALUES ($1, $2::jsonb, $3, NOW(), $4::jsonb)
         ON CONFLICT (worker_id) DO UPDATE
             SET queues = EXCLUDED.queues,
                 status = EXCLUDED.status,
                 last_heartbeat_at = NOW(),
                 metadata = EXCLUDED.metadata`,
        [String(workerId).slice(0, 120), JSON.stringify(queues), status, JSON.stringify(metadata)]
    ).catch(() => {});
}
