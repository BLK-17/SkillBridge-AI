# SkillBridge AI — Architecture Decisions (Phase 3 Foundation Lock)

> **Date:** 2026-12-24  
> **Status:** Adopted in architecture plan — **implementation deferred** until Phase 3 live-PG fixture verification completes and foundation migrations `033`–`040` are approved.  
> **Scope:** Locks the three decision gates raised in [DATABASE_READINESS_REPORT.md](./DATABASE_READINESS_REPORT.md) §5.3 without modifying application behavior, `docker-compose.yml`, or database schemas yet.

---

## Decision A — Background Processing & Async Job Architecture

### Decision
- **Preserve the existing PostgreSQL Coding Arena queue** (`coding_judge_jobs` from `032_coding_v6_durable_queue_private_eval.sql`, dispatched by `startJudgeDispatcher()` in `apps/api/src/server.js`) **unchanged**.
- **Adopt Redis + BullMQ** for **new general-purpose asynchronous workloads**: AI processing (resume parsing, embeddings generation, cohort drift analysis, mock-interview enrichment), outbound email delivery (`notificationService.js`), outbound webhooks (`Module 6`), and scheduled maintenance/export jobs.
- **Implement a clean queue adapter boundary** (`jobQueue` interface) so business services enqueue/query jobs without coupling directly to BullMQ internals.

### Reasoning
- `coding_judge_jobs` already runs durably in production with `FOR UPDATE SKIP LOCKED`, leases, heartbeats, cancellation, idempotency, retry lineage, SSE streaming, and dead-letter handling — rewriting it adds risk without solving a gap.
- `background_jobs` (`021_performance_indexes.sql` + `apps/api/src/services/jobQueue.js`) currently has **no runtime consumer loop** and lacks lease/heartbeat/progress tracking. Using Redis + BullMQ for new general-purpose async jobs aligns with the SIH26134 PDF architecture while giving built-in delayed jobs, repeatable/cron schedules (weekly cohort drift), exponential backoff, concurrency controls, pause/retry APIs, and clean dead-letter queues.

### Current Codebase State (Verified)
- `redis`, `ioredis`, and `bullmq` are **not yet installed** in `package.json` or `apps/api/package.json`.
- `docker-compose.yml` does **not yet define a `redis` service**.
- `background_jobs` (`021`) exists in PostgreSQL and will serve as the **durable status/UI projection table** (user-scoped job progress, step logs, retry history, and audit linkage) alongside Redis/BullMQ so the Module 8 Async Job Status & Worker Retry UI remains queryable even after BullMQ retains/expires completed Redis keys.

### Integration & Adapter Strategy (For Foundation Phase)
1. **Queue Adapter Interface** (wrapping `apps/api/src/services/jobQueue.js`):
   - `enqueue({ queueName, jobType, userId, entityType, entityId, payload, attempts, backoff, delayMs, idempotencyKey })`
   - `getJobStatus(jobId, userId)` (reads PostgreSQL projection first, falls back/reconciles with BullMQ state)
   - `retryJob(jobId, actor)` (enqueues retry lineage `retry_of`, resets projection state, emits audit event)
   - `cancelJob(jobId, actor)`
2. **Dedicated BullMQ Queues:**
   - `ai-processing` (resume parsing, skill-graph embeddings, report generation)
   - `notifications-email` (gated on `SMTP_HOST` configuration so jobs are never silently stranded!)
   - `webhooks-outbound` (exponential backoff + signed HMAC payload + `webhook_deliveries` logging)
   - `cohort-analytics` (repeatable weekly drift & retention cleanup jobs)
3. **Durable Tracking, Retries & Failure Handling:**
   - PostgreSQL `background_jobs` mirror stores `user_id`, `queue_name`, `external_job_id` (BullMQ ID), `entity_type`, `entity_id`, `status` (`queued` / `running` / `completed` / `failed` / `dead_letter` / `cancelled`), `progress_pct`, `steps JSONB`, `attempts`, `max_attempts`, `last_error`, `retry_of`, `started_at`, `finished_at`, `heartbeat_at`.
   - Default BullMQ retry policy: `attempts: 3`, `backoff: { type: 'exponential', delay: 2000 }`, terminal failures move to `dead_letter` projection for manual Admin/owner retry.
   - Separate worker entrypoint (`apps/api/src/worker.js` or worker container) so heavy AI/webhook jobs cannot block Express HTTP threads.
   - Graceful fallback behavior for local/CI unit tests without Redis: injectable mock/memory adapter (`QUEUE_BACKEND=bullmq|memory`, never silent memory fallback in `NODE_ENV=production`).
4. **Operational Prerequisite:** Provision Redis locally (add `redis:7-alpine` service with persistence & loopback port in `docker-compose.yml` during the foundation phase) and managed Redis on Render / production before enabling BullMQ workers in prod.

---

## Decision B — Skill Intelligence & Vector Search Architecture

### Decision
- **PostgreSQL relational skill tables remain the canonical source of truth** (`skills`, `skill_aliases`, `skill_relationships`, `job_posting_skills`, `course_skill_mappings`, `user_skills`, `skill_demand_scores`).
- **Adopt `pgvector` inside PostgreSQL** for semantic skill retrieval, job-description matching, and drift-alert clustering — **only after verifying compatible PostgreSQL 18 `pgvector` extension availability**.
- **Do NOT introduce Qdrant at this stage.** Leave the existing optional `qdrant` service inside `docker-compose.yml` (`profiles: [optional-tools]`) unused/dormant so it can be revisited later only if corpus scale requires a dedicated vector cluster.
- **Keep the retrieval interface extensible** behind a thin `skillVectorStore` adapter (`upsertEmbeddings`, `searchSimilarSkills`, `searchSimilarRolePostings`).

### Reasoning
- Keeping canonical IDs, foreign keys, aliases, relationships, and vector embeddings inside **one transactional PostgreSQL database** eliminates dual-write drift, simplifies backups (`pg_dump`), keeps Render infrastructure lean, and enables hybrid SQL + cosine-similarity queries (`WHERE skill_id IN (...) ORDER BY embedding <=> $1`).
- SkillBridge's core skill taxonomy size (dozens to low thousands of canonical skills/aliases and job postings) fits comfortably within `pgvector` HNSW indexes with sub-millisecond recall.

### Verification Status & PostgreSQL 18 Extension Requirement
- **Live extension check (VERIFIED on `skillbridge-ai-postgres-1`, `postgres:18.6-alpine`):**
  ```sql
  SELECT name, default_version, installed_version, comment
  FROM pg_available_extensions
  WHERE name IN ('vector', 'pgcrypto') OR name ILIKE '%vec%'
  ORDER BY name;
  ```
  Result: **`pgcrypto` (`1.4`, installed)** — **`vector` (`pgvector`) is NOT AVAILABLE** in the current stock `postgres:18.6-alpine` image (`1 row` returned).
- **Required Action Before Enabling `pgvector` Migrations:**
  1. Plan switching the Docker Postgres image in `docker-compose.yml` to a compatible **`pgvector/pgvector:pg18`** image (and confirm `pgvector` availability on the target Render PostgreSQL 18 instance) — **after** taking a verified logical backup (`scripts/backup-docker-data.mjs`) so `postgres18_data` is preserved safely.
  2. Do **not** emit `CREATE EXTENSION IF NOT EXISTS vector;` in migration SQL until verified available in both dev and production PostgreSQL 18 instances.
  3. Keep core relational flows (`skills`, `skill_aliases`, `skill_relationships`) working cleanly when embeddings are absent, backfilling embeddings asynchronously via BullMQ `ai-processing` once `pgvector` is live.

---

## Decision C — Server-Controlled Assessment Verification Levels

### Decision
Standardize **three server-controlled verification levels** for assessments and derived skill/credential evidence:

| Level | Meaning | Who / What May Assign It | Eligible For Verified Certificate? |
|---|---|---|---|
| `self_reported` | Student-entered assessment score or self-attestation (`POST /api/students/me/assessments`) | Default for all student-submitted records | **No** (`403 CERTIFICATE_INELIGIBLE`) |
| `server_verified` | Graded strictly server-side from hidden/canonical keys or deterministic execution (`server_practice_v1`, accepted `coding_submission`, approved `project_review`, completed scored `interview_session`) | Trusted backend grading/review services only | **Yes** (subject to Phase 2 score/status rules, e.g., `>= 60%`, `'accepted'`, `'approved'`) |
| `proctored_verified` | Server-graded inside a proctored/monitored session with integrity telemetry (e.g., tab-switch/focus audit, session lock, verified identity/window constraints) | Trusted backend proctoring finalization workflow only | **Yes** (highest trust tier for M1 eligibility & M3 recruiter evidence packets) |

### Security Requirements (Non-Negotiable)
1. **Default all new self-reported submissions to `self_reported`.**
2. **Never trust verification levels supplied by frontend requests.** Strip `verificationLevel` / `verification_level` / `verificationTier` / `verification_tier` (in addition to the 14 reserved trust keys already stripped in `apps/api/src/routes/student.js` during Phase 2: `verified`, `serverGraded`, `grader`, `issuer`, `verificationCode`, etc.) from every client-controlled payload.
3. **Database enforcement (planned for foundation migration `033+` — NOT created yet):** Add `verification_level TEXT NOT NULL DEFAULT 'self_reported' CHECK (verification_level IN ('self_reported', 'server_verified', 'proctored_verified'))` to `assessments`, backfill existing `metadata->>'source' = 'server_practice_v1'` rows to `'server_verified'` (never blindly upgrading unknown/legacy rows), and index `(user_id, verification_level, completed_at DESC)`.
4. **Preserve Phase 2 certificate security:** `certificateService.js` (`issueDigitalCertificate`) continues deriving `title`, `skill_name`, `score`, `evidence_type`, and verification provenance strictly from PostgreSQL, rejecting `self_reported` records (`403`), rejecting duplicate active certificates (`409`), and keeping `GET /api/certificates/verify/:code` PII-free.
5. **Module 1 & Module 3 alignment:** Placement drive eligibility (`min_skill_confidence` / verified-skill gates) and recruiter evidence packets expose exact `verification_level` counts without conflating `self_reported` scores with `server_verified` or `proctored_verified` credentials.

---

## Summary Table

| Decision Gate | Selected Architecture | Key Next Step (After Approval) |
|---|---|---|
| A. Async Queues | Keep PostgreSQL `coding_judge_jobs` (`032`) + add **Redis + BullMQ** via adapter & PG `background_jobs` projection | Add `redis:7-alpine` in Compose, install `bullmq` + `ioredis`, define adapter + worker entrypoint |
| B. Vector Search | Canonical PostgreSQL relational skills + **`pgvector`** (no Qdrant now) | Verify `pg_available_extensions` on PG 18 once Docker is running; plan `pgvector/pgvector:pg18` if stock Alpine lacks it |
| C. Assessment Trust | `self_reported` / `server_verified` / `proctored_verified` (strictly server-controlled) | Add `assessments.verification_level` column + backfill in foundation migration `033+`; strip client keys in routes |
