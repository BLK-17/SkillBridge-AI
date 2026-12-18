import { randomUUID } from 'node:crypto';

export class CodingExecutionQueue {
    constructor({ maxConcurrency = 2, maxQueueDepth = 64 } = {}) {
        this.maxConcurrency = Math.max(1, Number(maxConcurrency) || 2);
        this.maxQueueDepth = Math.max(4, Number(maxQueueDepth) || 64);
        this.active = 0;
        this.waiting = [];
        this.totalEnqueued = 0;
        this.totalCompleted = 0;
        this.totalFailed = 0;
        this.jobs = new Map();
    }

    getStatus() {
        return {
            maxConcurrency: this.maxConcurrency,
            activeCount: this.active,
            queuedCount: this.waiting.length,
            totalEnqueued: this.totalEnqueued,
            totalCompleted: this.totalCompleted,
            totalFailed: this.totalFailed
        };
    }

    async enqueue(taskFn, meta = {}) {
        if (this.waiting.length >= this.maxQueueDepth) {
            const err = new Error('Coding judge queue is at capacity. Please retry momentarily.');
            err.statusCode = 503;
            throw err;
        }

        const jobId = randomUUID();
        const enqueuedAt = Date.now();
        this.totalEnqueued += 1;
        this.jobs.set(jobId, { id: jobId, state: 'queued', enqueuedAt, ...meta });

        const runJob = async () => {
            const startedAt = Date.now();
            const queueWaitMs = Math.max(0, startedAt - enqueuedAt);
            this.jobs.set(jobId, { id: jobId, state: 'running', enqueuedAt, startedAt, queueWaitMs, ...meta });
            try {
                const result = await taskFn({ jobId, queueWaitMs });
                this.totalCompleted += 1;
                this.jobs.delete(jobId);
                return { ...result, jobId, queueWaitMs };
            } catch (error) {
                this.totalFailed += 1;
                this.jobs.delete(jobId);
                throw error;
            } finally {
                this.active = Math.max(0, this.active - 1);
                const next = this.waiting.shift();
                if (next) next();
            }
        };

        if (this.active < this.maxConcurrency) {
            this.active += 1;
            return runJob();
        }

        await new Promise((resolve) => {
            this.waiting.push(() => {
                this.active += 1;
                resolve();
            });
        });

        return runJob();
    }
}

export const defaultExecutionQueue = new CodingExecutionQueue({
    maxConcurrency: Number(process.env.CODING_JUDGE_CONCURRENCY || 2),
    maxQueueDepth: Number(process.env.CODING_JUDGE_MAX_QUEUE || 64)
});
