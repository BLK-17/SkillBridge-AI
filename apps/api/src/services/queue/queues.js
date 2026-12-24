/**
 * Canonical BullMQ queue registry for general-purpose async workloads.
 *
 * IMPORTANT: The existing Coding Arena execution pipeline (`coding_judge_jobs`
 * in PostgreSQL, migration 032) intentionally stays separate and unchanged.
 */

export const QUEUE_NAMES = Object.freeze({
    AI_PROCESSING: 'ai-processing',
    NOTIFICATIONS_EMAIL: 'notifications-email',
    WEBHOOKS_OUTBOUND: 'webhooks-outbound',
    COHORT_ANALYTICS: 'cohort-analytics',
    MAINTENANCE: 'maintenance',
    DEAD_LETTER: 'dead-letter'
});

export const ALL_WORK_QUEUES = Object.freeze([
    QUEUE_NAMES.AI_PROCESSING,
    QUEUE_NAMES.NOTIFICATIONS_EMAIL,
    QUEUE_NAMES.WEBHOOKS_OUTBOUND,
    QUEUE_NAMES.COHORT_ANALYTICS,
    QUEUE_NAMES.MAINTENANCE
]);

export const DEFAULT_JOB_OPTIONS = Object.freeze({
    attempts: 3,
    backoff: {
        type: 'exponential',
        delay: 2000
    },
    removeOnComplete: {
        age: 60 * 60 * 24,
        count: 500
    },
    removeOnFail: {
        age: 60 * 60 * 24 * 7,
        count: 1000
    }
});

export const QUEUE_DEFAULTS = Object.freeze({
    [QUEUE_NAMES.AI_PROCESSING]: { concurrency: 2, attempts: 3, backoffDelayMs: 3000 },
    [QUEUE_NAMES.NOTIFICATIONS_EMAIL]: { concurrency: 4, attempts: 4, backoffDelayMs: 2000 },
    [QUEUE_NAMES.WEBHOOKS_OUTBOUND]: { concurrency: 4, attempts: 5, backoffDelayMs: 2000 },
    [QUEUE_NAMES.COHORT_ANALYTICS]: { concurrency: 1, attempts: 2, backoffDelayMs: 5000 },
    [QUEUE_NAMES.MAINTENANCE]: { concurrency: 1, attempts: 2, backoffDelayMs: 5000 }
});

export function assertValidQueueName(queueName) {
    const normalized = String(queueName || '').trim();
    const valid = Object.values(QUEUE_NAMES).includes(normalized);
    if (!valid) {
        throw new Error(`Unknown queue name: ${normalized || '(empty)'}`);
    }
    return normalized;
}
