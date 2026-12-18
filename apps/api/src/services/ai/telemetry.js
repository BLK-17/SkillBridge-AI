import { query as dbQuery } from '../db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = new Set(['success', 'failed', 'stream_success', 'stream_failed', 'aborted']);
const SENSITIVE_META_KEYS = /api[-_]?key|secret|token|password|authorization|cookie|credential|prompt|content|message/i;
const MAX_MEMORY_ENTRIES = 500;

const memoryBuffer = [];
let customQueryFn = null;
let loggedMissingTableWarning = false;

export function setTelemetryQueryFn(fn) {
    customQueryFn = typeof fn === 'function' ? fn : null;
}

export function resetTelemetryBuffer() {
    memoryBuffer.length = 0;
    loggedMissingTableWarning = false;
}

function shouldUseDatabase(options = {}) {
    if (typeof options.queryFn === 'function' || customQueryFn) return true;
    if (process.env.AI_TELEMETRY_ALLOW_DB === 'true') return true;
    if (process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === 'test') return false;
    return true;
}

function activeQueryFn(options = {}) {
    return options.queryFn || customQueryFn || dbQuery;
}

function sanitizeMetadata(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
    const safe = {};
    for (const [key, value] of Object.entries(meta)) {
        if (SENSITIVE_META_KEYS.test(key)) continue;
        if (value === undefined) continue;
        if (typeof value === 'string') {
            safe[key] = value.slice(0, 120);
        } else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
            safe[key] = value;
        }
    }
    return safe;
}

export function sanitizeTelemetryEntry(entry = {}) {
    const userIdRaw = entry.userId ? String(entry.userId).trim() : '';
    const userId = UUID_REGEX.test(userIdRaw) ? userIdRaw : null;
    const provider = String(entry.provider || 'unknown').trim().slice(0, 64) || 'unknown';
    const model = String(entry.model || 'unknown').trim().slice(0, 160) || 'unknown';
    const taskType = String(entry.taskType || 'general').trim().toLowerCase().slice(0, 64) || 'general';
    const promptTokens = Math.max(0, Math.round(Number(entry.promptTokens) || 0));
    const completionTokens = Math.max(0, Math.round(Number(entry.completionTokens) || 0));
    const totalTokens = Math.max(
        0,
        Math.round(Number(entry.totalTokens) || (promptTokens + completionTokens))
    );
    const latencyMs = Math.max(0, Math.round(Number(entry.latencyMs) || 0));
    const rawStatus = String(entry.status || 'success').trim().toLowerCase();
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : 'success';
    const errorCategory = entry.errorCategory ? String(entry.errorCategory).trim().slice(0, 64) : null;
    const qualityScore = Number.isFinite(Number(entry.qualityScore))
        ? Math.max(0, Math.min(100, Math.round(Number(entry.qualityScore))))
        : null;
    const streamed = Boolean(entry.streamed);
    const failoverUsed = Boolean(entry.failoverUsed);
    const requestId = entry.requestId ? String(entry.requestId).trim().slice(0, 80) : null;
    const metadata = sanitizeMetadata(entry.metadata);
    const createdAt = entry.createdAt ? new Date(entry.createdAt) : new Date();

    return {
        userId,
        provider,
        model,
        taskType,
        promptTokens,
        completionTokens,
        totalTokens,
        latencyMs,
        status,
        errorCategory,
        qualityScore,
        streamed,
        failoverUsed,
        requestId,
        metadata,
        createdAt: Number.isNaN(createdAt.getTime()) ? new Date().toISOString() : createdAt.toISOString()
    };
}

export async function recordAiUsage(entry = {}, options = {}) {
    const sanitized = sanitizeTelemetryEntry(entry);

    memoryBuffer.push(sanitized);
    if (memoryBuffer.length > MAX_MEMORY_ENTRIES) {
        memoryBuffer.splice(0, memoryBuffer.length - MAX_MEMORY_ENTRIES);
    }

    if (!shouldUseDatabase(options)) {
        return { recorded: true, persisted: false, reason: 'memory_only_test_mode', entry: sanitized };
    }

    try {
        const execQuery = activeQueryFn(options);
        const result = await execQuery(
            `INSERT INTO ai_usage_logs (
                user_id, provider, model, task_type,
                prompt_tokens, completion_tokens, total_tokens,
                latency_ms, status, error_category, quality_score,
                streamed, failover_used, request_id, metadata
            ) VALUES (
                $1, $2, $3, $4,
                $5, $6, $7,
                $8, $9, $10, $11,
                $12, $13, $14, $15::jsonb
            )
            RETURNING id, created_at`,
            [
                sanitized.userId,
                sanitized.provider,
                sanitized.model,
                sanitized.taskType,
                sanitized.promptTokens,
                sanitized.completionTokens,
                sanitized.totalTokens,
                sanitized.latencyMs,
                sanitized.status,
                sanitized.errorCategory,
                sanitized.qualityScore,
                sanitized.streamed,
                sanitized.failoverUsed,
                sanitized.requestId,
                JSON.stringify(sanitized.metadata)
            ]
        );
        return {
            recorded: true,
            persisted: true,
            id: result?.rows?.[0]?.id || null,
            createdAt: result?.rows?.[0]?.created_at || sanitized.createdAt,
            entry: sanitized
        };
    } catch (error) {
        if (!loggedMissingTableWarning) {
            loggedMissingTableWarning = true;
            console.warn('[AI Telemetry] Fail-open DB write skipped:', error?.code || error?.message || 'unknown');
        }
        return {
            recorded: true,
            persisted: false,
            reason: error?.code || 'db_unavailable',
            entry: sanitized
        };
    }
}

function summarizeFromMemory({ userId = null, days = 30, provider = null, taskType = null } = {}) {
    const cutoffMs = Date.now() - days * 86400000;
    const filtered = memoryBuffer.filter((item) => {
        const ts = Date.parse(item.createdAt);
        if (Number.isFinite(ts) && ts < cutoffMs) return false;
        if (userId && item.userId !== userId) return false;
        if (provider && item.provider.toLowerCase() !== String(provider).toLowerCase()) return false;
        if (taskType && item.taskType.toLowerCase() !== String(taskType).toLowerCase()) return false;
        return true;
    });

    const providerMap = new Map();
    const taskMap = new Map();
    const dailyMap = new Map();

    let successfulRequests = 0;
    let failedRequests = 0;
    let streamedRequests = 0;
    let failoverCount = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let latencySum = 0;
    let qualitySum = 0;
    let qualityCount = 0;

    for (const item of filtered) {
        const isSuccess = item.status === 'success' || item.status === 'stream_success';
        if (isSuccess) successfulRequests += 1;
        else failedRequests += 1;
        if (item.streamed) streamedRequests += 1;
        if (item.failoverUsed) failoverCount += 1;

        promptTokens += item.promptTokens;
        completionTokens += item.completionTokens;
        totalTokens += item.totalTokens;
        latencySum += item.latencyMs;
        if (item.qualityScore != null) {
            qualitySum += item.qualityScore;
            qualityCount += 1;
        }

        // Provider aggregation
        const pKey = item.provider;
        if (!providerMap.has(pKey)) {
            providerMap.set(pKey, {
                provider: pKey,
                requests: 0,
                successCount: 0,
                failureCount: 0,
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                latencySum: 0,
                qualitySum: 0,
                qualityCount: 0
            });
        }
        const pAgg = providerMap.get(pKey);
        pAgg.requests += 1;
        if (isSuccess) pAgg.successCount += 1;
        else pAgg.failureCount += 1;
        pAgg.promptTokens += item.promptTokens;
        pAgg.completionTokens += item.completionTokens;
        pAgg.totalTokens += item.totalTokens;
        pAgg.latencySum += item.latencyMs;
        if (item.qualityScore != null) {
            pAgg.qualitySum += item.qualityScore;
            pAgg.qualityCount += 1;
        }

        // Task type aggregation
        const tKey = item.taskType;
        if (!taskMap.has(tKey)) {
            taskMap.set(tKey, {
                taskType: tKey,
                requests: 0,
                totalTokens: 0,
                latencySum: 0
            });
        }
        const tAgg = taskMap.get(tKey);
        tAgg.requests += 1;
        tAgg.totalTokens += item.totalTokens;
        tAgg.latencySum += item.latencyMs;

        // Daily aggregation
        const dateKey = String(item.createdAt).slice(0, 10);
        if (!dailyMap.has(dateKey)) {
            dailyMap.set(dateKey, {
                date: dateKey,
                requests: 0,
                successCount: 0,
                failedCount: 0,
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                latencySum: 0
            });
        }
        const dAgg = dailyMap.get(dateKey);
        dAgg.requests += 1;
        if (isSuccess) dAgg.successCount += 1;
        else dAgg.failedCount += 1;
        dAgg.promptTokens += item.promptTokens;
        dAgg.completionTokens += item.completionTokens;
        dAgg.totalTokens += item.totalTokens;
        dAgg.latencySum += item.latencyMs;
    }

    return {
        source: 'memory',
        windowDays: days,
        totals: {
            totalRequests: filtered.length,
            successfulRequests,
            failedRequests,
            streamedRequests,
            failoverCount,
            promptTokens,
            completionTokens,
            totalTokens,
            avgLatencyMs: filtered.length ? Math.round(latencySum / filtered.length) : 0,
            avgQualityScore: qualityCount ? Math.round(qualitySum / qualityCount) : null
        },
        byProvider: [...providerMap.values()]
            .map((p) => ({
                provider: p.provider,
                requests: p.requests,
                successCount: p.successCount,
                failureCount: p.failureCount,
                promptTokens: p.promptTokens,
                completionTokens: p.completionTokens,
                totalTokens: p.totalTokens,
                avgLatencyMs: p.requests ? Math.round(p.latencySum / p.requests) : 0,
                avgQualityScore: p.qualityCount ? Math.round(p.qualitySum / p.qualityCount) : null
            }))
            .sort((a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests),
        byTaskType: [...taskMap.values()]
            .map((t) => ({
                taskType: t.taskType,
                requests: t.requests,
                totalTokens: t.totalTokens,
                avgLatencyMs: t.requests ? Math.round(t.latencySum / t.requests) : 0
            }))
            .sort((a, b) => b.requests - a.requests),
        daily: [...dailyMap.values()]
            .map((d) => ({
                date: d.date,
                requests: d.requests,
                successCount: d.successCount,
                failedCount: d.failedCount,
                promptTokens: d.promptTokens,
                completionTokens: d.completionTokens,
                totalTokens: d.totalTokens,
                avgLatencyMs: d.requests ? Math.round(d.latencySum / d.requests) : 0
            }))
            .sort((a, b) => a.date.localeCompare(b.date))
    };
}

export async function getAiUsageSummary(options = {}) {
    const days = Math.max(1, Math.min(365, Math.round(Number(options.days) || 30)));
    const userId = options.userId && UUID_REGEX.test(String(options.userId)) ? String(options.userId) : null;
    const provider = options.provider ? String(options.provider).trim() : null;
    const taskType = options.taskType ? String(options.taskType).trim().toLowerCase() : null;

    if (!shouldUseDatabase(options)) {
        return summarizeFromMemory({ userId, days, provider, taskType });
    }

    const execQuery = activeQueryFn(options);
    const params = [days];
    const conditions = [`created_at >= NOW() - ($1::int * INTERVAL '1 day')`];

    if (userId) {
        params.push(userId);
        conditions.push(`user_id = $${params.length}`);
    }
    if (provider) {
        params.push(provider);
        conditions.push(`LOWER(provider) = LOWER($${params.length})`);
    }
    if (taskType) {
        params.push(taskType);
        conditions.push(`LOWER(task_type) = LOWER($${params.length})`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    try {
        const [totalsRes, providerRes, taskRes, dailyRes] = await Promise.all([
            execQuery(
                `SELECT
                    COUNT(*)::int AS total_requests,
                    COUNT(*) FILTER (WHERE status IN ('success', 'stream_success'))::int AS successful_requests,
                    COUNT(*) FILTER (WHERE status IN ('failed', 'stream_failed', 'aborted'))::int AS failed_requests,
                    COUNT(*) FILTER (WHERE streamed = TRUE)::int AS streamed_requests,
                    COUNT(*) FILTER (WHERE failover_used = TRUE)::int AS failover_count,
                    COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt_tokens,
                    COALESCE(SUM(completion_tokens), 0)::bigint AS completion_tokens,
                    COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
                    COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms,
                    ROUND(AVG(quality_score))::int AS avg_quality_score
                 FROM ai_usage_logs
                 ${whereClause}`,
                params
            ),
            execQuery(
                `SELECT
                    provider,
                    COUNT(*)::int AS requests,
                    COUNT(*) FILTER (WHERE status IN ('success', 'stream_success'))::int AS success_count,
                    COUNT(*) FILTER (WHERE status IN ('failed', 'stream_failed', 'aborted'))::int AS failure_count,
                    COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt_tokens,
                    COALESCE(SUM(completion_tokens), 0)::bigint AS completion_tokens,
                    COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
                    COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms,
                    ROUND(AVG(quality_score))::int AS avg_quality_score
                 FROM ai_usage_logs
                 ${whereClause}
                 GROUP BY provider
                 ORDER BY total_tokens DESC, requests DESC`,
                params
            ),
            execQuery(
                `SELECT
                    task_type,
                    COUNT(*)::int AS requests,
                    COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
                    COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms
                 FROM ai_usage_logs
                 ${whereClause}
                 GROUP BY task_type
                 ORDER BY requests DESC`,
                params
            ),
            execQuery(
                `SELECT
                    TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
                    COUNT(*)::int AS requests,
                    COUNT(*) FILTER (WHERE status IN ('success', 'stream_success'))::int AS success_count,
                    COUNT(*) FILTER (WHERE status IN ('failed', 'stream_failed', 'aborted'))::int AS failed_count,
                    COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt_tokens,
                    COALESCE(SUM(completion_tokens), 0)::bigint AS completion_tokens,
                    COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
                    COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms
                 FROM ai_usage_logs
                 ${whereClause}
                 GROUP BY 1
                 ORDER BY 1 ASC`,
                params
            )
        ]);

        const totalsRow = totalsRes?.rows?.[0] || {};
        return {
            source: 'postgres',
            windowDays: days,
            totals: {
                totalRequests: Number(totalsRow.total_requests || 0),
                successfulRequests: Number(totalsRow.successful_requests || 0),
                failedRequests: Number(totalsRow.failed_requests || 0),
                streamedRequests: Number(totalsRow.streamed_requests || 0),
                failoverCount: Number(totalsRow.failover_count || 0),
                promptTokens: Number(totalsRow.prompt_tokens || 0),
                completionTokens: Number(totalsRow.completion_tokens || 0),
                totalTokens: Number(totalsRow.total_tokens || 0),
                avgLatencyMs: Number(totalsRow.avg_latency_ms || 0),
                avgQualityScore: totalsRow.avg_quality_score != null ? Number(totalsRow.avg_quality_score) : null
            },
            byProvider: (providerRes?.rows || []).map((row) => ({
                provider: row.provider,
                requests: Number(row.requests || 0),
                successCount: Number(row.success_count || 0),
                failureCount: Number(row.failure_count || 0),
                promptTokens: Number(row.prompt_tokens || 0),
                completionTokens: Number(row.completion_tokens || 0),
                totalTokens: Number(row.total_tokens || 0),
                avgLatencyMs: Number(row.avg_latency_ms || 0),
                avgQualityScore: row.avg_quality_score != null ? Number(row.avg_quality_score) : null
            })),
            byTaskType: (taskRes?.rows || []).map((row) => ({
                taskType: row.task_type,
                requests: Number(row.requests || 0),
                totalTokens: Number(row.total_tokens || 0),
                avgLatencyMs: Number(row.avg_latency_ms || 0)
            })),
            daily: (dailyRes?.rows || []).map((row) => ({
                date: row.date,
                requests: Number(row.requests || 0),
                successCount: Number(row.success_count || 0),
                failedCount: Number(row.failed_count || 0),
                promptTokens: Number(row.prompt_tokens || 0),
                completionTokens: Number(row.completion_tokens || 0),
                totalTokens: Number(row.total_tokens || 0),
                avgLatencyMs: Number(row.avg_latency_ms || 0)
            }))
        };
    } catch (error) {
        if (!loggedMissingTableWarning) {
            loggedMissingTableWarning = true;
            console.warn('[AI Telemetry] Fail-open summary fallback to memory:', error?.code || error?.message || 'unknown');
        }
        return summarizeFromMemory({ userId, days, provider, taskType });
    }
}

export async function getAdminAiUsageDashboard(options = {}) {
    return getAiUsageSummary({
        ...options,
        userId: null
    });
}
