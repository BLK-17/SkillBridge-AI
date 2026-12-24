# SkillBridge AI — 12-Phase Implementation Roadmap (`SIH26134` · Phase 1)

> **Important Note on Ordering & Estimation:** Phases follow the requested 12-phase structure with explicit **dependency adjustments** noted below. Per analysis constraints, complexity tiers (`Low`, `Medium`, `High`) replace speculative timeline estimates.

---

## Dependency Order & Adjustments vs Baseline

```mermaid
flowchart TD
    P1["Phase 1: Stabilization & Critical Bug Fixes"] --> P2["Phase 2: Schema, 'faculty' Role & Shared Async Worker Core"]
    P2 --> P3["Phase 3: M1 Placement Drive & Offer Tracker"]
    P2 --> P4["Phase 4: M2 Mock Interview & Remediation Loop"]
    P3 --> P5["Phase 5: M3 Recruiter Evidence Packets"]
    P4 --> P5
    P2 --> P6["Phase 6: M4 Faculty Review & Office Hours"]
    P4 --> P6
    P3 --> P7["Phase 7: M5 Cohort Readiness & Drift Alerts"]
    P6 --> P7
    P3 --> P8["Phase 8: M6 Webhooks, NAAC/NBA & iCal Connectors"]
    P7 --> P8
    P8 --> P9["Phase 9: M7 Audit & Compliance Log Viewer"]
    P2 -.->|"Shared worker lease + step events"| P10["Phase 10: M8 Async Job Status & Worker Retry UI"]
    P8 --> P10
    P9 --> P11["Phase 11: Full Integration, Live-PG & Security Testing"]
    P10 --> P11
    P11 --> P12["Phase 12: Production Deployment, Archive & Final Verification"]
```

### Why These Dependency Adjustments Are Required
1. **Worker Infrastructure Split Across Phase 2 and Phase 10:** `notificationService.js` already writes to `background_jobs` (`021`) with zero consumer, while Modules 3, 5, 6, and 8 require async background execution (GitHub commit fetching, weekly drift scans, outbound webhook retries, AI pipeline tracking). **Adjustment:** Build the shared worker engine & audit hooks in **Phase 2**, emit step telemetry from each module in **Phases 3–8**, and complete the unified cross-app **Async Job Status Drawer & Retry UI** in **Phase 10** after all job types exist.
2. **`remediation_tasks` Bridge Between Phase 4 (M2) and Phase 6 (M4):** Both the Mock Interview engine (`<60%` rubric score trigger) and Faculty Reviews push tasks into **Today's Action**. **Adjustment:** Introduce `remediation_tasks` in **Phase 2**, populate it from AI interviews in **Phase 4**, and open mentor UI creation + Office Hours in **Phase 6**.
3. **Self-Reported Credential Hardening Before Module 3:** Because `POST /students/me/assessments` and `POST /certificates/issue` currently allow unverified self-issuance, **Phase 1 & Phase 5** must segregate `self_reported` vs `verified` credentials before recruiters rely on Module 3 Evidence Packets.

---

## Phase 1: Existing Application Stabilization & Critical Fixes
- **Required Functionality:**
  - Fix `'admin'` role rejection in `GET /api/auth/me` (`ALLOWED_ROLES` in `apps/api/src/routes/auth.js`).
  - Fix `interviewAnalyticsService.js` SQL column mismatches (`interview_type`, `feedback_summary`, `weak_skills`, `category`, `order_index`, `response_text`) and restore working PDF session reports (`GET /api/interview-analytics/sessions/:sessionId/report`).
  - Fix `EarlyWarningSystem.jsx` `"null%"` rendering defect by computing real shortage percentages or hiding unpopulated metrics gracefully.
  - Lock down `POST /api/certificates/issue` & `POST /api/students/me/assessments` to mark manual assessments `self_reported` cleanly and require verified completion (`project_reviews` / `coding_submissions` / proctored evaluation) for verified credentials.
  - Fix live UI issues: self-host fonts in `apps/web` (removing failing `fonts.googleapis.com` dependency), make the landing mobile nav drawer backdrop opaque (`375x812`), align `Register.jsx` branding/accessibility (`id`/`for`/`required`/password toggle) with `Login.jsx`, expose `LanguageSelector` on public pages, add a dedicated 404 route and `<meta name="description">`.
- **Frontend Files:** `apps/web/index.html`, `apps/web/src/pages/Landing.jsx`, `landing.css`, `Register.jsx`, `App.jsx`, `apps/web/src/components/college/EarlyWarningSystem.jsx`, `apps/web/src/components/student/CertificatesHub.jsx`
- **Backend Files:** `apps/api/src/routes/auth.js`, `apps/api/src/services/interviewAnalyticsService.js`, `apps/api/src/routes/intelligence.js`, `apps/api/src/services/certificateService.js`, `apps/api/src/routes/student.js`
- **Database Changes:** None (fix queries to match existing `009`/`015`/`019`/`027` tables).
- **API Requirements:** Clean 200 responses on `GET /api/auth/me` (all roles), `GET /api/interview-analytics/summary`, and `GET /api/interview-analytics/sessions/:id/report`; validation errors (`400`/`403`) on unverified certificate minting.
- **Dependencies:** None (must execute first).
- **Testing Requirements:** Convert mocked `interviewAnalytics.test.js` checks into live PostgreSQL schema assertions; verify admin login + reload; test mobile `375x812` drawer opacity & form validation.
- **Expected Outcome:** Zero known 500 crashes, consistent auth/brand UX, clean live asset loading, and trustworthy baseline data integrity.

---

## Phase 2: Database Migrations, `'faculty'` Role & Async Worker Foundation
- **Required Functionality:**
  - Introduce `'faculty'` role across SQL constraints, JWT middleware, Registration/Admin role management, and `Layout.jsx` sidebar routing.
  - Extend `student_profiles` with `cgpa`, `active_backlogs`, `cohort_year`, `tier1_placed`.
  - Operationalize durable async execution: either implement a dedicated **Redis + BullMQ** worker process (matching PDF spec) **or** unify around the existing **PG `FOR UPDATE SKIP LOCKED` dispatcher pattern (`032`)** across `background_jobs` with lease heartbeats, exponential backoff, step-array telemetry, and an optional PG/Qdrant vector skill-embedding sync job. *(Recommended architectural choice: if Render/hosting budget avoids paid Redis add-on initially, extend `background_jobs` + PG dispatcher cleanly behind a queue adapter interface so BullMQ/Redis can swap in seamlessly.)*
  - Centralize `logAudit()` hooks + `system_maintenance_runs` telemetry inside `cleanupSecurityState()`.
- **Frontend Files:** `apps/web/src/components/Layout.jsx`, `apps/web/src/App.jsx`, `apps/web/src/pages/Admin.jsx` (faculty user role filter)
- **Backend Files:** `apps/api/src/middleware/authMiddleware.js`, `apps/api/src/middleware/role.js`, `apps/api/src/routes/auth.js`, `apps/api/src/routes/admin.js`, `apps/api/src/services/jobQueue.js`, `apps/api/src/services/workerRunner.js` (NEW), `apps/api/src/services/audit.js`, `apps/api/src/services/sharedSecurityStore.js`, `apps/api/src/server.js`
- **Database Changes:** Sequential migrations `033+` creating schema extensions identified in `DATABASE_ANALYSIS.md` (`users` role check + `student_profiles` academic columns + `remediation_tasks` + `background_jobs` lease/step columns + `system_maintenance_runs` + `audit_log` indexes).
- **API Requirements:** Updated `/api/auth/register` / `/api/admin/users/:id/role`; worker lifecycle `/api/health/workers`.
- **Dependencies:** Phase 1.
- **Testing Requirements:** Migration idempotency test via `initDb()`; concurrent worker lease test (`processNextJob` / `FOR UPDATE SKIP LOCKED`); exponential backoff retry unit & integration tests; RBAC boundary tests for `'faculty'`.
- **Expected Outcome:** Clean 5-role RBAC and live async background worker engine ready to drive Modules 1–8.

---

## Phase 3: Module 1 — Placement Drive & Offer Tracker
- **Required Functionality:**
  - Eligibility calculation engine (`CGPA`, `branch`, `max_active_backlogs`, and Skill Confidence Score from `getStudentSkillGraph` returning `ELIGIBLE` vs `BLOCKED (Skill / CGPA / Branch / Backlogs)`).
  - Student Placement Drives workspace: view eligible/blocked campus drives for enrolled verified college, see missing skills blocking eligibility, apply only when eligible & verified.
  - Multi-stage drive workflow (`applied -> shortlisted -> oa -> technical -> hr -> offer_extended -> ppo_accepted | rejected | withdrawn`).
  - Offer / PPO tracking & Tier-1 conflict resolution blocking additional applications once a Tier-1 offer is accepted, automatically feeding `placement_outcomes` for LMI.
- **Frontend Files:** **NEW** `apps/web/src/components/student/PlacementDrivesHub.jsx`, updates to `apps/web/src/pages/Student.jsx`, `apps/web/src/components/college/PlacementDrivesCenter.jsx` (stage board, registrant roster, offer issuance), `apps/web/src/components/industry/RecruiterPipeline.jsx`
- **Backend Files:** `apps/api/src/services/placementDriveService.js`, `apps/api/src/routes/collegeDrives.js`, `apps/api/src/routes/jobs.js` (conflict lockout check), `apps/api/src/services/careerOutcomeService.js`
- **Database Changes:** Alter `placement_drives` & `placement_drive_registrations`; create `placement_drive_stage_events` & `placement_offers`.
- **API Requirements:** `GET /api/student/drives`, `POST /api/student/drives/:driveId/apply`, `GET /api/college/drives/:driveId/eligible-students`, `GET /api/college/drives/:driveId/applicants`, `PATCH /api/college/drives/:driveId/registrations/:regId/stage`, `POST /api/college/drives/:driveId/offers`, `POST /api/student/offers/:offerId/respond`.
- **Dependencies:** Phase 2 (`cgpa`, `active_backlogs`, audit logging).
- **Testing Requirements:** Integration tests verifying ineligible students get `403`, un-enrolled students are rejected, stage transitions persist events, and Tier-1 accepted students are blocked from applying to new drives/jobs.
- **Expected Outcome:** Complete closed-loop campus recruitment workflow from eligibility check to PPO settlement and LMI update.

---

## Phase 4: Module 2 — Mock Interview & Rubric Engine
- **Required Functionality:**
  - Add dedicated `'DSA'` interview type alongside Technical, System Design, and Behavioral in `shared/interviewContract.mjs` & `MockInterview.jsx`.
  - Upgrade AI & deterministic evaluation rubrics (`interviewEvaluation.js`) to compute explicit weighted scores for **Code Efficiency**, **Architectural Tradeoff Analysis**, and **Communication Clarity**.
  - Automatic remediation loop: whenever architectural tradeoff or DSA efficiency falls below `60%`, automatically insert a targeted timed task (e.g., 60-minute System Design / DSA remediation drill) into `remediation_tasks` and link into the active roadmap + **Today's Action**.
- **Frontend Files:** `apps/web/src/components/student/MockInterview.jsx`, `InterviewEvaluation.jsx`, `InterviewPracticePlan.jsx`, `InterviewAnalyticsPanel.jsx`, `TodayAction.jsx`
- **Backend Files:** `shared/interviewContract.mjs`, `apps/api/src/routes/ai.js`, `apps/api/src/services/interviewEvaluation.js`, `apps/api/src/services/interviewFinalizationService.js`, `apps/api/src/routes/roadmap.js`
- **Database Changes:** Extend `interview_sessions` with `rubric_breakdown JSONB`; wire `remediation_tasks` inserts.
- **API Requirements:** Updated `POST /api/ai/mock-interview/start` (`interviewType: 'DSA'`), enriched rubric payload on `/end` and `/analytics/summary`.
- **Dependencies:** Phase 1 (working analytics schema) & Phase 2 (`remediation_tasks`).
- **Testing Requirements:** Contract validation tests (`shared/interviewContract.mjs`), remediation trigger tests verifying `<60%` creates a `remediation_tasks` row + updates Today's Action.
- **Expected Outcome:** End-to-end interview simulation -> rubric scoring -> automatic remediation task injection.

---

## Phase 5: Module 3 — Recruiter Shortlist & Evidence Packets
- **Required Functionality:**
  - Upgrade `githubService.js` to collect raw commit telemetry (commit timestamps, repo activity frequency, language distribution) and integrate verified `coding_submissions`, `project_reviews`, and `resumes.last_ats_score` inside `skillEvidenceService.js`.
  - Evidence Packet Builder & Generator producing immutable JSON evidence snapshots (`skill_confidence_score`, `verified_projects`, `proctored_evaluations_passed`, `github_commit_integrity`, `ats_score`), `sha256_*` verification token, bcrypt passcode protection, and automatic **7-day expiry**.
  - Public Recruiter Evidence Packet Viewer (`/evidence/:token`) with passcode gate, recruiter email/viewer capture, expiry enforcement, and recruiter access audit logs.
- **Frontend Files:** **NEW** `apps/web/src/pages/EvidencePacketView.jsx`, **NEW** `apps/web/src/components/industry/EvidencePacketModal.jsx`, updates to `TalentDiscoveryPanel.jsx`, `RecruiterPipeline.jsx`, `GitHubPortfolioHub.jsx`, `App.jsx`
- **Backend Files:** **NEW** `apps/api/src/services/evidencePacketService.js`, **NEW** `apps/api/src/routes/evidencePackets.js`, updates to `githubService.js`, `skillEvidenceService.js`, `server.js`
- **Database Changes:** Alter `github_connections` (`commit_telemetry JSONB`); create `evidence_packets` & `evidence_packet_access_logs`.
- **API Requirements:** `POST /api/evidence-packets`, `GET /api/evidence-packets`, `DELETE /api/evidence-packets/:id`, public rate-limited `POST /api/evidence-packets/verify/:token`.
- **Dependencies:** Phase 2 (worker for async GitHub commit telemetry refresh), Phase 3 & Phase 4 (proctored evaluation & project verification inputs).
- **Testing Requirements:** Passcode hashing/verification tests, expired/revoked token `410/404` checks, brute-force rate limit tests, access log persistence tests.
- **Expected Outcome:** Tamper-evident, passcode-protected candidate verification links replacing raw resume attachments.

---

## Phase 6: Module 4 — Faculty Review & Office Hours
- **Required Functionality:**
  - Dedicated **Faculty / Mentor Workspace** (`/faculty/*`) reusing `ProjectReviewCenter.jsx` and expanding to student Resume & Roadmap inspection.
  - Inline Annotations on resume sections, project repository files/commits, and roadmap nodes.
  - One-click Faculty **Assign Remediation** creating prioritized items inside student **Today's Action** (`TodayAction.jsx`).
  - **1-on-1 Office Hours Scheduler:** Faculty publish recurring/one-off slots; students book slots; completion/no-show states recorded; notifications + `.ics` calendar links generated.
- **Frontend Files:** **NEW** `apps/web/src/pages/Faculty.jsx`, **NEW** `apps/web/src/components/faculty/AnnotationReviewPanel.jsx`, **NEW** `apps/web/src/components/faculty/OfficeHoursManager.jsx`, **NEW** `apps/web/src/components/student/OfficeHoursBooking.jsx`, updates to `TodayAction.jsx`, `App.jsx`
- **Backend Files:** **NEW** `apps/api/src/routes/faculty.js`, **NEW** `apps/api/src/routes/officeHours.js`, **NEW** `apps/api/src/services/facultyReviewService.js`, **NEW** `apps/api/src/services/officeHoursService.js`, updates to `studentCareer.js` / `student.js` (`TodayAction` query)
- **Database Changes:** Create `mentor_annotations`, `office_hour_slots`, `office_hour_bookings`; reuse `remediation_tasks`.
- **API Requirements:** `/api/faculty/annotations*`, `/api/faculty/remediation-tasks`, `/api/office-hours/*`, `/api/students/me/remediation-tasks`.
- **Dependencies:** Phase 2 (`'faculty'` role, `remediation_tasks`) & Phase 4 (shared `TodayAction` task consumer).
- **Testing Requirements:** Cross-student authorization checks (faculty must belong to verified institution of enrolled student), double-booking concurrency lock tests on `office_hour_slots`.
- **Expected Outcome:** Dedicated faculty coaching portal connecting inline code/resume critiques directly to student daily execution and 1-on-1 mentoring.

---

## Phase 7: Module 5 — Cohort Readiness & Drift Alerts
- **Required Functionality:**
  - Cohort-level skill aggregation (across verified enrolled students grouped by `branch`, `cohort_year`, or target `placement_drives`).
  - Automated **Weekly Batch vs Market Drift Job** scheduled via the worker queue (`background_jobs` cron/scheduler) computing `missing_cohort_pct` vs JD requirements, flagging **Low (`<20%`), Moderate (`20–40%`), Critical (`>40%` lacking core skills, especially within `<= 6 weeks` pre-drive)**.
  - Automated faculty intervention recommendations + full backend persistence for `CurriculumActionCenter.jsx` checkboxes (`selectedActions`).
- **Frontend Files:** Updates to `apps/web/src/components/college/EarlyWarningSystem.jsx`, `apps/web/src/components/college/CurriculumActionCenter.jsx` (persist checkbox state & convert interventions into cohort remediation tasks)
- **Backend Files:** **NEW** `apps/api/src/services/cohortDriftService.js`, updates to `apps/api/src/routes/college.js`, `apps/api/src/routes/intelligence.js`
- **Database Changes:** Create `cohort_drift_alerts` & `curriculum_interventions`.
- **API Requirements:** `GET /api/college/me/drift-alerts`, `POST /api/college/me/drift-alerts/recompute`, `GET/POST/PATCH /api/college/me/interventions`.
- **Dependencies:** Phase 2 (scheduled background job runner), Phase 3 (placement drive dates & JDs), Phase 6 (intervention -> remediation assignment).
- **Testing Requirements:** Threshold classification unit tests (`Low` vs `Moderate` vs `Critical` including 6-week countdown escalation), persistence tests for interventions across reloads.
- **Expected Outcome:** Proactive cohort-level skill gap alarms before placement season rather than reactive global demand charts.

---

## Phase 8: Module 6 — Webhook & Export Connectors
- **Required Functionality:**
  - Outbound HTTP POST webhook engine signed with HMAC-SHA256 (`X-SkillBridge-Signature`) supporting events: `drive.created`, `candidate.shortlisted`, `offer.accepted`, `drift.alert_raised`, delivered asynchronously with retry backoff.
  - Structured backend NAAC/NBA multi-criterion dossier export (`PDF` / `XLSX`) and Placement Summary PDF/CSV report (replacing the browser-only CSV string builder in `AccreditationExportModal`).
  - Tokenized iCal (`.ics` RFC 5545) feed subscriptions for placement drives & booked office hours.
- **Frontend Files:** **NEW** `apps/web/src/components/college/WebhookConnectorsPanel.jsx`, updates to `ReportExportCenter.jsx`, `College.jsx` (`AccreditationExportModal` calls audited backend endpoint), `PlacementDrivesCenter.jsx` & `OfficeHoursBooking.jsx` (iCal subscribe link)
- **Backend Files:** **NEW** `apps/api/src/services/webhookService.js`, **NEW** `apps/api/src/services/icalService.js`, **NEW** `apps/api/src/routes/webhooks.js`, **NEW** `apps/api/src/routes/calendar.js`, updates to `reports.js`, `reporting/reportTemplates.js`, `audit.js`
- **Database Changes:** Create `webhook_endpoints`, `webhook_deliveries`, `calendar_feed_tokens`.
- **API Requirements:** `/api/webhooks*`, `/api/reports/college/placements`, `/api/reports/college/naac-nba`, `/api/calendar/token`, `GET /api/calendar/feed/:token.ics`.
- **Dependencies:** Phase 2 (worker retry dispatcher), Phase 3, Phase 6, Phase 7 (event producers).
- **Testing Requirements:** SSRF validation tests blocking private/loopback webhook target URLs (`127.0.0.1`, `169.254.169.254`), HMAC signature verification tests, RFC 5545 `.ics` format validation, export audit logging checks.
- **Expected Outcome:** Enterprise integrations, compliance-grade accreditation reporting, and calendar synchronization.

---

## Phase 9: Module 7 — Audit & Compliance Log Viewer
- **Required Functionality:**
  - Instrument `logAudit()` across all sensitive mutations & reads: auth failures/logins/logouts, user status & role changes (`AUTH_ROLE_CHANGE`), college verification, exports (`EXPORT_PDF`, `EXPORT_CSV`, `EXPORT_NAAC`), drive offer issuance, evidence packet access/revocation, webhook config changes, and scheduled retention cleanups (`STORE_CLEAN`).
  - Admin **Audit & Compliance Log Viewer** (`Timestamp | Event Type | Actor | Entity | IP | Status`) with filters, CSV/JSON audit export, and **System Compliance Health Panel** (token cleanup telemetry, PG table bloat/index health, maintenance job history).
- **Frontend Files:** **NEW** `apps/web/src/components/admin/AuditComplianceViewer.jsx`, updates to `apps/web/src/pages/Admin.jsx`
- **Backend Files:** **NEW** `apps/api/src/routes/audit.js` (or mounted under `/api/admin/audit-logs`), updates to `services/audit.js`, `services/sharedSecurityStore.js`, `routes/admin.js`, `routes/reports.js`, `routes/collegeDrives.js`
- **Database Changes:** Extend `audit_log` + indexes (`(created_at DESC)`, `(action, user_role, created_at DESC)`); record cleanup metrics in `system_maintenance_runs`.
- **API Requirements:** `GET /api/admin/audit-logs`, `GET /api/admin/audit-logs/export`, `GET /api/admin/compliance/health`.
- **Dependencies:** Phase 2 (`system_maintenance_runs`) & Phases 3–8 (events emitted across modules).
- **Testing Requirements:** Verify every sensitive route emits immutable audit rows; confirm non-admin roles receive `403`; test pagination & filter performance.
- **Expected Outcome:** Complete compliance visibility required by college accreditation auditors and platform administrators.

---

## Phase 10: Module 8 — Async Job Status & Worker Retry UI
- **Required Functionality:**
  - Convert long-running operations (PDF resume parsing -> skill extraction -> skill graph refresh -> ATS gap scoring; GitHub deep commit sync; batch drift analysis; large PDF/XLSX accreditation compilation) to enqueue tracked `background_jobs` emitting structured multi-step progress (`steps JSONB`).
  - **Embedded `apps/web` Async Job Status Drawer** accessible from `Layout.jsx` via header indicator: live SSE updates showing step completion (`Parsing Resume PDF -> Extracting Skill Graph -> Generating Gap Score`), failure reason, exponential backoff countdown, and **Retry Now** control.
  - Admin Worker Queue & Dead-Letter Console extending `AdminCodingManager.jsx` pattern across all general `background_jobs` + coding judge workers.
- **Frontend Files:** **NEW** `apps/web/src/components/AsyncJobsDrawer.jsx`, **NEW** `apps/web/src/components/admin/SystemWorkersPanel.jsx`, updates to `Layout.jsx`, `ResumeBuilderStudio.jsx`, `GitHubPortfolioHub.jsx`, `Admin.jsx`
- **Backend Files:** **NEW** `apps/api/src/routes/jobsQueue.js`, updates to `services/jobQueue.js`, `services/workerRunner.js`, `routes/resume.js`, `routes/github.js`, `routes/admin.js`, `server.js`
- **Database Changes:** Leverage Phase 2 `background_jobs` schema extensions (`user_id`, `progress_pct`, `steps`, `worker_id`, `lease_expires_at`, `'dead_letter'`).
- **API Requirements:** `GET /api/jobs-queue/my`, `GET /api/jobs-queue/:id/stream` (SSE), `POST /api/jobs-queue/:id/retry`, `GET /api/admin/jobs-queue`, `GET /api/admin/workers/health`.
- **Dependencies:** Phase 2 & Phases 5–8 (all async handlers registered).
- **Testing Requirements:** Forced worker failure -> exponential backoff scheduling -> manual retry recovery SSE end-to-end test; verify job ownership prevents viewing other users' jobs.
- **Expected Outcome:** Resilient, transparent async execution eliminating UI timeouts and silent background failures.

---

## Phase 11: Complete System Integration & End-to-End Testing
- **Required Functionality:**
  - Execute full **SIH26134 10-Step Operational Workflow** end-to-end: Student Resume -> Async Job Progress -> Mock Interview (<60% rubric -> Remediation Task in Today's Action) -> GitHub Sync & Evidence Packet (`sha256_*` link + passcode) -> Faculty Annotation & Office Hour Booking -> Cohort Drift Alert (`>40%` Critical) -> Placement Drive Eligibility Check -> Tier-1 Offer Acceptance & Conflict Lock -> Webhook & NAAC Export -> Audit Log Inspection.
  - Upgrade test suite to execute against real PostgreSQL with `initDb()` (no mocked SQL hiding column drift).
  - Security & static checks: SSRF checks on webhooks, secret scan, RBAC matrix verification across all 5 roles, build & Lighthouse/responsive UI check (`1280px` & `375px`).
- **Frontend & Backend Files:** `apps/api/src/tests/*.test.js` + new integration suites + Playwright E2E scripts
- **Dependencies:** Phases 1–10.
- **Expected Outcome:** Verified, regression-free full-stack integration across all 8 modules and 5 roles.

---

## Phase 12: Production Deployment, Packaging & Final Verification
- **Required Functionality:**
  - Update `render.yaml`, `docker-compose.yml`, and `.env.example` with worker/webhook/email/optional vector config.
  - Deploy database migrations cleanly (`initDb()` advisory lock check) & start background worker processes alongside API & coding judge workers.
  - Refresh offline delivery archive `../SkillBridge-AI-Complete.zip` using `scripts/package-full-project.py --db-snapshot <offline-copy>` (taking offline PostgreSQL copy cleanly while stopped and restoring PG service immediately afterward, verifying SHA/CRC & 512 MB cap per `AGENTS.md`).
  - Final Git status & secret check; wait for explicit user approval before any GitHub commit/push.
- **Expected Outcome:** Production-ready deployment on Render and verified local delivery archive matching all operational specs.

---

## Implementation Complexity Summary per Module

| Module / Workstream | Complexity | Primary Drivers |
|---|---|---|
| **Phase 1: Core Stabilization & Live Fixes** | **Low** | Targeted bug fixes in `auth.js`, `interviewAnalyticsService.js`, `EarlyWarningSystem.jsx`, CSS/branding |
| **Phase 2: Worker Core, `'faculty'` Role & Migrations** | **Medium–High** | Safe SQL constraint changes, durable worker lease dispatcher, backoff logic, central `audit.js` wiring |
| **Module 1: Placement Drive & Offer Tracker** | **High** | Complex multi-factor eligibility engine, 7-stage funnel, offer conflict locks, LMI feedback writes |
| **Module 2: Mock Interview & Rubric Engine** | **Medium** | New `DSA` contract/mode, weighted efficiency/tradeoff rubrics, `<60%` remediation task generator |
| **Module 3: Recruiter Shortlist & Evidence Packets** | **High** | GitHub commit telemetry, evidence aggregation fix, `sha256` tokens, passcode gate, expiry & access logs |
| **Module 4: Faculty Review & Office Hours** | **Medium–High** | New 5th role UX, multi-target inline annotations, slot concurrency locking, calendar syncing |
| **Module 5: Cohort Readiness & Drift Alerts** | **Medium–High** | Batch skill aggregation vs drive/market JDs, 6-week critical rule, weekly cron & persisted interventions |
| **Module 6: Webhook & Export Connectors** | **Medium** | Outbound HMAC dispatcher + SSRF guards, structured NAAC/NBA compiler, RFC 5545 `.ics` feeds |
| **Module 7: Audit & Compliance Log Viewer** | **Low–Medium** | Broad instrumentation of existing `audit.js`, Admin table UI, maintenance health aggregation |
| **Module 8: Async Job Status & Worker Retry UI** | **Medium** | Streaming SSE multi-step progress drawer + generalizing coding queue UX to all async jobs |
| **Phases 11–12: Full Integration & Packaging** | **Medium** | Live-PG E2E suite across all 5 roles, security checks, offline DB archive packaging |
