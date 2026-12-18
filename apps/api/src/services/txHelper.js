import { getClient, withDatabaseClient } from './db.js';

export const RETRYABLE_TX_ERROR_CODES = Object.freeze(['40001', '40P01']);

const ALLOWED_ISOLATION_LEVELS = new Set([
    'READ UNCOMMITTED',
    'READ COMMITTED',
    'REPEATABLE READ',
    'SERIALIZABLE'
]);

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BACKOFF_MS = 15;

/**
 * Determine whether a PostgreSQL error code is eligible for transaction retry
 * (serialization_failure 40001 or deadlock_detected 40P01).
 */
export function isRetryableTransactionError(error) {
    const code = error?.code || error?.cause?.code;
    return typeof code === 'string' && RETRYABLE_TX_ERROR_CODES.includes(code);
}

function normalizeIsolationLevel(isolationLevel) {
    if (isolationLevel === undefined || isolationLevel === null || isolationLevel === '') {
        return null;
    }
    const normalized = String(isolationLevel).trim().toUpperCase().replace(/\s+/g, ' ');
    if (!ALLOWED_ISOLATION_LEVELS.has(normalized)) {
        throw new Error(`Unsupported transaction isolation level: ${isolationLevel}`);
    }
    return normalized;
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Execute `fn(client)` inside a PostgreSQL transaction bound via `withDatabaseClient`.
 * Retries automatically on serialization (40001) and deadlock (40P01) errors up to `maxRetries`.
 *
 * @param {(client: import('pg').PoolClient) => Promise<any>} fn
 * @param {object} [options]
 * @param {'READ UNCOMMITTED'|'READ COMMITTED'|'REPEATABLE READ'|'SERIALIZABLE'} [options.isolationLevel]
 * @param {number} [options.maxRetries=3] Number of retries after initial attempt failure.
 * @param {number} [options.backoffMs=15] Base backoff in ms between retry attempts.
 * @param {() => Promise<import('pg').PoolClient>} [options.clientFactory]
 * @param {{ warn?: Function }} [options.logger]
 */
export async function withTransaction(fn, options = {}) {
    if (typeof fn !== 'function') {
        throw new TypeError('withTransaction requires a callback function');
    }

    const {
        isolationLevel,
        maxRetries = DEFAULT_MAX_RETRIES,
        backoffMs = DEFAULT_BACKOFF_MS,
        clientFactory = getClient,
        logger = console
    } = options;

    const normalizedLevel = normalizeIsolationLevel(isolationLevel);
    const retries = Number.isInteger(maxRetries) && maxRetries >= 0 ? maxRetries : DEFAULT_MAX_RETRIES;
    const baseBackoff = Number.isFinite(backoffMs) && backoffMs >= 0 ? backoffMs : DEFAULT_BACKOFF_MS;
    const beginSql = normalizedLevel ? `BEGIN ISOLATION LEVEL ${normalizedLevel}` : 'BEGIN';

    for (let attempt = 0; attempt <= retries; attempt += 1) {
        const client = await clientFactory();
        let committed = false;
        try {
            await client.query(beginSql);
            const result = await withDatabaseClient(client, () => fn(client));
            await client.query('COMMIT');
            committed = true;
            return result;
        } catch (error) {
            if (!committed) {
                try {
                    await client.query('ROLLBACK');
                } catch (rollbackError) {
                    logger?.warn?.('[txHelper] Transaction ROLLBACK failed:', rollbackError?.message || rollbackError);
                }
            }
            const shouldRetry = attempt < retries && isRetryableTransactionError(error);
            if (!shouldRetry) {
                throw error;
            }
            if (baseBackoff > 0) {
                const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(baseBackoff / 2)));
                await sleep(baseBackoff * (attempt + 1) + jitter);
            }
        } finally {
            client.release();
        }
    }
}

/**
 * Run an optional sub-operation inside an active transaction savepoint so failures
 * do not abort the surrounding transaction.
 */
export async function withSavepoint(client, name, fn) {
    if (!client || typeof client.query !== 'function') {
        throw new TypeError('withSavepoint requires a valid database client');
    }
    if (typeof name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name)) {
        throw new Error('Invalid savepoint identifier');
    }
    if (typeof fn !== 'function') {
        throw new TypeError('withSavepoint requires a callback function');
    }

    await client.query(`SAVEPOINT ${name}`);
    try {
        const value = await fn(client);
        await client.query(`RELEASE SAVEPOINT ${name}`);
        return value;
    } catch (error) {
        await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
        await client.query(`RELEASE SAVEPOINT ${name}`);
        throw error;
    }
}
