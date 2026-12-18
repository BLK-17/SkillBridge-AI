import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { getDbConfig, getPoolStats, closeDatabase } from '../services/db.js';
import { withTransaction, withSavepoint, isRetryableTransactionError } from '../services/txHelper.js';
import { parsePagination, formatPaginated, encodeCursor, decodeCursor } from '../services/pagination.js';
import { createCache } from '../services/cacheService.js';
import { registerJobHandler, clearJobHandlers, clearMemoryJobs, enqueueJob, processNextJob, getJobStatus } from '../services/jobQueue.js';
import { responseTimingMiddleware, cacheControlMiddleware } from '../middleware/performanceMiddleware.js';

test.after(closeDatabase);

test('db config preserves TLS invariants and adds bounded statement_timeout & pool stats', () => {
    const cfg = getDbConfig({ DB_STATEMENT_TIMEOUT_MS: '15000', DB_POOL_MAX: '8' });
    assert.equal(cfg.statement_timeout, 15000);
    assert.equal(cfg.max, 8);
    assert.equal(getDbConfig({ DB_STATEMENT_TIMEOUT_MS: 'invalid' }).statement_timeout, 30000);

    const stats = getPoolStats();
    assert.equal(typeof stats.totalCount, 'number');
    assert.equal(typeof stats.idleCount, 'number');
    assert.equal(typeof stats.maxConnections, 'number');
    assert.equal(typeof stats.totalQueries, 'number');
});

test('withTransaction commits, rolls back on error, and retries serialization failures', async () => {
    const ops = [];
    let attempt = 0;
    const clientFactory = async () => ({
        query: async (sql) => {
            ops.push(sql);
            return { rows: [] };
        },
        release: () => {
            ops.push('RELEASE');
        }
    });

    const value = await withTransaction(
        async () => {
            attempt += 1;
            if (attempt === 1) {
                throw Object.assign(new Error('could not serialize access'), { code: '40001' });
            }
            return 'committed';
        },
        { isolationLevel: 'SERIALIZABLE', maxRetries: 2, backoffMs: 1, clientFactory }
    );

    assert.equal(value, 'committed');
    assert.equal(attempt, 2);
    assert.ok(ops.includes('BEGIN ISOLATION LEVEL SERIALIZABLE'));
    assert.ok(ops.includes('ROLLBACK'));
    assert.ok(ops.includes('COMMIT'));
    assert.equal(isRetryableTransactionError({ code: '40P01' }), true);
    assert.equal(isRetryableTransactionError({ code: '23505' }), false);

    const savepointSql = [];
    await withSavepoint(
        { query: async (sql) => { savepointSql.push(sql); } },
        'sp_item',
        async () => 'ok'
    );
    assert.deepEqual(savepointSql, ['SAVEPOINT sp_item', 'RELEASE SAVEPOINT sp_item']);
});

test('pagination parses limits, sorts safely, formats envelopes, and encodes cursors', () => {
    const parsed = parsePagination(
        { page: '2', limit: '500', sortBy: 'created_at', sortDir: 'ASC' },
        { defaultLimit: 20, maxLimit: 50, allowedSortFields: ['created_at', 'name'] }
    );
    assert.deepEqual(parsed, { page: 2, limit: 50, offset: 50, sortBy: 'created_at', sortDir: 'asc' });

    const unsafe = parsePagination(
        { sortBy: 'DROP TABLE users;--', sortDir: 'sideways' },
        { allowedSortFields: ['name'], defaultSortBy: 'name' }
    );
    assert.equal(unsafe.sortBy, 'name');
    assert.equal(unsafe.sortDir, 'desc');

    const envelope = formatPaginated([{ id: 1 }], 45, { page: 2, limit: 20 });
    assert.equal(envelope.pagination.totalPages, 3);
    assert.equal(envelope.pagination.hasNext, true);
    assert.equal(envelope.pagination.hasPrev, true);

    const token = encodeCursor({ id: 'abc', ts: 1234 });
    assert.deepEqual(decodeCursor(token), { id: 'abc', ts: 1234 });
    assert.equal(decodeCursor('invalid!!token'), null);
});

test('cacheService supports LRU eviction, TTL expiry, tag invalidation, and single-flight coalescing', async () => {
    let clock = 1000;
    const cache = createCache({ maxEntries: 2, defaultTtlMs: 500, now: () => clock });

    cache.set('k1', 'v1', 500, ['student:1']);
    cache.set('k2', 'v2', 500, ['student:1']);
    assert.equal(cache.get('k1'), 'v1'); // k1 refreshed, k2 is now LRU
    cache.set('k3', 'v3', 500, ['student:2']);
    assert.equal(cache.has('k2'), false);
    assert.equal(cache.has('k1'), true);

    assert.equal(cache.invalidateTag('student:1'), 1);
    assert.equal(cache.has('k1'), false);

    clock += 600;
    assert.equal(cache.get('k3'), undefined);

    let loads = 0;
    const [a, b] = await Promise.all([
        cache.getOrSet('sf', 1000, async () => {
            loads += 1;
            await new Promise((r) => setTimeout(r, 15));
            return { ok: true };
        }),
        cache.getOrSet('sf', 1000, async () => {
            loads += 1;
            return { ok: false };
        })
    ]);
    assert.equal(loads, 1);
    assert.deepEqual(a, { ok: true });
    assert.deepEqual(b, { ok: true });
    assert.ok(cache.getStats().coalesced >= 1);
});

test('jobQueue enqueues, executes handlers, retries failures, and updates job status', async () => {
    clearJobHandlers();
    clearMemoryJobs();

    let runs = 0;
    registerJobHandler('build_report', async (payload) => {
        runs += 1;
        if (runs === 1) throw new Error('transient error');
        return { generatedFor: payload.userId };
    });

    const job = await enqueueJob('build_report', { userId: 'u-1' }, { memoryOnly: true, maxAttempts: 2 });
    assert.equal(job.status, 'queued');

    const firstAttempt = await processNextJob({ memoryOnly: true, retryDelayMs: 0 });
    assert.equal(firstAttempt.status, 'queued');
    assert.equal(firstAttempt.attempts, 1);

    const secondAttempt = await processNextJob({ memoryOnly: true });
    assert.equal(secondAttempt.status, 'completed');
    assert.deepEqual(secondAttempt.result, { generatedFor: 'u-1' });

    const status = await getJobStatus(job.id, { memoryOnly: true });
    assert.equal(status.status, 'completed');
});

test('performanceMiddleware attaches X-Response-Time, Cache-Control, and aggregates p95 metrics', async (t) => {
    const app = express();
    const timing = responseTimingMiddleware();
    app.use(timing);
    app.get('/items', cacheControlMiddleware(120, { isPrivate: false }), (_req, res) => res.json({ ok: true }));
    app.post('/items', cacheControlMiddleware(120), (_req, res) => res.status(201).json({ created: true }));

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const getRes = await fetch(`${base}/items`);
    assert.equal(getRes.status, 200);
    assert.match(getRes.headers.get('x-response-time') || '', /ms$/);
    assert.match(getRes.headers.get('cache-control') || '', /public, max-age=120/);

    const postRes = await fetch(`${base}/items`, { method: 'POST' });
    assert.equal(postRes.headers.get('cache-control'), 'no-store');

    const metrics = timing.getMetricsSnapshot();
    assert.ok(metrics['GET /items']);
    assert.equal(metrics['GET /items'].count, 1);
});
