import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { checkRedisHealth } from '../config/redis.js';
import { createBullMqManager } from '../services/queue/bullmqAdapter.js';
import { QUEUE_NAMES } from '../services/queue/queues.js';
import { query, closeDatabase } from '../services/db.js';

const redisHealth = await checkRedisHealth();

async function waitForStatus(manager, jobId, targetStatuses, timeoutMs = 10000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const job = await manager.getJob(jobId, { allowAny: true });
        if (job && targetStatuses.includes(job.status)) {
            return job;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return manager.getJob(jobId, { allowAny: true });
}

test('Live Redis 7 + BullMQ + PostgreSQL background_jobs end-to-end lifecycle', { skip: !redisHealth.ok }, async (t) => {
    assert.equal(redisHealth.ok, true);
    assert.equal(redisHealth.status, 'healthy');

    const createdJobIds = [];
    const manager = createBullMqManager();
    t.after(async () => {
        // Remove synthetic test projection rows and close workers/queues cleanly
        await manager.closeAll();
        if (createdJobIds.length > 0) {
            await query('DELETE FROM background_jobs WHERE id = ANY($1::uuid[])', [createdJobIds]).catch(() => {});
        }
        await closeDatabase();
    });

    const attemptsByTag = new Map();
    const tag = randomUUID().slice(0, 8);
    const successType = `phase4_success_${tag}`;
    const retryType = `phase4_retry_${tag}`;
    const dlqType = `phase4_dlq_${tag}`;

    manager.registerJobProcessor(successType, async (payload, ctx) => {
        await ctx.reportProgress(40, 'Step 1 running');
        await ctx.reportProgress(85, 'Step 2 running');
        return { echoed: payload.value, ok: true };
    }, { queueName: QUEUE_NAMES.MAINTENANCE });

    manager.registerJobProcessor(retryType, async (_payload, ctx) => {
        const count = (attemptsByTag.get(retryType) || 0) + 1;
        attemptsByTag.set(retryType, count);
        if (count === 1) {
            throw new Error('Transient simulated failure');
        }
        await ctx.reportProgress(100, 'Recovered on retry');
        return { recoveredAtAttempt: count };
    }, { queueName: QUEUE_NAMES.MAINTENANCE });

    manager.registerJobProcessor(dlqType, async () => {
        throw new Error('Permanent simulated failure');
    }, { queueName: QUEUE_NAMES.MAINTENANCE });

    manager.startWorkers({
        queueNames: [QUEUE_NAMES.MAINTENANCE],
        concurrencyOverrides: { [QUEUE_NAMES.MAINTENANCE]: 2 }
    });

    // 1. Success + progress steps
    const okJob = await manager.enqueue({
        queueName: QUEUE_NAMES.MAINTENANCE,
        jobType: successType,
        payload: { value: 'hello-bullmq' },
        entityType: 'phase4_test',
        entityId: tag,
        maxAttempts: 2
    });
    createdJobIds.push(okJob.id);

    const doneJob = await waitForStatus(manager, okJob.id, ['completed']);
    assert.equal(doneJob.status, 'completed');
    assert.equal(Number(doneJob.progress_pct), 100);
    assert.deepEqual(doneJob.result, { echoed: 'hello-bullmq', ok: true });
    assert.ok(Array.isArray(doneJob.steps) && doneJob.steps.length >= 2);
    assert.ok(doneJob.worker_id);

    // 2. Transient failure + exponential backoff retry recovery
    const retryJob = await manager.enqueue({
        queueName: QUEUE_NAMES.MAINTENANCE,
        jobType: retryType,
        payload: {},
        maxAttempts: 3,
        backoffDelayMs: 100
    });
    createdJobIds.push(retryJob.id);

    const recovered = await waitForStatus(manager, retryJob.id, ['completed']);
    assert.equal(recovered.status, 'completed');
    assert.equal(recovered.attempts, 2);
    assert.deepEqual(recovered.result, { recoveredAtAttempt: 2 });

    // 3. Exhaustion -> dead_letter
    const failJob = await manager.enqueue({
        queueName: QUEUE_NAMES.MAINTENANCE,
        jobType: dlqType,
        payload: {},
        maxAttempts: 2,
        backoffDelayMs: 60
    });
    createdJobIds.push(failJob.id);

    const dead = await waitForStatus(manager, failJob.id, ['dead_letter']);
    assert.equal(dead.status, 'dead_letter');
    assert.equal(dead.attempts, 2);
    assert.match(dead.error_message || '', /Permanent simulated failure/);

    // 4. Queue health check reports Redis healthy + PG projection
    const health = await manager.getQueueHealth();
    assert.equal(health.ok, true);
    assert.equal(health.redis.status, 'healthy');
    assert.ok(health.postgresProjection);
});
