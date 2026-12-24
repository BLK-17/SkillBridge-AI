/**
 * Centralized Audit Trail Service (Upgraded Module 7)
 *
 * Guarantees:
 * - Parameterized SQL queries only.
 * - Automatic redaction of passwords, JWTs, refresh tokens, webhook secrets,
 *   authorization headers, cookies, passcodes, and API keys.
 * - Consistent source_module, severity, status, request_id, target_user_id,
 *   and idempotency_key metadata.
 * - Transaction-aware `logCriticalAudit()` helper that propagates errors
 *   when audit persistence must commit atomically with a protected operation.
 * - Backwards compatible with existing `logAudit`, `auditMiddleware`, and `getAuditLogs`.
 */

import { query as defaultQuery } from './db.js';

const SENSITIVE_KEY_RE = /pass(word|code)?|secret|token|authorization|cookie|credential|api[-_]?key|private[-_]?note|jwt|refresh/i;
const VALID_SEVERITIES = new Set(['info', 'warning', 'high', 'critical']);
const VALID_STATUSES = new Set(['success', 'failure', 'denied']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeString(value) {
    return String(value)
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
        .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]')
        .replace(/sbwh_[A-Za-z0-9_-]+/g, '[REDACTED_SECRET]')
        .replace(/sbcal_[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]')
        .replace(/sha256=[0-9a-f]{24,}/gi, 'sha256=[REDACTED]')
        .slice(0, 1000);
}

/**
 * Recursively strips sensitive keys and secret-shaped strings from audit metadata.
 */
export function sanitizeAuditDetails(input, depth = 0) {
    if (input === null || input === undefined) return null;
    if (depth > 5) return '[TRUNCATED]';
    if (typeof input === 'string') return sanitizeString(input);
    if (typeof input === 'number' || typeof input === 'boolean') return input;
    if (input instanceof Date) return Number.isFinite(input.getTime()) ? input.toISOString() : null;
    if (Array.isArray(input)) {
        return input.slice(0, 40).map((item) => sanitizeAuditDetails(item, depth + 1));
    }
    if (typeof input === 'object') {
        const out = {};
        for (const [key, val] of Object.entries(input).slice(0, 50)) {
            if (SENSITIVE_KEY_RE.test(key)) {
                out[key] = '[REDACTED]';
                continue;
            }
            out[key] = sanitizeAuditDetails(val, depth + 1);
        }
        return out;
    }
    return sanitizeString(input);
}

export function inferSourceModule(entityType = '', action = '') {
    const et = String(entityType || '').toLowerCase();
    const act = String(action || '').toLowerCase();
    if (et.includes('session') || et.includes('auth') || act.includes('login') || act.includes('logout') || act.includes('token')) return 'auth';
    if (et.includes('user') || et.includes('faculty_account') || et.includes('role') || et.includes('college_verification')) return 'iam';
    if (et.includes('placement') || et.includes('drive') || et.includes('offer')) return 'placement';
    if (et.includes('interview')) return 'mock_interview';
    if (et.includes('evidence') || et.includes('packet') || et.includes('github')) return 'evidence';
    if (et.includes('faculty') || et.includes('annotation') || et.includes('remediation') || et.includes('office_hour')) return 'faculty';
    if (et.includes('cohort') || et.includes('drift') || et.includes('intervention')) return 'cohort_readiness';
    if (et.includes('webhook') || et.includes('calendar_feed') || et.includes('report')) return 'connectors';
    if (et.includes('retention') || et.includes('security_alert') || et.includes('audit') || et.includes('maintenance')) return 'compliance';
    return 'core';
}

function inferSeverity(action = '', status = 'success') {
    const act = String(action || '').toUpperCase();
    if (act.includes('SUSPEND') || act.includes('ROLE_CHANGE') || act.includes('RETENTION_EXECUTE') || act.includes('CRITICAL')) {
        return 'high';
    }
    if (status === 'failure' || status === 'denied' || act.includes('ROTATE') || act.includes('REVOKE') || act.includes('DELETE')) {
        return 'warning';
    }
    return 'info';
}

function cleanUuid(val) {
    return typeof val === 'string' && UUID_RE.test(val.trim()) ? val.trim() : null;
}

async function insertAuditRow(executor, params) {
    const action = String(params.action || 'UNKNOWN').trim().slice(0, 80);
    const entityType = String(params.entityType || 'system').trim().slice(0, 80);
    const status = VALID_STATUSES.has(String(params.status || 'success').toLowerCase())
        ? String(params.status || 'success').toLowerCase()
        : 'success';
    const severity = VALID_SEVERITIES.has(String(params.severity || '').toLowerCase())
        ? String(params.severity).toLowerCase()
        : inferSeverity(action, status);
    const sourceModule = String(params.sourceModule || inferSourceModule(entityType, action)).trim().slice(0, 60);
    const sanitized = sanitizeAuditDetails(params.details);
    const ip = params.ipAddress ? String(params.ipAddress).slice(0, 64) : null;
    const userAgent = params.userAgent ? sanitizeString(params.userAgent).slice(0, 300) : null;
    const requestId = params.requestId ? String(params.requestId).slice(0, 120) : null;
    const latencyMs = Number.isInteger(params.latencyMs) && params.latencyMs >= 0 ? params.latencyMs : null;
    const idempotencyKey = params.idempotencyKey ? String(params.idempotencyKey).slice(0, 160) : null;

    const sql = `
        INSERT INTO audit_log
            (user_id, user_email, user_role, action, entity_type, entity_id, details,
             ip_address, status, request_id, latency_ms, source_module, severity,
             target_user_id, user_agent, idempotency_key)
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
        RETURNING id
    `;
    const values = [
        cleanUuid(params.userId),
        params.userEmail ? String(params.userEmail).slice(0, 200) : null,
        params.userRole ? String(params.userRole).slice(0, 40) : null,
        action,
        entityType,
        params.entityId !== null && params.entityId !== undefined ? String(params.entityId).slice(0, 160) : null,
        sanitized !== null ? JSON.stringify(sanitized) : null,
        ip,
        status,
        requestId,
        latencyMs,
        sourceModule,
        severity,
        cleanUuid(params.targetUserId),
        userAgent,
        idempotencyKey
    ];
    return executor(sql, values);
}

/**
 * Standard non-blocking audit logger (never crashes main request on non-critical failures).
 */
export async function logAudit(params = {}) {
    try {
        const exec = typeof params.dbQuery === 'function' ? params.dbQuery : defaultQuery;
        await insertAuditRow(exec, params);
    } catch (err) {
        console.error('[AUDIT] Failed to log audit entry:', err?.message || err);
    }
}

/**
 * Transaction-aware critical audit logger.
 * Throws on persistence failure so security/authorization mutations never commit un-audited.
 */
export async function logCriticalAudit(params = {}) {
    const exec = typeof params.client?.query === 'function'
        ? (sql, values) => params.client.query(sql, values)
        : (typeof params.dbQuery === 'function' ? params.dbQuery : defaultQuery);
    return insertAuditRow(exec, { ...params, severity: params.severity || 'high' });
}

/**
 * Express middleware to attach request-scoped audit helper with request_id & user-agent propagation.
 */
export function auditMiddleware(action, entityType, sourceModule = null) {
    return (req, _res, next) => {
        req.audit = {
            action,
            entityType,
            sourceModule: sourceModule || inferSourceModule(entityType, action),
            log: async (entityId, details, overrides = {}) => {
                await logAudit({
                    userId: req.user?.userId || req.user?.id,
                    userEmail: req.user?.email,
                    userRole: req.user?.role,
                    action,
                    entityType,
                    entityId: entityId ? String(entityId) : null,
                    details,
                    sourceModule: sourceModule || inferSourceModule(entityType, action),
                    requestId: req.requestId || req.headers?.['x-request-id'] || null,
                    ipAddress: req.ip || req.socket?.remoteAddress,
                    userAgent: req.headers?.['user-agent'] || null,
                    ...overrides
                });
            }
        };
        next();
    };
}

/**
 * Backwards-compatible filtered audit reader.
 */
export async function getAuditLogs({ action, entityType, userId, limit = 100, offset = 0 } = {}, dbQuery = defaultQuery) {
    let sql = `SELECT id, user_id, user_email, user_role, target_user_id, action, entity_type, entity_id,
                      source_module, severity, status, request_id, latency_ms, legal_hold,
                      details, ip_address, user_agent, created_at
               FROM audit_log WHERE 1=1`;
    const params = [];
    let paramIndex = 1;

    if (action) {
        sql += ` AND action = $${paramIndex++}`;
        params.push(action);
    }
    if (entityType) {
        sql += ` AND entity_type = $${paramIndex++}`;
        params.push(entityType);
    }
    if (userId) {
        sql += ` AND user_id = $${paramIndex++}`;
        params.push(userId);
    }

    sql += ` ORDER BY created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(Math.max(1, Math.min(200, Number(limit) || 100)), Math.max(0, Number(offset) || 0));

    const result = await dbQuery(sql, params);
    return result.rows;
}
