# SkillBridge AI — Phase 4 Database Foundation Report

> **Date:** 2026-12-24  
> **Scope:** Schema architecture (`033`–`040`), server-controlled assessment verification levels, Faculty role foundation (backend + frontend route/shell), and queue/vector readiness.  
> **Stop Condition Honored:** Foundation only — full UI/workflow implementation of Modules 1–8 has **not** started; zero deployments; zero Git commits/pushes.

---

## 1. Schema Summary (`skillbridge_test` on PostgreSQL 18.7 + `pgvector 1.0.0`)

- **Pre-Phase 4 baseline:** `69` tables (`68` app + `skillbridge_migrations`), `31` migrations (`schema.sql`–`032`).
- **Post-Phase 4 (`skillbridge_test`):** **`85` tables (+16 new tables)**, **`39` migrations (+8: `033`–`040`)**.
- **Primary development DB (`skillbridge`):** Preserved untouched at **`0` tables** (awaiting explicit approval before migrating dev DB).

### New Tables Created (16)
1. `faculty_profiles` (`033`) — admin-provisioned faculty accounts optionally linked to `college_user_id`.
2. `system_maintenance_runs` (`034`) — retention/cleanup/health execution history.
3. `remediation_tasks` (`035`) — shared student action queue bridging M2 Mock Interview, M4 Faculty Review, and M5 Drift Alerts.
4. `placement_drive_stage_events` (`036`) — immutable stage transition history per drive registration.
5. `placement_offers` (`036`) — offers & PPO tracking with partial unique index **`idx_placement_offers_one_accepted_tier1`** enforcing at most one accepted `tier_1`/`dream` offer per student at database level.
6. `interview_rubric_templates` (`037`) — role/type rubric definitions.
7. `evidence_packets` (`038`) — expiring recruiter evidence links with passcode hashes & revocation timestamps.
8. `evidence_packet_access_logs` (`038`) — recruiter access audit trail (`granted`, `invalid_passcode`, `expired`, `revoked`, `rate_limited`).
9. `mentor_annotations` (`039`) — inline annotations for resumes, projects, roadmap nodes, assessments.
10. `office_hour_slots` (`039`) — faculty office-hour availability (`ends_at > starts_at`, bounded `capacity`).
11. `office_hour_bookings` (`039`) — 1-on-1 bookings with partial unique active booking guard `(slot_id, student_id)`.
12. `cohort_drift_alerts` (`040`) — weekly batch drift metrics with unique weekly key `(college_user_id, cohort_branch, COALESCE(cohort_year, 0), skill_id, snapshot_week)`.
13. `curriculum_interventions` (`040`) — persisted faculty/college intervention actions.
14. `webhook_endpoints` (`040`) — outbound webhook registry (`secret_hash`, event array, failure counter).
15. `webhook_deliveries` (`040`) — delivery attempt & exponential retry ledger.
16. `calendar_feed_tokens` (`040`) — hashed iCal feed tokens (`length(token_hash) = 64`).

### Extended Existing Tables (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`)
- `users` (`033`): `users_role_check` → `('student', 'college', 'industry', 'admin', 'faculty')`.
- `platform_announcements` (`033`): `target_role` → adds `'faculty'`.
- `student_profiles` (`033`): `cgpa` (`0..10`), `active_backlogs` (`>= 0`), `cohort_year` (`2000..2100`), `enrollment_number`, `tier1_placed`, `placement_eligible`.
- `assessments` (`033`): `verification_level` (`'self_reported' | 'server_verified' | 'proctored_verified'`, default `'self_reported'`), `verified_by_service`, `verified_at` (backfilled only `metadata->>'source' = 'server_practice_v1'`).
- `audit_log` (`034`): `status`, `request_id`, `latency_ms`, `retention_expires_at` + viewer/retention indexes.
- `background_jobs` (`034`): `user_id`, `queue_name`, `external_job_id` (partial unique), `entity_type`, `entity_id`, `progress_pct` (`0..100`), `steps`, `worker_id`, `lease_expires_at`, `heartbeat_at`, `started_at`, `finished_at`, `retry_of`, `last_error_stack`; expanded status `CHECK` with `'dead_letter'` and `'cancelled'`.
- `placement_drives` (`036`): `min_cgpa`, `max_active_backlogs`, `eligible_branches`, `drive_tier`, `is_ppo_eligible`, `min_skill_confidence`, `application_deadline`.
- `placement_drive_registrations` (`036`): `current_stage`, `eligibility_snapshot`, `updated_at` (+ trigger); expanded stage `CHECK` (`applied`, `oa`, `technical`, `hr`, `offer_extended`, `ppo_accepted`, `rejected`, etc.).
- `interview_sessions` & `interview_responses` (`037`): `rubric_version`, `rubric_breakdown`, `code_efficiency_score`, `tradeoff_score`, `communication_score`, `dsa_score`, `system_design_score`, `is_proctored`, `rubric_scores`, `code_submission`, `time_complexity`, `space_complexity`.
- `github_connections` (`038`): `commit_telemetry`, `commits_90d`, `active_weeks_90d`, `integrity_score`.
- `digital_certificates` (`038`): `evidence_source`, `source_record_id`, `verification_level` (`'server_verified' | 'proctored_verified'`).
- `job_applications` (`038`): safe conditional FK `fk_job_applications_resume_id` → `resumes(id) ON DELETE SET NULL`.

---

## 2. Assessment Verification Levels (Task 6)

| File | Change |
|---|---|
| `apps/api/src/services/assessmentVerification.js` (**NEW**) | Defines `self_reported`, `server_verified`, `proctored_verified`; allowlist `TRUSTED_VERIFICATION_SERVICES`; `stripClientVerificationMetadata()`; `assertTrustedVerificationElevation()` (`403` for untrusted callers); `isAssessmentServerVerified()` (always rejects `self_reported`, even with tampered metadata). |
| `apps/api/src/routes/student.js` | Strips all client verification keys; forces `verification_level = 'self_reported'` on `POST /api/students/me/assessments`; returns `verificationLevel` on GET/POST. |
| `apps/api/src/routes/practiceAssessments.js` | Assigns `server_verified` via `assertTrustedVerificationElevation({ serviceName: 'practice_assessments_router' })` and persists `verified_by_service` + `verified_at`. |
| `apps/api/src/services/certificateService.js` | Uses `isAssessmentServerVerified()`, queries `verification_level`, filters `/eligible` strictly to `('server_verified', 'proctored_verified')`, and persists `evidence_source`, `source_record_id`, and `verification_level` on `digital_certificates`. |

**Verified live:** `swarmE2eAcceptance.test.js` explicitly asserts that a `self_reported` row claiming `metadata.source = 'server_practice_v1'` returns **`403`**, while a `server_verified` row succeeds (`201`) with server-derived score (`90`).

---

## 3. Faculty Role Foundation (Task 7)

| Layer | Files Updated / Added | Security Guarantee |
|---|---|---|
| **DB** | `033_roles_and_academic_profiles.sql` | `users_role_check`, `platform_announcements_target_role_check`, `faculty_profiles`. |
| **Auth / JWT** | `apps/api/src/routes/auth.js`, `apps/api/src/middleware/authMiddleware.js` | Added `'faculty'` to `ACCOUNT_ROLES` / `ALLOWED_ROLES`; **`REGISTER_ROLES` stays strictly `student`, `college`, `industry`** (`400` on self-registration as `faculty`). |
| **Admin Provisioning** | `apps/api/src/routes/admin.js`, `apps/api/src/services/adminService.js` | Added admin-only `POST /api/admin/users/faculty` (transactional user + `faculty_profiles` creation, bcrypt cost `12`, duplicate `409`, `logAudit`), `'faculty'` in announcements & user filters/overview counts. |
| **Faculty API** | `apps/api/src/routes/faculty.js` (**NEW**), `apps/api/src/routes/aiEngine.js`, `apps/api/src/server.js` | Minimal `requireRole('faculty')` foundation router (`GET /api/faculty/me`, `GET /api/faculty/status`) mounted at `/api/faculty`. |
| **Frontend** | `apps/web/src/lib/api.js`, `apps/web/src/pages/Faculty.jsx` (**NEW**), `apps/web/src/App.jsx`, `apps/web/src/components/Layout.jsx` | `'faculty'` added to `SESSION_ROLES` only (`VALID_ROLES` stays `student`, `college`, `industry`); `/faculty` + `/faculty/:section` protected by `<RoleRoute role="faculty">`; minimal foundation shell & nav group. |

---

## 4. Known Deferred Items (Next Phase)
- Modules 1–8 full business logic & UI (not started per stop condition).
- Production/Render PostgreSQL 18 `pgvector` confirmation & Redis managed instance provisioning before `041_pgvector_skill_embeddings.sql` and cloud worker deployment.
- Applying `033`–`040` to primary development database `skillbridge` (held at `0` tables pending approval).
- Offline archive `../SkillBridge-AI-Complete.zip` (`AGENTS.md`): refresh once DB changes are approved and services are briefly stopped for an offline snapshot.
