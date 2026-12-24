# Module 8 — Retry Policy, Failure Classification & Recovery

## 1. Failure Taxonomy

Every error caught by `bullmqAdapter.js` or displayed in `jobTrackingService.js` is classified deterministically by `classifyJobFailure(error)`:

| Category | Typical Triggers | Automatic Retry? |
| --- | --- | --- |
| `transient` | Deadlocks (`40001`, `40P01`), transient socket resets, explicit retry hints | **Yes** |
| `timeout` | `ETIMEDOUT`, `ABORT_ERR`, `TimeoutError`, deadline exceeded | **Yes** |
| `dependency_unavailable` | `ECONNREFUSED`, `ECONNRESET`, `EAI_AGAIN`, `429`, `502`, `503`, `504`, Redis/upstream outage | **Yes** |
| `unknown` | Unclassified runtime errors (bounded by `max_attempts`) | **Yes** |
| `validation` | `VALIDATION_ERROR`, HTTP `400`/`422`, invalid payload/schema mismatch | **No** → Immediate Dead-Letter |
| `authorization` | `FORBIDDEN`/`UNAUTHORIZED`, HTTP `401`/`403`, revoked token | **No** → Immediate Dead-Letter |
| `permanent` | `unrecoverable: true`, missing processor, HTTP `404`/`409`, SSRF blocked destination | **No** → Immediate Dead-Letter |

## 2. Bounded Exponential Backoff Schedule

`computeNextRetryAt(attemptNumber)` uses a strict capped schedule recorded in `background_jobs.next_retry_at`:

| Failed Attempt | Next Retry Delay |
| --- | --- |
| Attempt 1 | `1 minute` (`60,000 ms`) |
| Attempt 2 | `5 minutes` (`300,000 ms`) |
| Attempt 3 | `15 minutes` (`900,000 ms`) |
| Attempt 4+ | `1 hour` (`3,600,000 ms`, cap) |

## 3. Monotonic Progress & Stage Tracking

`recordJobStage({ jobId, stageName, progressPct, status, message, metadata })`:
- Clamps `progressPct` within `[0, 100]` and updates using SQL `GREATEST(progress_pct, $newPct)` so out-of-order workers can never regress displayed progress.
- Deduplicates consecutive identical `(stageName, status, message, progressPct)` updates so retries or polling loops do not flood `steps`.
- Recursively scrubs `metadata` via `sanitizeAuditDetails()` and sanitizes `message` via `sanitizeErrorSummary()` (stripping `postgresql://`, `redis://`, Bearer JWTs, `sbwh_`, `sbcal_`, credentials, stack traces, and local filesystem paths).

## 4. Safe Manual Retry & Attempt Lineage Preservation

Manual retries (`POST /api/jobs-queue/:id/retry`) and admin DLQ requeues (`POST /api/jobs-queue/admin/dead-letter/:id/requeue`) follow five invariants:
1. **Original row immutable:** The failed/dead-letter row retains its original error, `failure_category`, timestamps, and `attempts` count for auditing.
2. **Linked lineage:** A brand-new `background_jobs` row is inserted with `retry_of = original.id`, `retried_by = actor.userId`, and `retry_reason`.
3. **Idempotency:** Supplying `idempotencyKey` persists `retry:<originalId>:<key>` protected by the unique partial index `idx_background_jobs_idempotency`. Replays return HTTP `200` with `duplicate: true` without creating extra jobs.
4. **Concurrency guard:** Even without an idempotency key, retrying while a child row with `retry_of = original.id` is already `queued`, `running`, or `retrying` fails closed with HTTP `409`.
5. **Audit trail:** Every retry (`JOB_MANUAL_RETRY`), cancel (`JOB_CANCELLED`), admin requeue (`JOB_DLQ_REQUEUE`), and admin abandon (`JOB_DLQ_ABANDON`) writes a structured entry into the immutable `audit_log` table (`source_module = 'async_jobs'`).

## 5. Dead-Letter Abandonment

Administrators may resolve permanently broken DLQ entries via `POST /api/jobs-queue/admin/dead-letter/:id/abandon` with optional operator notes. Abandonment is transactional (`SELECT ... FOR UPDATE`), records `abandoned_at`, `abandoned_by`, and `admin_notes`, logs `JOB_DLQ_ABANDON` atomically via `logCriticalAudit`, and broadcasts `job.abandoned` via SSE.
