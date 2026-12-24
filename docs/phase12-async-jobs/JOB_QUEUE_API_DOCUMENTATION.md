# Module 8 — Unified Job Queue API Documentation

**Base Path:** `/api/jobs-queue`  
**Authentication:** Required on **every** endpoint (`Authorization: Bearer <JWT>`). Unauthenticated probes return HTTP `401`.  
**Error Envelope:** Standard SkillBridge structured envelope (`{ success: false, error: { code, message, details? }, requestId }`).

---

## 1. Access Control Matrix

| Role | List / Detail / History / SSE Scope | Manual Retry / Cancel | Admin Metrics & DLQ |
| --- | --- | --- | --- |
| `student` | Own jobs only (`user_id = self`) | Own eligible BullMQ jobs | `403 Forbidden` |
| `industry` | Own jobs only (`user_id = self`) | Own eligible BullMQ jobs | `403 Forbidden` |
| `college` | Own jobs + approved-enrolled students (`college_enrollments.status = 'approved'`) | Own eligible BullMQ jobs | `403 Forbidden` |
| `faculty` | Own jobs + approved-enrolled students in linked college (`faculty_profiles.college_user_id`) | Own eligible BullMQ jobs | `403 Forbidden` |
| `admin` | Platform-wide (both queues) | Any eligible BullMQ job | Full access |

---

## 2. Endpoints

### `GET /api/jobs-queue/events` — Real-Time SSE Stream
Streams role- and ownership-filtered job lifecycle events over Server-Sent Events.
- **Headers:** `Authorization: Bearer <JWT>`, optional `Last-Event-ID: <seq>` for ring-buffer replay (up to 200 recent events).
- **Events:**
  - `event: connected` — `{ connectedAt, latestEventId, heartbeatMs }`
  - `event: job` — `{ type: 'job.queued' | 'job.started' | 'job.progress' | 'job.completed' | 'job.retry_scheduled' | 'job.dead_letter' | 'job.retried' | 'job.cancelled' | 'job.abandoned', ts, job }`
  - Comment heartbeat `: keepalive` every `15s`.
- **Security:** Tokens are read exclusively from the `Authorization` header (never query strings). Clients should use `fetch()` streaming with automatic fallback to `GET /api/jobs-queue` polling every `15s`.

### `GET /api/jobs-queue` — Unified Paginated Job List
Combines `background_jobs` (`bullmq`) and `coding_judge_jobs` (`coding_judge_pg`).
- **Query Params:**
  - `sourceQueue`: `all` (default) | `bullmq` | `coding_judge_pg`
  - `status`: `queued` | `running` | `retrying` | `completed` | `failed` | `dead_letter` | `cancelled` | `abandoned`
  - `jobType`, `queueName`, `search`, `fromDate`, `toDate`
  - `page` (default `1`), `limit` (default `25`, max `100`)
- **Response (`200`):** `{ ok: true, items: JobDto[], summary: { total, queued, running, retrying, completed, failed, deadLetter, cancelled, abandoned }, pagination: { page, limit, total, totalPages } }`

### `GET /api/jobs-queue/:id` — Job Detail
Returns sanitized `JobDto` (`404` if missing, `403` if outside actor scope). Never returns raw `payload`, `last_error_stack`, credentials, tokens, or connection URIs. Non-admin responses omit `adminNotes`, `abandonedBy`, `retriedBy`, and `collegeUserId`.

### `GET /api/jobs-queue/:id/history` — Stage Timeline & Retry Lineage
Returns `{ ok: true, job, steps, attemptsChain }`. Walks recursive `retry_of` lineage (up to 25 linked attempts) for `background_jobs` or submission lifecycle events for `coding_judge_pg`.

### `POST /api/jobs-queue/:id/retry` — Safe Manual Retry
Rate-limited (`20 req/min` per user).
- **Body:** `{ reason?: string, idempotencyKey?: string }` (also accepts `Idempotency-Key` header).
- **Eligibility:** BullMQ jobs in `failed`, `dead_letter`, `retrying`, or `cancelled`.
- **Guards:**
  - `coding_judge_pg` → `422 VALIDATION_ERROR` (must use Coding Arena endpoints).
  - Non-owner non-admin → `403 FORBIDDEN`.
  - Ineligible status (e.g., `completed`, `running`, `queued`, `abandoned`) → `409 CONFLICT`.
  - Matching `idempotencyKey` already used → `200` `{ ok: true, duplicate: true, job }`.
  - Existing pending child retry (`retry_of = id` in `queued | running | retrying`) → `409 CONFLICT`.
- **Success (`202`):** Preserves original row untouched, inserts new linked row (`retry_of = original.id`), records `JOB_MANUAL_RETRY` in `audit_log`, emits SSE `job.retried`.

### `POST /api/jobs-queue/:id/cancel` — Cancel Eligible Job
Rate-limited (`20 req/min` per user). Owner or admin only; `queued` or `retrying` BullMQ jobs only (`409` otherwise). Logs `JOB_CANCELLED`.

---

## 3. Admin-Only Endpoints (`requireRole('admin')`)

### `GET /api/jobs-queue/admin/metrics`
Returns:
- `bullmq`: live Redis/BullMQ queue counts, Postgres projection breakdown, `staleLeasesCount`, `throughput24h` (`completed`, `failed`, `failureRatePct`, `avgDurationMs`, `deadLetterTotal`, `abandonedTotal`).
- `codingJudgePg`: counts by status across `coding_judge_jobs`.
- `workers`: heartbeat rows with server-computed `effectiveStatus` (`online` | `degraded` | `offline`), `isStale`, `heartbeatAgeMs`, and active/processed/failed counters.

### `GET /api/jobs-queue/admin/dead-letter`
Paginated list of `dead_letter`, `failed`, and `abandoned` BullMQ jobs. Filterable by `status`, `failureCategory`, and `queueName`.

### `POST /api/jobs-queue/admin/dead-letter/:id/requeue`
Rate-limited (`30 req/min` per admin). Creates linked retry attempt (`retry_of`), records optional `admin_notes` on the original row, logs critical audit event `JOB_DLQ_REQUEUE`.

### `POST /api/jobs-queue/admin/dead-letter/:id/abandon`
Rate-limited (`30 req/min` per admin). Transactionally marks `failed | dead_letter | retrying` jobs as `abandoned` with `abandoned_by`, `abandoned_at`, `admin_notes`, logs critical audit event `JOB_DLQ_ABANDON`, and emits SSE `job.abandoned`.
