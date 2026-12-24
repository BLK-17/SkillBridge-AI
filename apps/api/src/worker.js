import './config/env.js';
import { query, closeDatabase } from './services/db.js';
import { checkRedisHealth } from './config/redis.js';
import { getBullMqManager, logQueueEvent } from './services/queue/bullmqAdapter.js';
import { QUEUE_NAMES, ALL_WORK_QUEUES } from './services/queue/queues.js';
import { registerCohortAuditProcessor, scheduleWeeklyCohortAudit } from './services/cohortAuditWorker.js';
import { registerWebhookDeliveryProcessor } from './services/webhooks/webhookService.js';
import {
    previewRetentionCleanup,
    scanAndDetectSecurityAlerts
} from './services/complianceService.js';

const manager = getBullMqManager();
const WORKER_ID = `${process.env.HOSTNAME || 'local-worker'}:${process.pid}`;
const HEARTBEAT_INTERVAL_MS = Math.max(5000, Number.parseInt(process.env.WORKER_HEARTBEAT_MS, 10) || 15000);
const LEASE_RECOVERY_EVERY_TICKS = 3;
const startedAtIso = new Date().toISOString();

let heartbeatTimer = null;
let heartbeatTickCount = 0;

async function upsertOperationalHeartbeat(queues = [], status = 'online') {
    const wStats = manager.getWorkerStats?.() || { activeJobsCount: 0, processedCount: 0, failedCount: 0, lastJobAt: null };
    const isOffline = status === 'offline';
    await query(
        `INSERT INTO worker_heartbeats
            (worker_id, queues, status, last_job_at, last_heartbeat_at, started_at, stopped_at,
             active_jobs_count, processed_count, failed_count, restart_count, metadata)
         VALUES ($1::text, $2::jsonb, $3::text, $4::timestamptz, NOW(), $5::timestamptz,
                 CASE WHEN $6::boolean THEN NOW() ELSE NULL END,
                 $7::int, $8::int, $9::int, 0, $10::jsonb)
         ON CONFLICT (worker_id) DO UPDATE
             SET queues = EXCLUDED.queues,
                 status = EXCLUDED.status,
                 last_job_at = COALESCE(EXCLUDED.last_job_at, worker_heartbeats.last_job_at),
                 last_heartbeat_at = NOW(),
                 stopped_at = CASE WHEN $6::boolean THEN NOW() ELSE NULL END,
                 active_jobs_count = EXCLUDED.active_jobs_count,
                 processed_count = EXCLUDED.processed_count,
                 failed_count = EXCLUDED.failed_count,
                 metadata = EXCLUDED.metadata`,
        [
            WORKER_ID.slice(0, 120),
            JSON.stringify(queues),
            status,
            wStats.lastJobAt,
            startedAtIso,
            isOffline,
            Math.max(0, Number(wStats.activeJobsCount || 0)),
            Math.max(0, Number(wStats.processedCount || 0)),
            Math.max(0, Number(wStats.failedCount || 0)),
            JSON.stringify({
                nodeVersion: process.version,
                pid: process.pid,
                uptimeSeconds: Math.round(process.uptime())
            })
        ]
    ).catch((err) => {
        logQueueEvent('warn', 'worker_heartbeat_write_failed', { workerId: WORKER_ID, error: err?.code || err?.message });
    });
}

// Baseline general-purpose job handlers.
manager.registerJobProcessor(
    'send_email_notification',
    async (payload, ctx) => {
        await ctx.reportProgress(25, 'Validating SMTP transport');
        if (!process.env.SMTP_HOST) {
            logQueueEvent('info', 'email_skipped_no_smtp', { jobId: ctx.jobId, category: payload?.category || 'system' });
            return { delivered: false, reason: 'SMTP_NOT_CONFIGURED' };
        }
        await ctx.reportProgress(100, 'SMTP transport queued');
        return { delivered: false, reason: 'SMTP_TRANSPORT_PENDING_IMPLEMENTATION' };
    },
    { queueName: QUEUE_NAMES.NOTIFICATIONS_EMAIL }
);

manager.registerJobProcessor(
    'health_ping',
    async (payload, ctx) => {
        await ctx.reportProgress(50, 'Processing health ping');
        return { pong: true, echo: payload?.echo || null, processedAt: new Date().toISOString() };
    },
    { queueName: QUEUE_NAMES.MAINTENANCE }
);

// Module 5, 6, 7 processors (read-only scans — NEVER delete data automatically!)
registerCohortAuditProcessor(manager);
registerWebhookDeliveryProcessor(manager);

manager.registerJobProcessor(
    'retention_eligibility_scan',
    async (_payload, ctx) => {
        await ctx.reportProgress(30, 'Scanning retention policy eligibility (dry-run only)');
        const preview = await previewRetentionCleanup();
        await ctx.reportProgress(75, 'Running security alert threshold scan');
        const alerts = await scanAndDetectSecurityAlerts();
        return { previewCount: preview.previews.length, alertsDetected: alerts.alertsDetected };
    },
    { queueName: QUEUE_NAMES.MAINTENANCE }
);

let activeQueues = [];

async function start() {
    const redisHealth = await checkRedisHealth();
    if (!redisHealth.ok) {
        logQueueEvent('error', 'worker_boot_redis_unavailable', redisHealth);
        await closeDatabase().catch(() => {});
        process.exit(1);
    }
    const recovered = await manager.recoverStaleLeases().catch(() => []);
    activeQueues = manager.startWorkers({ queueNames: ALL_WORK_QUEUES });

    await upsertOperationalHeartbeat(activeQueues, 'online');

    heartbeatTimer = setInterval(async () => {
        heartbeatTickCount += 1;
        await upsertOperationalHeartbeat(activeQueues, 'online');
        if (heartbeatTickCount % LEASE_RECOVERY_EVERY_TICKS === 0) {
            await manager.recoverStaleLeases().catch(() => []);
        }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref?.();

    await scheduleWeeklyCohortAudit(manager).catch(() => {});
    logQueueEvent('info', 'worker_process_ready', {
        workerId: WORKER_ID,
        queues: activeQueues,
        heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
        recoveredLeases: recovered.length
    });
}

let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logQueueEvent('info', 'worker_shutdown_start', { signal, workerId: WORKER_ID });
    if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
    }
    try {
        await manager.closeAll();
        await upsertOperationalHeartbeat(activeQueues, 'offline');
        await closeDatabase();
        logQueueEvent('info', 'worker_shutdown_complete', { signal, workerId: WORKER_ID });
        process.exit(0);
    } catch (err) {
        logQueueEvent('error', 'worker_shutdown_error', { signal, error: err?.message });
        process.exit(1);
    }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch(async (err) => {
    logQueueEvent('error', 'worker_fatal', { error: err?.message });
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    await upsertOperationalHeartbeat(activeQueues, 'offline').catch(() => {});
    await manager.closeAll().catch(() => {});
    await closeDatabase().catch(() => {});
    process.exit(1);
});
