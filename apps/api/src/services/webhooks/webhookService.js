import crypto from 'node:crypto';
import { query as defaultQuery } from '../db.js';
import { enqueueManagedJob, getQueueBackend } from '../jobQueue.js';
import { QUEUE_NAMES } from '../queue/queues.js';
import {
    AppError,
    NotFoundError,
    ValidationError
} from '../../middleware/errorHandler.js';
import {
    decryptWebhookSecret,
    encryptWebhookSecret,
    generateWebhookSecret,
    hashWebhookSecret,
    safeWebhookPost,
    signWebhookPayload,
    validateWebhookUrl
} from './webhookSecurity.js';

export const WEBHOOK_EVENTS = Object.freeze([
    'drive.created',
    'candidate.shortlisted',
    'offer.accepted',
    'drift.alert_raised'
]);

export const WEBHOOK_EVENT_VERSION = '1.0';
export const WEBHOOK_JOB_TYPE = 'outbound_webhook_delivery';

// Attempt 1 immediate, 2: +1m, 3: +5m, 4: +15m, 5: +1h
export const RETRY_DELAYS_MS = Object.freeze([
    0,
    60 * 1000,
    5 * 60 * 1000,
    15 * 60 * 1000,
    60 * 60 * 1000
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(v) {
    return typeof v === 'string' && UUID_REGEX.test(v.trim());
}

function sanitizeErrorMessage(raw) {
    return String(raw || 'Delivery failed')
        .replace(/sbwh_[A-Za-z0-9_-]+/g, '[REDACTED]')
        .replace(/sha256=[0-9a-f]+/gi, 'sha256=[REDACTED]')
        .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
        .slice(0, 300);
}

function normalizeEvents(raw) {
    if (!Array.isArray(raw) || raw.length === 0) {
        return [...WEBHOOK_EVENTS];
    }
    const valid = [...new Set(raw.map((e) => String(e || '').trim()).filter((e) => WEBHOOK_EVENTS.includes(e)))];
    if (!valid.length) {
        throw new ValidationError(`Select at least one supported event: ${WEBHOOK_EVENTS.join(', ')}.`);
    }
    return valid;
}

function redactEndpoint(row) {
    if (!row) return null;
    const { secret_hash: _sh, secret_encrypted: _se, ...safe } = row;
    return safe;
}

function redactDelivery(row) {
    if (!row) return null;
    return {
        ...row,
        error_message: row.error_message ? sanitizeErrorMessage(row.error_message) : null,
        response_excerpt: row.response_excerpt ? sanitizeErrorMessage(row.response_excerpt) : null
    };
}

export async function createWebhookEndpoint({ ownerUserId, payload = {}, dbQuery = defaultQuery, allowLocalHttp }) {
    const name = String(payload.name || '').trim();
    if (!name) throw new ValidationError('Webhook name is required.');
    await validateWebhookUrl(payload.url, { allowLocalHttp });
    const events = normalizeEvents(payload.events);
    const maxRetries = payload.maxRetries !== undefined
        ? Math.max(1, Math.min(10, Number.parseInt(payload.maxRetries, 10) || 5))
        : 5;
    const timeoutMs = payload.timeoutMs !== undefined
        ? Math.max(1000, Math.min(30000, Number.parseInt(payload.timeoutMs, 10) || 10000))
        : 10000;

    const plainSecret = generateWebhookSecret();
    const secretHash = hashWebhookSecret(plainSecret);
    const secretEncrypted = encryptWebhookSecret(plainSecret);
    const secretPrefix = plainSecret.slice(0, 10);

    const res = await dbQuery(
        `INSERT INTO webhook_endpoints
            (owner_user_id, name, url, secret_hash, secret_encrypted, secret_prefix,
             events, is_active, max_retries, timeout_ms, last_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::text[], TRUE, $8, $9, 'never')
         RETURNING *`,
        [ownerUserId, name.slice(0, 120), String(payload.url).trim(), secretHash, secretEncrypted, secretPrefix, events, maxRetries, timeoutMs]
    );

    return {
        endpoint: redactEndpoint(res.rows[0]),
        // Returned strictly ONCE at creation time
        signingSecret: plainSecret
    };
}

export async function listWebhookEndpoints(ownerUserId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT we.*,
                (SELECT COUNT(*)::int FROM webhook_deliveries wd WHERE wd.endpoint_id = we.id) AS total_deliveries,
                (SELECT COUNT(*)::int FROM webhook_deliveries wd WHERE wd.endpoint_id = we.id AND wd.status = 'delivered') AS delivered_count,
                (SELECT COUNT(*)::int FROM webhook_deliveries wd WHERE wd.endpoint_id = we.id AND wd.status IN ('failed', 'dead_letter')) AS failed_count
         FROM webhook_endpoints we
         WHERE we.owner_user_id = $1
         ORDER BY we.created_at DESC`,
        [ownerUserId]
    );
    return { endpoints: res.rows.map(redactEndpoint) };
}

export async function getWebhookEndpoint(ownerUserId, endpointId, dbQuery = defaultQuery) {
    if (!isUuid(endpointId)) throw new ValidationError('Invalid webhook endpoint ID.');
    const res = await dbQuery(
        'SELECT * FROM webhook_endpoints WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
        [endpointId, ownerUserId]
    );
    if (!res.rows.length) throw new NotFoundError('Webhook endpoint');
    return redactEndpoint(res.rows[0]);
}

export async function updateWebhookEndpoint({ ownerUserId, endpointId, payload = {}, dbQuery = defaultQuery, allowLocalHttp }) {
    if (!isUuid(endpointId)) throw new ValidationError('Invalid webhook endpoint ID.');
    const existingRes = await dbQuery(
        'SELECT * FROM webhook_endpoints WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
        [endpointId, ownerUserId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Webhook endpoint');

    let nextUrl = existing.url;
    if (payload.url !== undefined && String(payload.url).trim() !== existing.url) {
        await validateWebhookUrl(payload.url, { allowLocalHttp });
        nextUrl = String(payload.url).trim();
    }
    const nextName = payload.name !== undefined ? String(payload.name).trim().slice(0, 120) : existing.name;
    if (!nextName) throw new ValidationError('Webhook name cannot be empty.');
    const nextEvents = payload.events !== undefined ? normalizeEvents(payload.events) : existing.events;
    const nextActive = payload.isActive !== undefined ? Boolean(payload.isActive) : existing.is_active;
    const nextRetries = payload.maxRetries !== undefined
        ? Math.max(1, Math.min(10, Number.parseInt(payload.maxRetries, 10) || existing.max_retries))
        : existing.max_retries;
    const nextTimeout = payload.timeoutMs !== undefined
        ? Math.max(1000, Math.min(30000, Number.parseInt(payload.timeoutMs, 10) || existing.timeout_ms))
        : existing.timeout_ms;
    const nextLastStatus = !nextActive ? 'paused' : (existing.last_status === 'paused' ? 'never' : existing.last_status);

    const upd = await dbQuery(
        `UPDATE webhook_endpoints
         SET name = $2, url = $3, events = $4::text[], is_active = $5,
             max_retries = $6, timeout_ms = $7, last_status = $8, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [endpointId, nextName, nextUrl, nextEvents, nextActive, nextRetries, nextTimeout, nextLastStatus]
    );
    return { endpoint: redactEndpoint(upd.rows[0]) };
}

export async function deleteWebhookEndpoint(ownerUserId, endpointId, dbQuery = defaultQuery) {
    if (!isUuid(endpointId)) throw new ValidationError('Invalid webhook endpoint ID.');
    const res = await dbQuery(
        'DELETE FROM webhook_endpoints WHERE id = $1 AND owner_user_id = $2 RETURNING id',
        [endpointId, ownerUserId]
    );
    if (!res.rows.length) throw new NotFoundError('Webhook endpoint');
    return { deleted: true, id: endpointId };
}

export async function rotateWebhookSecret(ownerUserId, endpointId, dbQuery = defaultQuery) {
    if (!isUuid(endpointId)) throw new ValidationError('Invalid webhook endpoint ID.');
    const plainSecret = generateWebhookSecret();
    const secretHash = hashWebhookSecret(plainSecret);
    const secretEncrypted = encryptWebhookSecret(plainSecret);
    const secretPrefix = plainSecret.slice(0, 10);

    const res = await dbQuery(
        `UPDATE webhook_endpoints
         SET secret_hash = $3, secret_encrypted = $4, secret_prefix = $5,
             secret_rotated_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND owner_user_id = $2
         RETURNING *`,
        [endpointId, ownerUserId, secretHash, secretEncrypted, secretPrefix]
    );
    if (!res.rows.length) throw new NotFoundError('Webhook endpoint');
    return {
        endpoint: redactEndpoint(res.rows[0]),
        signingSecret: plainSecret
    };
}

export function buildEventEnvelope({ eventId, eventType, ownerUserId, resourceRef = null, data = {} }) {
    return {
        eventId: eventId || `evt_${crypto.randomUUID()}`,
        eventType,
        eventVersion: WEBHOOK_EVENT_VERSION,
        createdAt: new Date().toISOString(),
        organizationRef: ownerUserId,
        resourceRef,
        data
    };
}

/**
 * Executes a single SSRF-safe signed webhook delivery attempt and records retry/DLQ state.
 */
export async function attemptWebhookDelivery({
    deliveryId,
    dbQuery = defaultQuery,
    allowLocalHttp,
    lookupFn,
    httpPostFn = safeWebhookPost
}) {
    const res = await dbQuery(
        `SELECT wd.*, we.url, we.secret_encrypted, we.is_active, we.max_retries, we.timeout_ms
         FROM webhook_deliveries wd
         INNER JOIN webhook_endpoints we ON we.id = wd.endpoint_id
         WHERE wd.id = $1
         LIMIT 1`,
        [deliveryId]
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError('Webhook delivery');
    if (row.status === 'delivered') {
        return { delivery: redactDelivery(row), skipped: true };
    }
    if (!row.is_active) {
        const upd = await dbQuery(
            `UPDATE webhook_deliveries SET status = 'cancelled', error_message = 'Endpoint paused', updated_at = NOW() WHERE id = $1 RETURNING *`,
            [deliveryId]
        );
        return { delivery: redactDelivery(upd.rows[0]), skipped: true };
    }

    const attemptNumber = Number(row.attempt_count || 0) + 1;
    const timestamp = Math.floor(Date.now() / 1000);
    const rawBody = JSON.stringify(row.payload || {});

    let secret;
    try {
        secret = decryptWebhookSecret(row.secret_encrypted);
    } catch (err) {
        const msg = sanitizeErrorMessage(err?.message || 'Secret decryption failed');
        const upd = await dbQuery(
            `UPDATE webhook_deliveries SET attempt_count = $2, status = 'dead_letter', error_message = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
            [deliveryId, attemptNumber, msg]
        );
        return { delivery: redactDelivery(upd.rows[0]), delivered: false };
    }

    const signature = signWebhookPayload({ secret, timestamp, rawBody });
    const headers = {
        'Content-Type': 'application/json',
        'X-SkillBridge-Event': row.event_type,
        'X-SkillBridge-Event-Id': row.event_id || deliveryId,
        'X-SkillBridge-Timestamp': String(timestamp),
        'X-SkillBridge-Signature': signature
    };

    let outcome;
    try {
        outcome = await httpPostFn({
            url: row.url,
            rawBody,
            headers,
            timeoutMs: row.timeout_ms || 10000,
            allowLocalHttp,
            lookupFn
        });
    } catch (err) {
        outcome = {
            ok: false,
            statusCode: null,
            durationMs: null,
            responseExcerpt: null,
            errorMessage: sanitizeErrorMessage(err?.message || 'Network delivery error')
        };
    }

    if (outcome.ok) {
        const upd = await dbQuery(
            `UPDATE webhook_deliveries
             SET attempt_count = $2, http_status = $3, response_excerpt = $4,
                 request_timestamp = $5, duration_ms = $6, error_message = NULL,
                 status = 'delivered', next_retry_at = NULL, delivered_at = NOW(), updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [deliveryId, attemptNumber, outcome.statusCode, outcome.responseExcerpt || null, timestamp, outcome.durationMs]
        );
        await dbQuery(
            `UPDATE webhook_endpoints
             SET last_triggered_at = NOW(), last_status = 'success', last_error = NULL,
                 success_count = success_count + 1, updated_at = NOW()
             WHERE id = $1`,
            [row.endpoint_id]
        );
        return { delivery: redactDelivery(upd.rows[0]), delivered: true };
    }

    const maxRetries = Number(row.max_retries || 5);
    const exhausted = attemptNumber >= maxRetries;
    const delayMs = RETRY_DELAYS_MS[Math.min(attemptNumber, RETRY_DELAYS_MS.length - 1)] || 3600000;
    const nextRetryAt = exhausted ? null : new Date(Date.now() + delayMs).toISOString();
    const nextStatus = exhausted ? 'dead_letter' : 'retrying';
    const cleanErr = sanitizeErrorMessage(outcome.errorMessage || `HTTP ${outcome.statusCode || 'error'}`);

    const upd = await dbQuery(
        `UPDATE webhook_deliveries
         SET attempt_count = $2, http_status = $3, response_excerpt = $4,
             request_timestamp = $5, duration_ms = $6, error_message = $7,
             status = $8, next_retry_at = $9, updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            deliveryId,
            attemptNumber,
            outcome.statusCode,
            outcome.responseExcerpt ? sanitizeErrorMessage(outcome.responseExcerpt) : null,
            timestamp,
            outcome.durationMs,
            cleanErr,
            nextStatus,
            nextRetryAt
        ]
    );
    await dbQuery(
        `UPDATE webhook_endpoints
         SET last_triggered_at = NOW(), last_status = 'failed', last_error = $2,
             failure_count = failure_count + 1, updated_at = NOW()
         WHERE id = $1`,
        [row.endpoint_id, cleanErr]
    );

    if (!exhausted && getQueueBackend() === 'bullmq') {
        await enqueueManagedJob({
            queueName: QUEUE_NAMES.WEBHOOKS_OUTBOUND,
            jobType: WEBHOOK_JOB_TYPE,
            userId: row.owner_user_id,
            entityType: 'webhook_delivery',
            entityId: deliveryId,
            delayMs,
            idempotencyKey: `wh-${deliveryId}-try-${attemptNumber + 1}`,
            payload: { deliveryId }
        }).catch(() => {});
    }

    return { delivery: redactDelivery(upd.rows[0]), delivered: false, exhausted, nextRetryAt };
}

/**
 * Records durable delivery rows for matching subscribed active endpoints (idempotent per endpoint+eventId).
 */
export async function emitWebhookEvent({
    ownerUserId,
    eventType,
    data = {},
    resourceRef = null,
    eventId = null,
    deliverNow = false,
    dbQuery = defaultQuery,
    allowLocalHttp,
    lookupFn,
    httpPostFn
}) {
    if (!ownerUserId || !WEBHOOK_EVENTS.includes(eventType)) return { created: 0, deliveries: [] };

    const epRes = await dbQuery(
        `SELECT id, events, max_retries
         FROM webhook_endpoints
         WHERE owner_user_id = $1 AND is_active = TRUE AND $2 = ANY(events)`,
        [ownerUserId, eventType]
    );
    if (!epRes.rows.length) return { created: 0, deliveries: [] };

    const envelope = buildEventEnvelope({ eventId, eventType, ownerUserId, resourceRef, data });
    const deliveries = [];

    for (const ep of epRes.rows) {
        const ins = await dbQuery(
            `INSERT INTO webhook_deliveries
                (endpoint_id, owner_user_id, event_id, event_type, event_version, payload, status, attempt_count)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'pending', 0)
             ON CONFLICT (endpoint_id, event_id) WHERE event_id IS NOT NULL DO NOTHING
             RETURNING *`,
            [ep.id, ownerUserId, envelope.eventId, eventType, WEBHOOK_EVENT_VERSION, JSON.stringify(envelope)]
        );
        if (!ins.rows.length) continue;
        const row = ins.rows[0];
        deliveries.push(row);

        if (deliverNow) {
            await attemptWebhookDelivery({ deliveryId: row.id, dbQuery, allowLocalHttp, lookupFn, httpPostFn });
        } else if (getQueueBackend() === 'bullmq') {
            const job = await enqueueManagedJob({
                queueName: QUEUE_NAMES.WEBHOOKS_OUTBOUND,
                jobType: WEBHOOK_JOB_TYPE,
                userId: ownerUserId,
                entityType: 'webhook_delivery',
                entityId: row.id,
                maxAttempts: ep.max_retries || 5,
                idempotencyKey: `wh-${row.id}`,
                payload: { deliveryId: row.id }
            }).catch(() => null);
            if (job?.id) {
                await dbQuery('UPDATE webhook_deliveries SET background_job_id = $2 WHERE id = $1', [row.id, job.id]).catch(() => {});
            }
        }
    }

    return { created: deliveries.length, eventId: envelope.eventId, deliveries: deliveries.map(redactDelivery) };
}

/**
 * Non-blocking fire-and-forget emitter so domain transactions never fail on external webhooks.
 */
export function emitWebhookEventSafe(params) {
    setImmediate(() => {
        emitWebhookEvent(params).catch((err) => {
            console.warn('[WEBHOOK_EMIT] Non-blocking dispatch failed:', sanitizeErrorMessage(err?.message || err));
        });
    });
}

export async function sendTestWebhookDelivery({ ownerUserId, endpointId, dbQuery = defaultQuery, allowLocalHttp, lookupFn, httpPostFn }) {
    if (!isUuid(endpointId)) throw new ValidationError('Invalid webhook endpoint ID.');
    const epRes = await dbQuery(
        'SELECT * FROM webhook_endpoints WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
        [endpointId, ownerUserId]
    );
    if (!epRes.rows.length) throw new NotFoundError('Webhook endpoint');

    const envelope = buildEventEnvelope({
        eventType: 'webhook.test',
        ownerUserId,
        resourceRef: { type: 'webhook_endpoint', id: endpointId },
        data: { message: 'SkillBridge AI webhook connectivity test.', ping: true }
    });
    const ins = await dbQuery(
        `INSERT INTO webhook_deliveries
            (endpoint_id, owner_user_id, event_id, event_type, event_version, payload, status, attempt_count)
         VALUES ($1, $2, $3, 'webhook.test', $4, $5::jsonb, 'pending', 0)
         RETURNING *`,
        [endpointId, ownerUserId, envelope.eventId, WEBHOOK_EVENT_VERSION, JSON.stringify(envelope)]
    );
    return attemptWebhookDelivery({ deliveryId: ins.rows[0].id, dbQuery, allowLocalHttp, lookupFn, httpPostFn });
}

export async function listWebhookDeliveries({ ownerUserId, endpointId = null, filters = {}, dbQuery = defaultQuery }) {
    const params = [ownerUserId];
    const where = ['we.owner_user_id = $1'];
    if (endpointId) {
        if (!isUuid(endpointId)) throw new ValidationError('Invalid endpoint ID.');
        params.push(endpointId);
        where.push(`wd.endpoint_id = $${params.length}`);
    }
    if (filters.eventType) {
        params.push(String(filters.eventType));
        where.push(`wd.event_type = $${params.length}`);
    }
    if (filters.status && ['pending', 'retrying', 'delivered', 'failed', 'dead_letter', 'cancelled'].includes(filters.status)) {
        params.push(filters.status);
        where.push(`wd.status = $${params.length}`);
    }
    if (filters.fromDate) {
        params.push(new Date(filters.fromDate).toISOString());
        where.push(`wd.created_at >= $${params.length}`);
    }
    if (filters.toDate) {
        params.push(new Date(filters.toDate).toISOString());
        where.push(`wd.created_at <= $${params.length}`);
    }

    const whereSql = where.join(' AND ');
    const listRes = await dbQuery(
        `SELECT wd.*, we.name AS endpoint_name, we.url AS endpoint_url
         FROM webhook_deliveries wd
         INNER JOIN webhook_endpoints we ON we.id = wd.endpoint_id
         WHERE ${whereSql}
         ORDER BY wd.created_at DESC
         LIMIT 100`,
        params
    );

    const statsRes = await dbQuery(
        `SELECT
             COUNT(*)::int AS total_events,
             COUNT(*) FILTER (WHERE wd.status = 'delivered')::int AS delivered,
             COUNT(*) FILTER (WHERE wd.status IN ('pending'))::int AS pending,
             COUNT(*) FILTER (WHERE wd.status = 'retrying')::int AS retrying,
             COUNT(*) FILTER (WHERE wd.status = 'failed')::int AS failed,
             COUNT(*) FILTER (WHERE wd.status = 'dead_letter')::int AS dead_letter,
             COALESCE(SUM(wd.attempt_count), 0)::int AS total_attempts
         FROM webhook_deliveries wd
         INNER JOIN webhook_endpoints we ON we.id = wd.endpoint_id
         WHERE ${whereSql}`,
        params
    );
    const st = statsRes.rows[0] || {};
    const total = Number(st.total_events || 0);
    const delivered = Number(st.delivered || 0);

    return {
        stats: {
            totalEvents: total,
            delivered,
            pending: Number(st.pending || 0),
            retrying: Number(st.retrying || 0),
            failed: Number(st.failed || 0),
            deadLetter: Number(st.dead_letter || 0),
            totalAttempts: Number(st.total_attempts || 0),
            successRatePct: total > 0 ? Math.round((delivered / total) * 1000) / 10 : null
        },
        deliveries: listRes.rows.map(redactDelivery)
    };
}

export async function retryWebhookDelivery({ ownerUserId, deliveryId, dbQuery = defaultQuery, allowLocalHttp, lookupFn, httpPostFn }) {
    if (!isUuid(deliveryId)) throw new ValidationError('Invalid delivery ID.');
    const res = await dbQuery(
        `SELECT wd.* FROM webhook_deliveries wd
         INNER JOIN webhook_endpoints we ON we.id = wd.endpoint_id
         WHERE wd.id = $1 AND we.owner_user_id = $2
         LIMIT 1`,
        [deliveryId, ownerUserId]
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError('Webhook delivery');
    if (!['failed', 'dead_letter', 'retrying', 'pending'].includes(row.status)) {
        throw new AppError('Only failed, retrying, pending, or dead-letter deliveries can be retried.', 409, 'INVALID_DELIVERY_STATE');
    }

    await dbQuery(
        `UPDATE webhook_deliveries
         SET status = 'pending', manual_retry_count = manual_retry_count + 1, next_retry_at = NULL, updated_at = NOW()
         WHERE id = $1`,
        [deliveryId]
    );
    return attemptWebhookDelivery({ deliveryId, dbQuery, allowLocalHttp, lookupFn, httpPostFn });
}

export function registerWebhookDeliveryProcessor(manager) {
    manager.registerJobProcessor(
        WEBHOOK_JOB_TYPE,
        async (payload) => attemptWebhookDelivery({ deliveryId: payload?.deliveryId }),
        { queueName: QUEUE_NAMES.WEBHOOKS_OUTBOUND }
    );
}
