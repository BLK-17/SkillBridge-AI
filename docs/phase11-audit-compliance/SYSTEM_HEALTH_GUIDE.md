# System Health & Operational Monitoring Guide — Module 7

## Read-Only Monitoring Scope

All health endpoints (`/api/admin/compliance/health`, `/api/admin/workers/health`, `/api/admin/queues/health`, `/api/admin/maintenance/history`) are **read-only**. The dashboard never triggers `VACUUM FULL`, `REINDEX`, table truncations, or destructive DDL.

## Telemetry Collected

- **PostgreSQL:** `checkDatabaseLatency()` (`SELECT 1`), connection pool stats (`totalCount`, `idleCount`, `waitingCount`, `maxConnections`), and applied `skillbridge_migrations` count/latest filename.
- **Redis:** `checkRedisHealth()` latency and connectivity.
- **BullMQ Queues:** Live queue stats via `getManagedQueueHealth()` plus durable PostgreSQL `background_jobs` projection counts grouped by `(queue_name, status)`.
- **Workers:** `worker_heartbeats` table populated by `apps/api/src/worker.js` on startup.
- **Maintenance History:** Reads existing `system_maintenance_runs` records (`task_name`, `status`, `rows_affected`, `duration_ms`, `ran_at`).

## Boundary With Module 8

Interactive background-job cancellation, real-time job progress streaming, and full failed-job retry UI belong to **Module 8 (Async Job Status & Worker Retry UI)** and are intentionally deferred.
