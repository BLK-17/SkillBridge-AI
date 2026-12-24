import '../config/env.js';
import Redis from 'ioredis';

const DEFAULT_LOCAL_REDIS_PORT = 16379;
const DEFAULT_DOCKER_REDIS_PORT = 6379;

function parsePositiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

/**
 * Resolves Redis connection settings distinguishing Windows-host execution
 * (default 127.0.0.1:16379) from Docker Compose containers (redis:6379)
 * and external managed TLS Redis URIs (`REDIS_URL`).
 */
export function getRedisConfig(env = process.env) {
    const defaultHost = env.NODE_ENV === 'production' && !env.REDIS_HOST ? 'redis' : '127.0.0.1';
    const defaultPort = defaultHost === 'redis' ? DEFAULT_DOCKER_REDIS_PORT : DEFAULT_LOCAL_REDIS_PORT;

    if (env.REDIS_URL) {
        const parsed = new URL(env.REDIS_URL);
        if (!['redis:', 'rediss:'].includes(parsed.protocol)) {
            throw new Error('REDIS_URL must use redis:// or rediss:// protocol');
        }
        const useTls = env.REDIS_TLS === 'true' || parsed.protocol === 'rediss:';
        const dbIndex = parsed.pathname && parsed.pathname.length > 1
            ? Number(parsed.pathname.slice(1))
            : 0;
        return {
            host: parsed.hostname,
            port: parsePositiveInt(parsed.port, useTls ? 6380 : 6379),
            username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
            password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
            db: Number.isInteger(dbIndex) && dbIndex >= 0 ? dbIndex : 0,
            ...(useTls ? { tls: { rejectUnauthorized: true } } : {}),
            maxRetriesPerRequest: null,
            enableReadyCheck: true,
            connectTimeout: 5000,
            lazyConnect: false
        };
    }

    const host = String(env.REDIS_HOST || defaultHost).trim();
    const port = parsePositiveInt(env.REDIS_PORT, host === 'redis' ? DEFAULT_DOCKER_REDIS_PORT : defaultPort);
    const useTls = env.REDIS_TLS === 'true';
    const password = env.REDIS_PASSWORD ? String(env.REDIS_PASSWORD) : undefined;
    const db = Number.isInteger(Number(env.REDIS_DB)) && Number(env.REDIS_DB) >= 0 ? Number(env.REDIS_DB) : 0;

    return {
        host,
        port,
        password,
        db,
        ...(useTls ? { tls: { rejectUnauthorized: true } } : {}),
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
        connectTimeout: 5000,
        lazyConnect: false
    };
}

/**
 * Credential-free config summary for health checks and logs.
 */
export function getRedisConfigSummary(env = process.env) {
    const cfg = getRedisConfig(env);
    return {
        host: cfg.host,
        port: cfg.port,
        db: cfg.db,
        tls: Boolean(cfg.tls),
        passwordConfigured: Boolean(cfg.password)
    };
}

export function createRedisConnection(env = process.env, options = {}) {
    const config = {
        ...getRedisConfig(env),
        ...options,
        maxRetriesPerRequest: null
    };
    return new Redis(config);
}

export async function checkRedisHealth(env = process.env, clientFactory = createRedisConnection) {
    const startedAt = Date.now();
    const summary = getRedisConfigSummary(env);
    let client;
    try {
        client = clientFactory(env, { lazyConnect: true, retryStrategy: () => null });
        if (typeof client.connect === 'function' && client.status === 'wait') {
            await client.connect();
        }
        const reply = await client.ping();
        return {
            ok: reply === 'PONG',
            status: reply === 'PONG' ? 'healthy' : 'unexpected_response',
            latencyMs: Date.now() - startedAt,
            ...summary
        };
    } catch (error) {
        return {
            ok: false,
            status: 'unavailable',
            latencyMs: Date.now() - startedAt,
            error: error?.code || error?.name || 'REDIS_CONNECT_ERROR',
            ...summary
        };
    } finally {
        if (client) {
            try {
                await client.quit();
            } catch {
                client.disconnect?.();
            }
        }
    }
}
