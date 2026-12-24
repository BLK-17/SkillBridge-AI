# SkillBridge AI — Database & Infrastructure Architecture Analysis (`SIH26134` · Phase 1)

> **Scope:** Read-only audit of all **32 SQL scripts** (`schema.sql` + `002`–`006`, `008`–`032`), `apps/api/src/initDb.js`, `docker-compose.yml`, and services touching persistence or queues. **Zero database mutations were performed.**

---

## 1. Current Persistence & Queue Architecture

### 1.1 Verified Runtime Databases & Queues vs PDF Specification

| Specification Component | PDF Requirement (`SkillBridge-AI.pdf`) | Verified Actual State in Codebase | Gap Assessment |
|---|---|---|---|
| **Relational Store** | PostgreSQL primary system of record | **PostgreSQL 18 (`postgres:18.6-alpine`)**, `pg ^8.23.0` pool; **68 distinct tables** across **32 SQL files** | **Strong core.** Reusable across all new modules via sequential migrations `033+`. |
| **Migration Runner** | Deterministic schema versioning | `apps/api/src/initDb.js` runs `schema.sql` then `002`–`032` sequentially inside `skillbridge_migrations` under PostgreSQL advisory lock `834725109` | **Reusable.** Note missing migration numbers `001` & `007`, and `docs/ARCHITECTURE.md` stops at `028`. |
| **Task Queues & Workers** | Redis + BullMQ workers for resume parsing, embeddings, gap scoring, retries | **Redis & BullMQ are absent (`0%`).** Split into two patterns:<br>1. `coding_judge_jobs` (`032`): active PostgreSQL `FOR UPDATE SKIP LOCKED` queue with leases, heartbeats, SSE & dead-letter handling.<br>2. `background_jobs` (`021` + `jobQueue.js`): **orphaned** — `notificationService.js` enqueues `'send_email_notification'`, **no worker consumes it**. | **Major gap.** Must either run a unified PG worker pool (extending `021` + `032` pattern) or introduce Redis + BullMQ per spec, plus SMTP/webhook workers. |
| **Vector Skill Taxonomy** | Vector-based skill taxonomy / semantic skill matching | **Not wired.** `qdrant:v1.15.0` and `mongo:7` sit under `docker-compose.yml` `profiles: [optional-tools]` unused by `apps/api`. Skill resolution relies on relational `skills`, `skill_aliases`, `skill_relationships` + keyword rules (`nlpService.js`). | **Gap.** Python prototypes (`services/rag_chatbot` 64-D blake2b + FAISS over 8 strings; `services/ai` TF-IDF) are disconnected. Semantic skill taxonomy requires `pgvector` or active Qdrant indexing of canonical `skills`. |

---

## 2. Existing Database Schema Inventory (68 Distinct Tables)

Verified directly from `apps/api/src/sql/`:

1. **Core Identity, Profiles & Roadmaps (`schema.sql`, `012`, `013`, `014`, `028`):**
   - `users` (`role CHECK ('student','college','industry','admin')` updated in `028`, `is_active`), `student_profiles` (`+ talent_visible`), `college_profiles`, `industry_profiles`, `skills`, `user_skills`, `assessments`, `roadmaps`, `roadmap_nodes`, `roadmap_edges`, `demand_signals`.
2. **Labour Market Intelligence (`002`, `003`, `004`):**
   - `districts` (`state DEFAULT 'Maharashtra'`), `job_roles`, `job_postings`, `job_posting_skills`, `skill_aliases`, `skill_relationships`, `employer_surveys`, `placement_outcomes`, `skill_demand_scores`.
3. **Institutional Curriculum, Enrollment & Reviews (`005`, `008`, `010`, `011`, `017`, `018`):**
   - `college_courses`, `course_skill_mappings`, `audit_log`, `alignment_snapshots`, `student_project_progress` (`+ reviewer_id, revision, pilot_consent`), `project_reviews`, `project_review_skills`, `college_verifications`, `college_enrollment_invitations`, `college_enrollments`, `enrollment_events`, `college_verification_events`.
4. **Mock Interviews (`schema.sql`, `009`, `015`, `019`):**
   - `interview_sessions` (`+ difficulty, duration, tab_switch_count, exit_warning_count, termination_reason, ended_at, evaluation_report`), `interview_questions`, `interview_responses` (`+ weak_skills`).
5. **Security, Telemetry & Queueing (`016`, `020`, `021`):**
   - `revoked_access_tokens`, `security_rate_windows`, `ai_generation_leases`, `ai_usage_logs`, `background_jobs`.
6. **Student Productivity, Resumes, Coding, Jobs, Credentials & Governance (`022`–`032`):**
   - `learning_goals`, `student_saved_recommendations`, `resumes`, `resume_versions`, `coding_problems`, `coding_submissions`, `coding_contests`, `coding_contest_entries`, `coding_problem_test_cases`, `coding_bookmarks`, `coding_problem_votes`, `coding_problem_feedback`, `coding_drafts`, `coding_judge_jobs`, `coding_private_evaluations`, `job_applications`, `github_connections`, `college_companies`, `placement_drives`, `placement_drive_registrations`, `digital_certificates`, `gamification_profiles`, `gamification_xp_events`, `gamification_challenge_progress`, `notifications`, `notification_preferences`, `support_tickets`, `platform_announcements`.

---

## 3. Reusable Tables vs Missing Schema Changes

```mermaid
erDiagram
    USERS ||--o| STUDENT_PROFILES : "has (+cgpa, active_backlogs)"
    USERS ||--o{ PLACEMENT_DRIVES : "college owns"
    PLACEMENT_DRIVES ||--o{ PLACEMENT_DRIVE_REGISTRATIONS : "tracks stage & eligibility"
    PLACEMENT_DRIVE_REGISTRATIONS ||--o| PLACEMENT_OFFERS : "NEW: offer/PPO & conflict lock"
    USERS ||--o{ EVIDENCE_PACKETS : "NEW: sha256 token & expiry"
    EVIDENCE_PACKETS ||--o{ EVIDENCE_PACKET_ACCESS_LOGS : "NEW: recruiter access trail"
    USERS ||--o{ MENTOR_ANNOTATIONS : "NEW: inline feedback"
    USERS ||--o{ REMEDIATION_TASKS : "NEW: Today Action queue"
    USERS ||--o{ OFFICE_HOUR_SLOTS : "NEW: faculty availability"
    OFFICE_HOUR_SLOTS ||--o{ OFFICE_HOUR_BOOKINGS : "NEW: 1-on-1 booking"
    USERS ||--o{ COHORT_DRIFT_ALERTS : "NEW: weekly drift"
    COHORT_DRIFT_ALERTS ||--o{ CURRICULUM_INTERVENTIONS : "NEW: persisted actions"
    WEBHOOK_ENDPOINTS ||--o{ WEBHOOK_DELIVERIES : "NEW: outbound delivery log"
    USERS ||--o{ AUDIT_LOG : "existing (needs wider triggers)"
    USERS ||--o{ BACKGROUND_JOBS : "existing (+user_id, steps, lease)"
```

### 3.1 Existing Schema Bugs & Data-Integrity Gaps

1. **`interviewAnalyticsService.js` vs `interview_*` Schema Mismatch:**
   - Code queries columns `role`, `mode`, `summary`, `strengths`, `weaknesses`, `topic`, `question_order`, `answer_text` — **none exist in `009`/`015`/`019`**. Actual schema uses `target_role`, `interview_type`, `feedback_summary`, `evaluation_report` (JSONB), `weak_skills`, `category`, `order_index`, `response_text`. Must fix queries in `interviewAnalyticsService.js` (preferred) or supply compatible SQL views.
2. **Academic Eligibility Missing (`student_profiles` & `placement_drives`):**
   - `student_profiles` lacks `cgpa NUMERIC(4,2)`, `active_backlogs INTEGER`, `cohort_batch TEXT`, `enrollment_number TEXT`.
   - `placement_drives` lacks `eligible_branches JSONB`, `min_cgpa NUMERIC(4,2)`, `max_active_backlogs INTEGER`, `drive_tier TEXT`, `is_ppo_eligible BOOLEAN`, `required_skill_confidence NUMERIC(5,2)`.
3. **Hardcoded Stage Limits (`placement_drive_registrations`):**
   - `CHECK (status IN ('registered', 'shortlisted', 'selected', 'withdrawn'))` cannot represent PDF §2.1 stages (`applied`, `shortlisted`, `oa`, `technical`, `hr`, `offer_extended`, `ppo_accepted`, `rejected`, `withdrawn`).
4. **Faculty Role Excluded at DB Constraint Level (`028`):**
   - `users.role CHECK (role IN ('student', 'college', 'industry', 'admin'))` and `platform_announcements.target_role` exclude `'faculty'`.
5. **Client-Trust Integrity Holes (`assessments`, `digital_certificates`):**
   - `assessments` lacks a `verification_tier` (`self_reported` vs `proctored` vs `coding_verified` vs `mentor_verified`), and `digital_certificates` lacks foreign keys linking a certificate to a verified project review, coding submission, or assessment ID.
6. **General Queue Schema Underpowered (`background_jobs` in `021`):**
   - Missing `user_id` (required for UI per-user progress drawer), `entity_type`, `entity_id`, `progress_pct`, `steps JSONB`, `worker_id`, `lease_expires_at`, `heartbeat_at`, and `'dead_letter'` status (unlike `coding_judge_jobs` in `032`).
7. **`audit_log` & `resumes` Missing Relationships:**
   - `job_applications.resume_id` (`025`) is `UUID` **without** `REFERENCES resumes(id) ON DELETE SET NULL`.
   - `audit_log` (`008`) lacks `status TEXT`, `request_id TEXT`, `latency_ms`, and an index on `(created_at DESC)` or `(action, created_at DESC)` for Admin Compliance Viewer pagination/filtering.

---

## 4. Required Schema Additions (Planned Migrations `033+`)

| Migration Group | Table / `ALTER` Target | Purpose & Key Columns | Constraints & Required Indexes |
|---|---|---|---|
| **Roles & Academic Profile** | `ALTER TABLE users`, `ALTER TABLE student_profiles`, `ALTER TABLE platform_announcements` | Add `'faculty'` to `users.role` & announcement targets; add `cgpa NUMERIC(4,2) CHECK (cgpa BETWEEN 0 AND 10)`, `active_backlogs INTEGER DEFAULT 0 CHECK (active_backlogs >= 0)`, `cohort_year INTEGER`, `tier1_placed BOOLEAN DEFAULT FALSE` | Index on `student_profiles(branch, cgpa, active_backlogs)` and `(cohort_year)` |
| **Module 1: Drives & Offer Conflict** | `ALTER TABLE placement_drives`, `ALTER TABLE placement_drive_registrations`, **NEW** `placement_offers`, `placement_drive_stage_events` | Add `min_cgpa`, `max_active_backlogs`, `eligible_branches JSONB`, `drive_tier`, `min_skill_confidence`. Expand stage `CHECK` + store `eligibility_snapshot JSONB`, `current_stage`. `placement_offers`: `(id, registration_id FK, student_id FK, drive_id FK, offer_type ['full_time','ppo','internship'], ctc_lpa, tier ['tier_1','tier_2','dream'], status ['extended','accepted','declined','revoked'], conflict_blocked_after TIMESTAMPTZ, lmi_synced_at)` | Unique `(drive_id, student_id)`; Partial index `placement_offers(student_id) WHERE status = 'accepted'`; Index `placement_drive_registrations(drive_id, status)` |
| **Module 2: Rubric & Remediation** | `ALTER TABLE interview_sessions`, **NEW** `remediation_tasks` | Support `DSA` interview type; store `rubric_breakdown JSONB` (efficiency, tradeoff, clarity scores); `remediation_tasks(id, student_id FK, created_by_id FK, source_type ['mock_interview','faculty_review','drift_alert'], source_id, title, description, skill_id FK, estimated_minutes, due_at, status ['pending','in_progress','completed','dismissed'], roadmap_node_id FK)` | Index `remediation_tasks(student_id, status, due_at)` |
| **Module 3: Evidence Packets & GitHub Integrity** | `ALTER TABLE github_connections`, `ALTER TABLE digital_certificates`, **NEW** `evidence_packets`, `evidence_packet_access_logs` | `github_connections`: add `commit_telemetry JSONB` (commits 90d, streaks, active weeks). `digital_certificates`: add `evidence_source`, `source_record_id`. `evidence_packets`: `(id, student_id FK, created_by FK, target_role, verification_token TEXT UNIQUE ['sha256_*'], passcode_hash TEXT, evidence_summary JSONB, expires_at TIMESTAMPTZ, revoked_at, view_count)`. `evidence_packet_access_logs`: `(id, packet_id FK, viewer_user_id, viewer_email, ip_address, user_agent, status ['granted','invalid_passcode','expired'], accessed_at)` | Index `evidence_packets(verification_token)` WHERE `revoked_at IS NULL`; Index `evidence_packet_access_logs(packet_id, accessed_at DESC)` |
| **Module 4: Annotations & Office Hours** | **NEW** `mentor_annotations`, `office_hour_slots`, `office_hour_bookings` | `mentor_annotations(id, student_id FK, author_id FK, target_type ['resume','project','roadmap_node'], target_id TEXT, anchor_ref JSONB, comment TEXT, resolved BOOLEAN, created_at)`. `office_hour_slots(id, faculty_id FK, starts_at, ends_at, meeting_url, capacity, status)`. `office_hour_bookings(id, slot_id FK, student_id FK, topic, notes, status ['booked','completed','cancelled','no_show'], completed_at)` | Index `mentor_annotations(student_id, target_type, target_id)`; Unique active booking per `(slot_id, student_id)` |
| **Module 5: Cohort Drift & Interventions** | **NEW** `cohort_drift_alerts`, `curriculum_interventions` | `cohort_drift_alerts(id, college_user_id FK, cohort_branch, target_drive_id FK NULL, skill_id FK, batch_proficiency_pct, market_demand_pct, missing_cohort_pct, weeks_to_drive INTEGER, severity ['low','moderate','critical'], recommended_actions JSONB, snapshot_week DATE)`. `curriculum_interventions(id, college_user_id FK, drift_alert_id FK NULL, skill_id FK, action_key, title, status ['planned','active','completed'], owner_id FK, updated_at)` | Unique `(college_user_id, cohort_branch, skill_id, snapshot_week)`; Index `(college_user_id, severity, snapshot_week DESC)` |
| **Module 6: Webhooks & Calendar Feeds** | **NEW** `webhook_endpoints`, `webhook_deliveries`, `calendar_feed_tokens` | `webhook_endpoints(id, owner_user_id FK, url, secret_hash, events TEXT[], is_active)`. `webhook_deliveries(id, endpoint_id FK, event_type, payload JSONB, attempt_count, http_status, response_excerpt, next_retry_at, status ['pending','delivered','failed','dead_letter'], delivered_at)`. `calendar_feed_tokens(id, user_id FK, token_hash UNIQUE, scope ['student','college','faculty'], revoked_at)` | Index `webhook_deliveries(status, next_retry_at) WHERE status = 'pending'`; Index `webhook_deliveries(endpoint_id, created_at DESC)` |
| **Module 7 & 8: Audit Health & Async Jobs** | `ALTER TABLE audit_log`, `ALTER TABLE background_jobs`, **NEW** `system_maintenance_runs` | `audit_log`: add `status`, `request_id`, `retention_expires_at`. `background_jobs`: add `user_id FK`, `entity_type`, `entity_id`, `progress_pct`, `steps JSONB`, `worker_id`, `lease_expires_at`, `heartbeat_at`, `retry_of FK`, expand status `'dead_letter'`. `system_maintenance_runs(id, task_name, status, rows_affected, duration_ms, details JSONB, ran_at)` | Index `audit_log(created_at DESC)`, `audit_log(action, user_role, created_at DESC)`; Index `background_jobs(user_id, created_at DESC)` and partial `WHERE status = 'running'` |
| **Optional Semantic Skill Index** | `CREATE EXTENSION IF NOT EXISTS vector` (or Qdrant collection `skills_v1`) | Store embedding vectors (`embedding VECTOR(...)`) on `skills` / `skill_aliases` if `pgvector` is installed, or sync `skills` rows into the existing Docker Qdrant instance (`docker-compose.yml` `optional-tools`) | HNSW / IVFFlat vector index or Qdrant cosine index |
