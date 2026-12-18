import '../config/env.js';
import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

const { Pool } = pg;

const DEFAULT_STATEMENT_TIMEOUT_MS = 30000;
const MAX_STATEMENT_TIMEOUT_MS = 600000;
const DEFAULT_SLOW_QUERY_MS = 500;

function resolveStatementTimeoutMs(env = process.env) {
    if (env.DB_STATEMENT_TIMEOUT_MS === undefined || env.DB_STATEMENT_TIMEOUT_MS === '') {
        return DEFAULT_STATEMENT_TIMEOUT_MS;
    }
    const parsed = Number(env.DB_STATEMENT_TIMEOUT_MS);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= MAX_STATEMENT_TIMEOUT_MS
        ? parsed
        : DEFAULT_STATEMENT_TIMEOUT_MS;
}

export function getSlowQueryThresholdMs(env = process.env) {
    if (env.SLOW_QUERY_MS === undefined || env.SLOW_QUERY_MS === '') {
        return DEFAULT_SLOW_QUERY_MS;
    }
    const parsed = Number(env.SLOW_QUERY_MS);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : DEFAULT_SLOW_QUERY_MS;
}

function sanitizeSqlPreview(textOrConfig) {
    const raw = typeof textOrConfig === 'string'
        ? textOrConfig
        : (textOrConfig?.name || textOrConfig?.text || 'unknown_query');
    return String(raw).replace(/\s+/g, ' ').trim().slice(0, 160);
}

export function getDbConfig(env = process.env) {
    const configuredMax = Number(env.DB_POOL_MAX);
    const max = Number.isInteger(configuredMax) && configuredMax >= 1 && configuredMax <= 50
        ? configuredMax : env.NODE_ENV === 'production' ? 10 : 5;
    const statement_timeout = resolveStatementTimeoutMs(env);
    if (env.DATABASE_URL) {
        const dbUrl = new URL(env.DATABASE_URL);
        // Check if internal Render URL (contains -a/ or -a: or .internal)
        const isInternal = dbUrl.hostname.endsWith('.internal') || dbUrl.hostname.endsWith('-a');

        let ssl;
        if (env.DB_SSL === 'true') {
            ssl = { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) };
        } else if (env.DB_SSL === 'false' || isInternal) {
            ssl = false;
        } else if (dbUrl.hostname.endsWith('.render.com') || ['require', 'verify-ca', 'verify-full'].includes(dbUrl.searchParams.get('sslmode'))) {
            ssl = { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) };
        } else {
            ssl = false;
        }

        // pg connection-string sslmode can otherwise override the verified TLS object.
        if (ssl) dbUrl.searchParams.delete('sslmode');
        return {
            connectionString: dbUrl.toString(),
            ssl,
            max,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000,
            statement_timeout
        };
    }

    const defaultHost = env.DB_HOST || (env.NODE_ENV === 'production' ? 'postgres' : 'localhost');

    return {
        host: defaultHost,
        port: Number(env.DB_PORT || 5432),
        database: env.DB_NAME || 'skillbridge',
        user: env.DB_USER || 'skillbridge',
        password: env.DB_PASSWORD || 'skillbridge',
        ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true, ...(env.DB_CA_CERT ? { ca: env.DB_CA_CERT } : {}) } : false,
        max,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        statement_timeout
    };
}

const pool = new Pool(getDbConfig());
// Only explicitly scoped operations share a transaction. Other requests retain
// their normal pool connection, even while an interview is being finalized.
const queryContext = new AsyncLocalStorage();
const queryMetrics = {
    totalQueries: 0,
    slowQueries: 0,
    failedQueries: 0,
    totalDurationMs: 0,
    maxDurationMs: 0,
    lastSlowQueryAt: null
};

pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error);
});

export async function query(text, params = []) {
    const target = queryContext.getStore() || pool;
    const startNs = process.hrtime.bigint();
    try {
        return typeof text === 'object' && text !== null && arguments.length === 1
            ? await target.query(text)
            : await target.query(text, params);
    } catch (error) {
        queryMetrics.failedQueries += 1;
        throw error;
    } finally {
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        queryMetrics.totalQueries += 1;
        queryMetrics.totalDurationMs += durationMs;
        if (durationMs > queryMetrics.maxDurationMs) {
            queryMetrics.maxDurationMs = durationMs;
        }
        const slowThresholdMs = getSlowQueryThresholdMs();
        if (durationMs >= slowThresholdMs) {
            queryMetrics.slowQueries += 1;
            queryMetrics.lastSlowQueryAt = new Date().toISOString();
            console.warn(`[DB Slow Query] ${durationMs.toFixed(1)}ms (threshold=${slowThresholdMs}ms): ${sanitizeSqlPreview(text)}`);
        }
    }
}

export function getPoolStats() {
    const config = getDbConfig();
    return {
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount,
        maxConnections: pool.options?.max ?? config.max,
        statementTimeoutMs: config.statement_timeout,
        slowQueryThresholdMs: getSlowQueryThresholdMs(),
        totalQueries: queryMetrics.totalQueries,
        slowQueries: queryMetrics.slowQueries,
        failedQueries: queryMetrics.failedQueries,
        avgQueryMs: queryMetrics.totalQueries > 0
            ? Number((queryMetrics.totalDurationMs / queryMetrics.totalQueries).toFixed(2))
            : 0,
        maxQueryMs: Number(queryMetrics.maxDurationMs.toFixed(2)),
        lastSlowQueryAt: queryMetrics.lastSlowQueryAt
    };
}

export async function checkDatabaseLatency({ timeoutMs = 3000, database = pool } = {}) {
    const queryTimeout = Number.isInteger(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : 3000;
    const startNs = process.hrtime.bigint();
    try {
        await database.query({ text: 'SELECT 1 AS ok', query_timeout: queryTimeout });
        const latencyMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        return {
            ok: true,
            latencyMs: Number(latencyMs.toFixed(2)),
            pool: getPoolStats(),
            checkedAt: new Date().toISOString()
        };
    } catch (error) {
        const latencyMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        return {
            ok: false,
            latencyMs: Number(latencyMs.toFixed(2)),
            error: error?.code || 'DB_UNAVAILABLE',
            pool: getPoolStats(),
            checkedAt: new Date().toISOString()
        };
    }
}

export function withDatabaseClient(client, work) {
    return queryContext.run(client, work);
}

export async function getClient() {
    return pool.connect();
}

export async function closeDatabase() {
    await pool.end();
}

export { pool };
export default pool;
