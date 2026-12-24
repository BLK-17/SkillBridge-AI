# SkillBridge AI — Phase 3 Database Environment Readiness Report

> **Date:** 2026-12-24  
> **Scope:** Read-only local environment inspection, existing SQL migration safety audit, test-readiness status, and planned `033`–`040` database foundation dependency plan.  
> **Safety:** Zero databases were created, modified, dropped, or migrated; Docker Desktop was **not** started; PostgreSQL was **not** silently installed; no `.env` file or credentials were created or exposed; no `033+` migration files were created; no Git operations were executed.

---

## 1. Executive Verdict

**BLOCKED FOR LIVE DATABASE EXECUTION — READY FOR DEVELOPER SETUP & PLAN APPROVAL.**

- **Local PostgreSQL is currently unavailable** on this Windows 11 host (neither native PostgreSQL nor a running Docker Desktop engine is present).
- All **31 existing SQL migration scripts** (`schema.sql`, `002`–`006`, `008`–`032`, **68 distinct tables**) passed static safety auditing with **zero destructive statements**.
- Complete setup instructions for all 3 safe local options are provided in [POSTGRES_SETUP_GUIDE.md](./POSTGRES_SETUP_GUIDE.md).
- Per the Phase 3 stop condition, work stops here until a local PostgreSQL instance and local `.env` credentials are configured and the migration plan below is approved.

---

## 2. Environment Inspection Summary

| Inspection Item | Verified Finding |
|---|---|
| Operating System | Microsoft Windows 11 Home (`Microsoft Windows NT 10.0.26300.0`, Version `10.0.26300`, 64-bit) |
| Native PostgreSQL Binaries | **Not installed** — none of `psql`, `pg_ctl`, `pg_isready`, `postgres`, `initdb`, `createdb`, `pg_dump` found on `PATH`; no directories in `C:\Program Files\PostgreSQL`, `C:\Program Files (x86)\PostgreSQL`, `%USERPROFILE%\scoop\apps\postgresql`, `C:\tools`, `C:\PostgreSQL` |
| PostgreSQL Windows Services | **None** |
| Docker Desktop | Installed at `C:\Program Files\Docker\Docker\resources\bin\docker.exe` (**Docker `29.10.1`, build `c48360f`**); `com.docker.service` is **Stopped** (`StartType: Manual`); `docker info` fails with `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine` |
| WSL2 | `WSLService` is **Running** (`Automatic`); `docker-desktop` WSL2 distro is **Stopped** |
| Ports `5432` and `5433` | **Free** (no TCP listeners; `127.0.0.1:5432` connection test returned `False`) |
| Existing Env Files / Shell Vars | Only `.env.example` exists (no `.env`, `apps/api/.env`, or `.env.docker`). Zero `DATABASE*`, `DB_*`, `PG*`, `POSTGRES*`, `REDIS*`, `SMTP*`, or `NODE_ENV` variables set in the shell session |
| Database Client Library | `pg` **`8.23.0`** installed (`apps/api/package.json` declares `^8.23.0`); `node v22.23.2`, `npm 12.0.2` |
| Package Installer | `winget.exe` available at `C:\Users\91903\AppData\Local\Microsoft\WindowsApps\winget.exe` |
| Existing Repo DB Tooling | `docker-compose.yml` (`postgres:18.6-alpine` on `127.0.0.1:${DOCKER_POSTGRES_PORT:-15432}:5432`, volume `postgres18_data:/var/lib/postgresql`, `migrate` service running `node apps/api/src/initDb.js`), `Start-Docker.cmd`, `scripts/start-docker.mjs`, `scripts/backup-docker-data.mjs`, `scripts/verify-docker-migrations.mjs`, `scripts/local-postgres.mjs` (embedded PG package not yet installed under `.local-runtime`) |
| Historical Note | `docs/runtime-and-database-readiness.md` notes earlier Docker runs on `127.0.0.1:15432` are separate from native Windows PG |

---

## 3. Existing SQL Migration Safety Audit (`apps/api/src/sql/`)

| Audit Check | Result |
|---|---|
| Total SQL Files | **31 files** (`schema.sql`, `002`–`006`, `008`–`032`; numbers `001` and `007` are absent). *(Correction: Phase 1 docs stated "32 SQL files"; `SQL_FILES` in `apps/api/src/initDb.js` L9–41 lists all 31 files exactly once.)* |
| Unique Tables | **68 distinct tables** (71 `CREATE TABLE IF NOT EXISTS` blocks; 3 mock-interview tables appear in both `schema.sql` and `009_mock_interviews.sql`) |
| Destructive DDL / DML Scan | **0 occurrences** of `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, `DROP DATABASE`, `DROP SCHEMA`, `DROP COLUMN`, `ALTER USER`, or `GRANT` |
| PostgreSQL Extensions | Only `CREATE EXTENSION IF NOT EXISTS pgcrypto;` (4 occurrences: `schema.sql`, `002_lmi_foundation.sql`, `006_demo_users.sql`, `021_performance_indexes.sql`) |
| Idempotent Constraint/Trigger Updates | `14` occurrences of `DROP CONSTRAINT` / `DROP TRIGGER` (used to recreate `CHECK` constraints/triggers safely, e.g., `users_role_check` in `028_admin_notifications_support.sql`) |
| Migration Runner Safety (`initDb.js`) | Serialized with PostgreSQL advisory lock `834725109`; ledger table `skillbridge_migrations` skips already-applied files; each script runs in its own `BEGIN` / `COMMIT` / `ROLLBACK` transaction |
| Production Seed Guard | `initDb.js` L54 skips `004_lmi_demand_data.sql` and `006_demo_users.sql` when `NODE_ENV === 'production'`; lines 63–65 also baseline `004` without duplicating `source='industry_demo'` rows |
| Connection & TLS Safety (`db.js`) | Supports `DATABASE_URL` (enforcing `rejectUnauthorized: true` TLS on `.render.com` / `sslmode=require|verify-ca|verify-full` unless `DB_SSL=false` or internal host) or discrete `DB_*` vars; defaults `statement_timeout` to `30000` ms |
| Config Hygiene Finding | `apps/api/src/services/db.js` L76 provides a hardcoded local fallback password when neither `DATABASE_URL` nor `DB_PASSWORD` is set (value intentionally omitted here). Developers must always set `DB_PASSWORD` explicitly in `.env` |

**Conclusion:** Existing migrations `schema.sql`–`032` are safe to run against a fresh or existing **local** PostgreSQL 18 database (`skillbridge` / `skillbridge_test`). Do **not** run them against production without explicit release approval and backup.

---

## 4. Database-Backed Test Execution Status

**0 live PostgreSQL integration tests were executed in Phase 3** because neither native PostgreSQL nor Docker Engine is running on this machine. No unexecuted test is claimed as passed.

### 4.1 Suites That Failed in Phase 2 Strictly Due to Missing PostgreSQL (6 failing tests)
| Test File | Failed Tests | Root Cause |
|---|---|---|
| `apps/api/src/tests/careerOutcomeService.test.js` | 3 | `ECONNREFUSED` (`127.0.0.1:5432`) |
| `apps/api/src/tests/careerSimulationService.test.js` | 2 | `ECONNREFUSED` (`127.0.0.1:5432`) |
| `apps/api/src/tests/securityMiddleware.test.js` | 1 | HTTP `503` from DB-backed `isTokenRevoked` check |

### 4.2 Additional Live-PG API Suites Deferred Until Local DB Is Up (22 suites)
- `api.test.js`
- `aiEngine.test.js`
- `codingJudgeAcceptance.test.js`
- `codingPlatform.test.js`
- `enrollmentInput.test.js`
- `institutionalIntelligenceService.test.js`
- `interviewVoiceFlow.test.js`
- `jobsGithub.test.js`
- `majorUpdates.test.js`
- `multiProcessSecurity.test.js`
- `phase10Integrity.test.js`
- `phase6WeakSkill.test.js`
- `practiceAssessments.test.js`
- `projectWorkflow.test.js`
- `readinessSecurity.test.js`
- `resumePlatform.test.js`
- `securityAudit.test.js`
- `skillEvidenceService.test.js`
- `skillIntelligenceService.test.js`
- `studentCareer.test.js`
- `swarmE2eAcceptance.test.js`
- `ultraAudit.test.js`

*(Previously verified non-DB baselines from Phase 2 remain unchanged: `apps/api` syntax check `139/139`, `typecheck:contracts` exit `0`, `apps/web` lint exit `0`, `vite build` exit `0`, `apps/web` tests `164/164`, targeted API stabilization tests `11/11`.)*

---

## 5. Planned Database Foundation — Migration Dependency & Execution Plan (`033`–`040`)

> **No migration files have been created yet.** This plan orders all required schema changes from `docs/phase1-analysis/DATABASE_ANALYSIS.md` so foreign keys, `CHECK` constraints, and shared bridge tables land cleanly before module implementation.

### 5.1 Dependency Graph

```mermaid
flowchart TD
    M032["Existing schema.sql–032 (68 tables)"] --> M033["033_roles_and_academic_profiles.sql"]
    M032 --> M034["034_audit_and_background_jobs_foundation.sql"]
    M033 --> M035["035_remediation_tasks.sql"]
    M033 --> M036["036_placement_drives_stages_and_offers.sql"]
    M035 --> M037["037_mock_interview_rubric_extensions.sql"]
    M033 --> M038["038_evidence_packets_and_github_telemetry.sql"]
    M035 --> M039["039_faculty_annotations_and_office_hours.sql"]
    M033 --> M040["040_cohort_drift_and_webhooks.sql"]
    M034 --> M040
    M036 --> M040
```

### 5.2 Sequential Execution Plan

| Order | Planned Migration File | Target Tables (`ALTER` / **NEW**) | Key Additions, Constraints & Indexes | Prerequisite / Module Unlocked |
|---|---|---|---|---|
| 1 | `033_roles_and_academic_profiles.sql` | `ALTER users`, `ALTER platform_announcements`, `ALTER student_profiles` | Add `'faculty'` to `users.role` & announcement target `CHECK` constraints. Add `cgpa NUMERIC(4,2) CHECK (cgpa BETWEEN 0 AND 10)`, `active_backlogs INTEGER DEFAULT 0 CHECK (active_backlogs >= 0)`, `cohort_year INTEGER`, `enrollment_number TEXT`, `tier1_placed BOOLEAN DEFAULT FALSE`. Indexes on `(branch, cgpa, active_backlogs)` and `(cohort_year)`. | Unlocks Faculty RBAC & academic eligibility across M1, M4, M5 |
| 2 | `034_audit_and_background_jobs_foundation.sql` | `ALTER audit_log`, `ALTER background_jobs`, **NEW** `system_maintenance_runs` | `audit_log`: add `status`, `request_id`, `latency_ms`, `retention_expires_at`; indexes `(created_at DESC)` and `(action, user_role, created_at DESC)`. `background_jobs`: add `user_id FK`, `entity_type`, `entity_id`, `progress_pct`, `steps JSONB`, `worker_id`, `lease_expires_at`, `heartbeat_at`, `retry_of FK`, expand status to include `'dead_letter'`; indexes `(user_id, created_at DESC)` and partial `WHERE status = 'running'`. `system_maintenance_runs`: retention/cleanup & health job telemetry. | Unlocks M7 (Audit Viewer) & M8 (Async Job Queue / Retry UI, mirroring `coding_judge_jobs` `032` pattern) |
| 3 | `035_remediation_tasks.sql` | **NEW** `remediation_tasks` | Shared action queue `(id, student_id FK, created_by_id FK, source_type ['mock_interview','faculty_review','drift_alert'], source_id, title, description, skill_id FK, estimated_minutes, due_at, status ['pending','in_progress','completed','dismissed'], roadmap_node_id FK)`. Index `(student_id, status, due_at)`. | Shared bridge between M2 (Mock Interview), M4 (Faculty Review), and M5 (Drift Alerts) |
| 4 | `036_placement_drives_stages_and_offers.sql` | `ALTER placement_drives`, `ALTER placement_drive_registrations`, **NEW** `placement_drive_stage_events`, **NEW** `placement_offers` | `placement_drives`: `min_cgpa`, `max_active_backlogs`, `eligible_branches JSONB`, `drive_tier`, `is_ppo_eligible`, `min_skill_confidence`. `placement_drive_registrations`: expand stage `CHECK` (`applied`, `shortlisted`, `oa`, `technical`, `hr`, `offer_extended`, `ppo_accepted`, `rejected`, `withdrawn`), add `current_stage`, `eligibility_snapshot JSONB`, unique `(drive_id, student_id)` check/index. `placement_drive_stage_events`: immutable stage history. `placement_offers`: `offer_type`, `ctc_lpa`, `tier`, `status`, `conflict_blocked_after`, `lmi_synced_at`, partial unique/index `placement_offers(student_id) WHERE status = 'accepted'`. | M1 (Placement Drive & Offer Tracker) |
| 5 | `037_mock_interview_rubric_extensions.sql` | `ALTER interview_sessions` | Support `DSA` interview type; add `rubric_breakdown JSONB` (efficiency, tradeoff, clarity scores). | M2 (Mock Interview & Rubric Engine) |
| 6 | `038_evidence_packets_and_github_telemetry.sql` | `ALTER github_connections`, `ALTER digital_certificates`, `ALTER job_applications`, **NEW** `evidence_packets`, **NEW** `evidence_packet_access_logs` | `github_connections`: `commit_telemetry JSONB`. `digital_certificates`: `evidence_source`, `source_record_id`. `job_applications`: add FK on `resume_id REFERENCES resumes(id) ON DELETE SET NULL` (after checking orphan rows). `evidence_packets`: `verification_token UNIQUE`, `passcode_hash`, `evidence_summary JSONB`, `expires_at`, `revoked_at`, `view_count` + partial index `WHERE revoked_at IS NULL`. `evidence_packet_access_logs`: viewer/IP/status audit index `(packet_id, accessed_at DESC)`. | M3 (Recruiter Shortlist & Evidence Packets) |
| 7 | `039_faculty_annotations_and_office_hours.sql` | **NEW** `mentor_annotations`, **NEW** `office_hour_slots`, **NEW** `office_hour_bookings` | `mentor_annotations` indexed by `(student_id, target_type, target_id)`; `office_hour_slots` owned by faculty; `office_hour_bookings` with unique active booking constraint per `(slot_id, student_id)`. | M4 (Faculty Review & Office Hours) |
| 8 | `040_cohort_drift_and_webhooks.sql` | **NEW** `cohort_drift_alerts`, **NEW** `curriculum_interventions`, **NEW** `webhook_endpoints`, **NEW** `webhook_deliveries`, **NEW** `calendar_feed_tokens` | Drift alerts unique `(college_user_id, cohort_branch, skill_id, snapshot_week)`; interventions linked to drift alerts; webhook deliveries indexed `(status, next_retry_at) WHERE status = 'pending'`; calendar feed tokens stored hashed (`token_hash UNIQUE`). | M5 (Cohort Drift Alerts) & M6 (Webhook, Export & iCal Connectors) |

### 5.3 Architectural Decision Gates (Confirm Before Phase 4 Implementation)
1. **Queue Backend (M8):** Extend the proven PostgreSQL `FOR UPDATE SKIP LOCKED` lease/heartbeat/dead-letter pattern (`032` `coding_judge_jobs`) onto `background_jobs` (`034`) — **recommended for zero extra infra** — vs. adding Redis + BullMQ.
2. **Vector Skill Taxonomy (M5 optional):** Enable `pgvector` inside PostgreSQL (requires a `pgvector`-enabled Postgres image, not stock `postgres:18.6-alpine`) vs. wiring the existing optional `qdrant:v1.15.0` container in `docker-compose.yml` (`profiles: [optional-tools]`), vs. staying on relational `skills`/`skill_aliases`/`skill_relationships` initially.
3. **`assessments` Verification Tier:** Confirm whether `033` or `037` should also add `verification_tier` (`self_reported` / `proctored` / `coding_verified` / `mentor_verified`) to `assessments` to support M1 skill-confidence & M3 evidence-packet provenance.

---

## 6. Remaining Blockers & Delivery Archive Note

| Blocker | Action Required |
|---|---|
| Local PostgreSQL unavailable | Start Docker Desktop (Option 1 — recommended), install native PostgreSQL 18 (Option 2), or install embedded PG (Option 3) per [POSTGRES_SETUP_GUIDE.md](./POSTGRES_SETUP_GUIDE.md) |
| No local `.env` / DB credentials | Copy `.env.example` → `.env` with unique local `POSTGRES_PASSWORD`/`DB_PASSWORD` and 32+ char `JWT_SECRET` (never commit) |
| Dedicated `skillbridge_test` DB not created | Create `skillbridge_test` locally and run the 3 blocked + 22 deferred live-PG suites |
| `033`–`040` approval & decision gates | Review §5 above and confirm queue/vector/`assessments` decisions before creating migrations |
| Delivery Archive (`AGENTS.md`) | `../SkillBridge-AI-Complete.zip` was **not** refreshed because no offline local PostgreSQL snapshot exists yet; create/refresh it once local PostgreSQL is provisioned and offline-stopped |

---

## 7. Next Steps (Waiting for Approval)

1. Follow [POSTGRES_SETUP_GUIDE.md](./POSTGRES_SETUP_GUIDE.md) to bring up local PostgreSQL 18 and create `skillbridge_test`.
2. Re-run Phase 3 DB-backed tests (3 failed + 22 deferred suites) and record actual results.
3. Confirm the §5.2 migration order and §5.3 architectural decisions before beginning `033`–`040` foundation migration implementation.

**STOPPED per Phase 3 instructions. No migrations created; no extension modules started; no Git changes performed.**
