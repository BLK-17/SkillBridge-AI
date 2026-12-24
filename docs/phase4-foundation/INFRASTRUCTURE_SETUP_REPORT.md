# SkillBridge AI — Phase 4 Infrastructure Setup Report

> **Date:** 2026-12-24  
> **Scope:** Logical backups, Docker Compose Redis 7 & `pgvector/pgvector:pg18` transition, host vs. container connection routing, BullMQ adapter + worker architecture, and live health checks.  
> **Safety:** Original `skillbridge-ai_postgres18_data` volume preserved untouched; zero secrets exposed; zero public Redis/Postgres ports; zero production changes; zero Git commits/pushes.

---

## 1. Pre-Transition Logical Backups (Task 1)

Taken from `skillbridge-ai-postgres-1` (`postgres:18.6-alpine`) **before** any image change and verified with `pg_restore --list`:

| Database | Backup File (`backups/postgres-phase4/`) | Timestamp (UTC) | Bytes | SHA-256 | `pg_restore --list` |
|---|---|---|---:|---|---|
| `skillbridge` | `skillbridge_20261224T081802Z.dump` | `20261224T081802Z` | `854` | `49779946d43a402fc6bcd2cc711a43d10ae30ed030fa4fdab2a209e5287b03fa` | Exit `0` (`15` TOC lines, `0` tables) |
| `skillbridge_test` | `skillbridge_test_20261224T081802Z.dump` | `20261224T081802Z` | `470902` | `7005b49a5ce32b5b6f1f56966def66a2186897180201b5a8a66711352afc3877` | Exit `0` (`474` TOC lines, `138` table defs, `69` `TABLE DATA`) |

- **Git exclusion:** Added `*.dump` and `backups/` to `.gitignore`. *(Note: this checkout has no `.git` directory, so `git check-ignore` returned exit `128` `not a git repository`; patterns are in place in `.gitignore`.)*

---

## 2. Docker Services & Volumes (`docker-compose.yml`)

| Container | Image | Port Binding | Volume | Health |
|---|---|---|---|---|
| `skillbridge-ai-postgres-1` | `pgvector/pgvector:pg18@sha256:63e9cea029fb69c2afb405eadc3e39e40d0619028d7745d203c04fd3352d3f2d` | `127.0.0.1:15432->5432/tcp` | `skillbridge-ai_postgres18_pgvector_data:/var/lib/postgresql` | **`healthy`** |
| `skillbridge-ai-redis-1` | `redis:7.4-alpine` | `127.0.0.1:16379->6379/tcp` | `skillbridge-ai_redis7_data:/data` | **`healthy`** |

### Preserved Docker Volumes (Zero Deletions)
- `skillbridge-ai_postgres18_data` — original `postgres:18.6-alpine` (musl) volume, **preserved completely untouched** for rollback.
- `skillbridge-ai_postgres18_pgvector_data` — dedicated Debian 13 (glibc) volume for `pgvector/pgvector:pg18` (`PostgreSQL 18.7`).
- `skillbridge-ai_redis7_data` — persistent AOF storage for `redis:7.4-alpine`.

### Why a New Volume Was Used (Collation Safety)
- `postgres:18.6-alpine` uses **musl libc**, whereas `pgvector/pgvector:pg18` uses **Debian GNU/Linux 13 (trixie) glibc**. Reusing a musl `PGDATA` directly inside glibc risks collation version mismatch/index corruption.
- Using `postgres18_pgvector_data` and restoring `skillbridge_test_20261224T081802Z.dump` with `pg_restore --exit-on-error --single-transaction` (`RESTORE_EXIT=0`) eliminated that risk while preserving `skillbridge-ai_postgres18_data` untouched.

---

## 3. Host vs. Docker Connection Configuration (No Secrets Printed)

| Setting | Windows Host (`.env`) | Docker Compose (`x-api-environment`) | `.env.example` |
|---|---|---|---|
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `15432` | `postgres` / `5432` | `localhost` / `5432` |
| `REDIS_HOST` / `REDIS_PORT` | `127.0.0.1` / `16379` | `redis` / `6379` | `127.0.0.1` / `16379` |
| `DOCKER_REDIS_PORT` | `16379` | `16379` (loopback only) | `16379` |
| `REDIS_PASSWORD` | Generated 64-char hex secret (local `.env` only) | `${REDIS_PASSWORD:?REDIS_PASSWORD must be set}` | Placeholder only |
| `REDIS_TLS` | `false` (external `rediss://` enforces `rejectUnauthorized: true`) | `"false"` | `false` |
| `QUEUE_BACKEND` | `bullmq` | `${QUEUE_BACKEND:-bullmq}` | `bullmq` |

- Unauthenticated Redis check confirmed: `NOAUTH Authentication required.`
- Authenticated Redis persistence check confirmed: `appendonly = yes` (`aof_enabled:1`), `redis_version:7.4.12`.
- `api` service `depends_on` updated to wait for `redis` healthy alongside `postgres` healthy and `migrate` completed.
- Coding Arena's PostgreSQL `coding_judge_jobs` dispatcher (`startJudgeDispatcher()`) remains **unchanged**.

---

## 4. Background Job Foundation Files Added / Updated

| File | Purpose |
|---|---|
| `apps/api/src/config/redis.js` | Host/Docker/`REDIS_URL` resolver, `rediss://` verified TLS, `maxRetriesPerRequest: null`, `checkRedisHealth()`, credential-free `getRedisConfigSummary()`. |
| `apps/api/src/services/queue/queues.js` | Canonical registry: `ai-processing`, `notifications-email`, `webhooks-outbound`, `cohort-analytics`, `maintenance`, `dead-letter`, plus default exponential backoff policies. |
| `apps/api/src/services/queue/bullmqAdapter.js` | Reusable `createBullMqManager()`: queue/worker registration, PostgreSQL `background_jobs` projection (`progress_pct`, `steps`, `worker_id`, `lease_expires_at`, `heartbeat_at`, `retry_of`, `dead_letter`), DLQ forwarding, `recoverStaleLeases()`, `retryJob()`, `cancelJob()`, `getQueueHealth()`, secret-scrubbed JSON structured logging, graceful shutdown. |
| `apps/api/src/worker.js` | Dedicated standalone BullMQ worker entrypoint (`npm --workspace apps/api run worker`) with `SIGINT`/`SIGTERM` graceful drain and stale-lease recovery on boot. Baseline `send_email_notification` (SMTP-gated, never fakes delivery) & `health_ping` handlers registered. |
| `apps/api/src/services/jobQueue.js` | Preserved all existing exports (`enqueueJob`, `processNextJob`, etc.) 100% intact; added `getQueueBackend()`, `enqueueManagedJob()`, and `getManagedQueueHealth()` adapter hooks. |
| `apps/api/src/tests/phase4Foundation.test.js` | Unit/contract tests for Redis config, full BullMQ adapter lifecycle, verification levels, faculty RBAC, and SQL safety audit. |
| `apps/api/src/tests/redisBullmqIntegration.test.js` | Live Redis 7.4 + BullMQ 6.9 + PostgreSQL `background_jobs` integration test (progress, transient retry recovery, exhaustion → `dead_letter` + DLQ, health probe, cleanup). |

---

## 5. `pgvector` Status & Production Note
- **Local (`skillbridge-ai-postgres-1`):** `pgvector` **`1.0.0`** installed and verified on **`skillbridge_test`** (`SELECT '[1,2,3]'::vector <=> '[1,2,4]'::vector` → `0.00853986601633272`).
- **Migrations `033`–`040`:** Intentionally do **not** contain `CREATE EXTENSION vector` yet so they remain portable until **Render PostgreSQL 18 `pgvector` availability** is confirmed before adding a dedicated `041_pgvector_skill_embeddings.sql` migration.
- **Canonical truth:** Relational tables (`skills`, `skill_aliases`, `skill_relationships`) remain the source of truth; Qdrant was **not** introduced.
