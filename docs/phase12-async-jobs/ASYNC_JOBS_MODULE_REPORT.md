# Phase 12 — Module 8: Async Job Status & Worker Retry UI Report

**Project:** SkillBridge AI (`SIH26134`)  
**Phase:** Phase 12 — Module 8 (Final Extension Module)  
**Date:** 2026-12-24  
**Status:** Complete & Verified (Local Environment)

---

## 1. Executive Summary

Module 8 delivers unified asynchronous job visibility, live monotonic stage progress tracking, real-time Server-Sent Events (SSE) with automatic polling fallback, safe manual retry with idempotency and bounded exponential backoff, dead-letter queue (DLQ) recovery workflows, and worker liveness/stale-heartbeat monitoring across SkillBridge AI — **without replacing either existing queue architecture**.

## 2. Preserved Dual-Queue Architecture

| Queue System | Source of Truth | Purpose | Status |
| --- | --- | --- | --- |
| **PostgreSQL Coding Arena Queue** | `coding_judge_jobs` + `coding_submissions` | Isolated code compilation, execution, and grading via `codingQueueService.js` | **Preserved unchanged** (`sourceQueue: 'coding_judge_pg'`) |
| **Redis + BullMQ General Queue** | Redis 7.4 + BullMQ 6.x transport, projected into `background_jobs` | AI processing, email notifications, outbound webhooks, cohort drift audits, maintenance scans | **Extended with Module 8** (`sourceQueue: 'bullmq'`) |

Unified reads label every job with its exact `sourceQueue` (`bullmq` or `coding_judge_pg`). Coding Arena retries and cancellations remain strictly routed through Coding Arena endpoints (`POST /api/jobs-queue/:id/retry` returns HTTP `422` for `coding_judge_pg` rows so Coding Arena grading semantics are never bypassed).

## 3. Files Created & Modified

### Database Migration
- `apps/api/src/sql/048_async_jobs_dlq_and_worker_ops.sql` — Additive, idempotent migration extending `background_jobs` (`failure_category`, `current_stage`, `next_retry_at`, `retry_reason`, `retried_by`, `abandoned_at`, `abandoned_by`, `admin_notes`, `idempotency_key`, `college_user_id`, `result_ref`, expanded status CHECK including `'retrying'` and `'abandoned'`, unique partial index on `idempotency_key`) and `worker_heartbeats` (`started_at`, `stopped_at`, `active_jobs_count`, `processed_count`, `failed_count`, `restart_count`).
- `apps/api/src/initDb.js` — Registered `048_async_jobs_dlq_and_worker_ops.sql`.

### Backend Services, Worker & Routes
- `apps/api/src/services/queue/jobEventsService.js` — Leaf EventEmitter SSE broadcaster with bounded 200-event ring buffer, `Last-Event-ID` replay, 15s keepalive heartbeats, backpressure handling (drops noisy `job.progress` frames only when socket buffers fill), and strict role/ownership filtering (`canActorReceiveJobEvent`).
- `apps/api/src/services/queue/jobTrackingService.js` — Failure classifier (`classifyJobFailure`), auto-retry policy (`shouldAutoRetryCategory`), bounded backoff (`1m → 5m → 15m → 1h`), recursive secret/PII scrubber (`sanitizeErrorSummary` + `sanitizeJobRecord`), monotonic deduplicated stage writer (`recordJobStage`), unified RBAC-filtered listing/detail/history across both queues, safe manual retry with idempotency & audit trail, cancel, DLQ list/requeue/abandon, and operational worker metrics with stale-worker detection.
- `apps/api/src/services/queue/bullmqAdapter.js` — Wired failure classification, permanent-error immediate DLQ routing, `next_retry_at`, `current_stage`, worker throughput counters (`getWorkerStats()`), and non-blocking SSE broadcasts while keeping every existing export and SQL contract compatible with `phase4Foundation.test.js`.
- `apps/api/src/worker.js` — Added periodic heartbeat upsert (`WORKER_HEARTBEAT_MS`, default `15s`), periodic stale-lease recovery (every 3 heartbeat ticks), and graceful shutdown marking `status = 'offline'` + `stopped_at = NOW()`.
- `apps/api/src/routes/jobsQueue.js` — Mounted at `/api/jobs-queue` in `apps/api/src/server.js`.

### Frontend UI
- `apps/web/src/components/AsyncJobsDrawer.jsx` — Global accessible slide-over drawer mounted in `apps/web/src/components/Layout.jsx` topbar beside `NotificationBell`. Uses `fetch()` streaming with `Authorization: Bearer` header (never puts JWT in URL query strings!), `Last-Event-ID` reconnect support, automatic `15s` polling fallback, progress bars (`role="progressbar"`), expandable stage/retry lineage, retry/cancel actions, and non-destructive local dismiss.
- `apps/web/src/components/admin/WorkerQueueDashboard.jsx` — Admin operations dashboard wired into `apps/web/src/pages/Admin.jsx` (`section === 'workers' || section === 'queues'`) and `Layout.jsx` admin sidebar (`Workers & Queues`). Displays live BullMQ queue counts, separate `coding_judge_pg` counts, worker heartbeat health & stale flags, DLQ filter/requeue/abandon with admin audit notes, and unified All Jobs Explorer.

### Tests
- `apps/api/src/tests/asyncJobsModule8.test.js` — Unit + live PostgreSQL/Express/SSE integration tests.
- `apps/web/src/tests/async-jobs-module8-ui.test.js` — Static design-token, accessibility, header-auth SSE, and route-wiring verification.

## 4. Database State

Both `skillbridge_test` and `skillbridge` contain `96` public tables and `47` applied migrations (`schema.sql` through `048_async_jobs_dlq_and_worker_ops.sql`). Migration `048` passed double-execution idempotency with `psql -v ON_ERROR_STOP=1`.

## 5. Known Notes & Operational Boundaries

- **Pre-existing notice:** Two legacy mock-interview tests emit a `pg@9.0` `DeprecationWarning` about overlapping `client.query()` calls (outside Module 8).
- **Archive note (`AGENTS.md`):** `../SkillBridge-AI-Complete.zip` does not currently exist beside the checkout. Refreshing an offline PostgreSQL snapshot archive requires briefly stopping PostgreSQL and was intentionally deferred to avoid interrupting running services without explicit user instruction.
- **No external changes:** Zero Git commits, pushes, remote changes, or Render deployments were performed.
