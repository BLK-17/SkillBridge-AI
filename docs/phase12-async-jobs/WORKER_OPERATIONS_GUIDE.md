# Module 8 — Worker Operations Guide

## 1. Runtime Architecture

SkillBridge AI runs two distinct background execution loops:
1. **API-embedded Coding Judge Dispatcher (`codingQueueService.js`)** — Polls PostgreSQL `coding_judge_jobs` with `FOR UPDATE SKIP LOCKED`, heartbeats leases every 10s, and recovers stale leases every 15s. Started automatically in `apps/api/src/server.js` outside `NODE_ENV=test`.
2. **Standalone BullMQ Worker (`apps/api/src/worker.js`)** — Processes five Redis-backed queues (`ai-processing`, `notifications-email`, `webhooks-outbound`, `cohort-analytics`, `maintenance`) and writes dead-letter entries to `dead-letter`.

Start the BullMQ worker locally:
```powershell
$env:QUEUE_BACKEND='bullmq'
npm --workspace apps/api run worker
```

## 2. Environment Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `QUEUE_BACKEND` | `postgres` (`memory` in test) | Set to `bullmq` to route managed async jobs through Redis/BullMQ |
| `REDIS_HOST` / `REDIS_PORT` | `127.0.0.1` / `16379` (host), `redis` / `6379` (Docker) | Redis connection target |
| `REDIS_PASSWORD` | required in local `.env` | Never print or commit secret values |
| `WORKER_HEARTBEAT_MS` | `15000` (min `5000`) | Interval for writing `worker_heartbeats` rows |
| `WORKER_STALE_THRESHOLD_MS` | `60000` (min `30000`) | Threshold after which active workers are classified `degraded` (`>1x`) or `offline` (`>2x`) |

## 3. Worker Lifecycle & Heartbeat Semantics

- **Boot:** Verifies Redis connectivity (`checkRedisHealth`). If Redis is down, exits non-zero cleanly without crashing the database. Recovers any expired `background_jobs` leases, starts workers for all `ALL_WORK_QUEUES`, writes initial `worker_heartbeats` row (`status = 'online'`, `started_at`, `active_jobs_count`, `processed_count`, `failed_count`), and registers the weekly cohort drift cron.
- **Running:** Every `WORKER_HEARTBEAT_MS` (`15s`), updates `last_heartbeat_at`, `active_jobs_count`, `processed_count`, `failed_count`, and uptime metadata. Every 3 ticks (~45s), runs `recoverStaleLeases()` to re-queue expired `running` jobs (or dead-letter them when `attempts >= max_attempts`).
- **Graceful Shutdown (`SIGINT` / `SIGTERM`):** Clears heartbeat interval, drains/closes BullMQ workers and queues (`manager.closeAll()`), updates `worker_heartbeats` to `status = 'offline'` with `stopped_at = NOW()`, and closes PostgreSQL pools cleanly.

## 4. Monitoring via Admin Console

Open **Admin → Workers & Queues** (`/admin/workers`):
- **Queue Health tab:** Verify Redis connectivity, per-queue `waiting / active / delayed / failed` counts, 24h throughput, failure rate %, average duration, stale lease count, and separate `coding_judge_pg` status counts.
- **Workers tab:** Identify any worker marked `degraded`, `offline`, or `stale`. Investigate container/process crashes when `effectiveStatus` diverges from `reportedStatus`.
- **Dead-Letter tab:** Inspect sanitized errors and `failureCategory` badges. Add an optional operator note before clicking **Requeue** or **Abandon**.
- **All Jobs tab:** Search across both BullMQ and Coding Judge queues by job type, queue, stage, or coding problem title.

## 5. Runbook Checks

- **High `staleLeasesCount`:** Confirm worker process is running and Redis latency is healthy; stale leases auto-recover on the next worker boot or 45s recovery tick.
- **Rising `dependency_unavailable` / `timeout` DLQ items:** Check upstream Redis, PostgreSQL, AI provider quotas, or external webhook endpoint health before requeueing in bulk.
- **Persistent `validation` / `authorization` / `permanent` DLQ items:** Do **not** blindly requeue — inspect the upstream producer payload or permission grant first, or mark **Abandon** with an audit note explaining the resolution.
- **Zero history loss:** Operational recovery never executes destructive `DELETE` or `TRUNCATE` on `background_jobs`, `coding_judge_jobs`, or `audit_log`.
