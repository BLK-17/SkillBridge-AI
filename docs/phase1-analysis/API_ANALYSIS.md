# SkillBridge AI — Backend API & Endpoint Gap Analysis (`SIH26134` · Phase 1)

> Verified against `apps/api/src/server.js`, all 22 modules under `apps/api/src/routes/*.js`, `apps/api/src/middleware/*.js`, and frontend API callers in `apps/web/src/`.

---

## 1. Existing API Inventory (Grouped by Server Mount)

| Mount Prefix (`server.js`) | Auth / Role Guard | Key Implemented Endpoints | Status / Verified Issues |
|---|---|---|---|
| Public Health | None | `GET /api/health`, `GET /api/ready`, `GET /api/health/metrics` | **Working.** Reports DB pool stats & AI health. |
| `/api/auth` | Rate limiters (`login`, `register`), JWT on `/me`, `/logout` | `POST /register` (`student\|college\|industry`), `POST /login` (`+admin`), `GET /me`, `POST /logout` | **BUG (`auth.js` L15/L627):** `GET /me` rejects `'admin'` with **HTTP 500** (`ALLOWED_ROLES` omits `'admin'`). Missing `'faculty'` role. |
| `/api/enrollment` | JWT + route-level role checks | `GET /`, `POST /invitations` (`college`), `POST /accept` (`student`), `PATCH /:id`, `GET /:id/student` (`college`) | **Working.** Enforces consent gate before college sees student PII. |
| `/api/students`, `/api/student`, `/api/students/me/career` | JWT + `requireRole('student')` | `GET /me`, `PUT /me/profile`, `POST /me/skills`, `DELETE /me/skills/:skillId`, `POST /me/assessments`, `GET /me/journey`, `GET/PUT /me/projects*`, `DELETE /me/pilot-consent`, `/me/intelligence*`, `/me/passport`, `/me/outcomes`, `/goals*`, `/recommendations*`, `/mentor/ask` | **INTEGRITY BUG (`student.js` L1438):** `POST /me/assessments` lets student self-submit arbitrary scores without server grading. Missing placement drive eligibility & remediation task endpoints. |
| `/api/roadmap` | JWT + `requireRole('student')` | `GET /me`, `GET /me/versions`, `POST /generate`, `POST /optimize`, `POST /nodes/:nodeId/:action` (`start\|complete`), `PUT /nodes/:nodeId/practice` | **Working.** Real prerequisite DAG generation & adaptive priority refresh. |
| `/api/college` | JWT + `requireRole('college')` | `GET /me`, `PUT /me/profile`, `GET/POST /me/courses`, `POST /me/courses/bulk`, `GET /me/demand`, `GET /me/alignment*`, `POST /me/alignment/snapshot`, `GET /me/curriculum-skills`, `GET /me/intelligence/curriculum-gaps`, `POST /me/simulation`, `GET /me/talent-pipeline`, `GET /me/employer-feedback`, `GET /me/placements`, plus mounted `projectReviewRouter` (`/project-reviews`, `/project-reviews/:studentId/:projectId`, `/pilot-report`) | **Gaps:** No inline annotation API for resumes/roadmaps; no persisted curriculum intervention save endpoint; no office-hour scheduler; drive/review endpoints don't verify institutional verification uniformly. |
| `/api/college/drives` | JWT + route `requireRole` | `GET/POST /companies` (`college`), `GET /` (`college\|student`), `POST /` (`college`), `PATCH /:driveId/status` (`college`), `POST /:driveId/register` (`student`) | **VALIDATION BUG (`collegeDrives.js` L101):** Student registration skips college enrollment, drive status (`'open'`), CGPA, branch, backlog, and Skill Confidence checks. Zero endpoints for stage transitions or offers/PPOs. |
| `/api/industry` | JWT + `requireRole('industry')` | `GET /overview`, `GET/POST/DELETE /job-postings`, `GET /demand*`, `GET /intelligence/skill-signals`, `GET /districts*`, `GET /emerging`, `GET /job-roles`, `GET /districts`, `GET /skills`, `GET /candidates`, `POST /feedback`, `GET /feedback/surveys` | **Working.** Lacks campus drive shortlist integration & tokenized evidence packet generation/retrieval. |
| `/api/jobs` | JWT + per-route `requireRole` | `GET /`, `GET /my-applications` (`student`), `POST /:jobId/apply` (`student`), `GET /recruiter/applications` (`industry`), `PATCH /applications/:applicationId/status` (`industry`) | **Working** for job board; disconnected from campus drive Tier-1 offer-lock rules. |
| `/api/workforce` | JWT + `requireRole` | `GET /analytics` (`industry\|college`), `GET /talent` (`industry`) | **Working.** Enforces `talent_visible = TRUE`. |
| `/api/intelligence` | JWT (any authenticated role) | `GET /overview`, `/summary`, `/skills`, `/demand/*`, `/roles/:roleId`, `/skills/:skillId/*`, `/emerging`, `/gaps`, `/recommendation*`, `/industry`, `/early-warning`, `/colleges` | **BUG (`intelligence.js` L2462):** `/early-warning` returns `shortageLevel: null` causing UI `"null%"`; computes global job velocity instead of batch student proficiency vs JDs. |
| `/api/ai`, `/api/ai/stream`, `/api/ai/engine` | JWT + `aiLimiter` | `/student-copilot`, `/analyze-job`, `/extract-skills`, `/ats`, `/chat`, `/interview-kit`, `/mock-interview/*` (`start`, `answer`, `end`, `evaluate`, `session/:id`, `session/:id/live`, `history`), `/engine/*` (`health`, `models`, `route-preview`, `evaluate`, `stream`, `coding-explain`, `usage`) | **Working** *(AI core & mock interview)*. Missing `DSA` mock interview mode and automatic injection of explicit remediation tasks on `<60%` rubric score. |
| `/api/nlp/*` | JWT | `POST /analyze-text`, `/extract-skills`, `/analyze-job-description`, `/analyze-resume`, `/analyze-skill-gap` | **Working** (deterministic regex/keyword normalization). |
| `/api/interview-analytics` | JWT (`interviewAnalytics.js`) | `GET /summary`, `GET /sessions/:sessionId/report` | **CRITICAL BUG (`interviewAnalyticsService.js`):** Queries nonexistent SQL columns (`role`, `mode`, `strengths`, `weaknesses`, `topic`, `question_order`, `answer_text`). Summary returns empty on suppressed error; PDF download throws HTTP 500. |
| `/api/resumes` | JWT (user-scoped) | `GET /`, `POST /parse` (PDF `multer` + header validation), `POST /`, `GET/PUT/DELETE /:id`, `GET /:id/versions`, `POST /:id/versions/:versionId/restore`, `POST /:id/ats-analyze`, `GET /:id/export` | **Working.** Lacks async job progress events for UI drawer. |
| `/api/coding` | JWT + `adminGuard` on admin/worker routes | `GET /languages`, `/queue/status`, `/problems*`, `POST /run`, `POST /submit`, `/submissions/:id/{status,stream,cancel,retry,share}`, `/problems/:slug/{bookmark,helpful,feedback,draft,hint}`, `/contests*`, `/leaderboard`, `GET /workers/health`, `POST/GET/DELETE /admin/*` | **Working.** Reference architecture for durable queueing (`coding_judge_jobs`), SSE progress, retry, and worker health. |
| `/api/github` | JWT + `requireRole('student')` | `GET /me`, `POST /sync`, `GET /portfolio` | **Partial.** Only fetches user profile & repo list; no commit-integrity telemetry (`githubService.js`). |
| `/api/certificates` | Public `/verify/:code`; `requireRole('student')` elsewhere | `GET /verify/:code`, `GET /`, `POST /issue`, `GET /:id/pdf` | **SECURITY FLAW (`certificateService.js` L9–36):** Any student can POST arbitrary `title`, `skillName`, and `score` to `/issue` without verified proof. |
| `/api/reports` | JWT + `requireRole` | `GET /templates`, `GET /student/career` (`student`), `GET /college/curriculum` (`college`), `GET /industry/workforce` (`industry`) | **Working** (`pdf`, `csv`, `xlsx`; `en\|te\|hi\|mr`). Missing campus placement summary PDF/CSV, structured NAAC/NBA endpoint, and audit logging on exports. |
| `/api/gamification` | JWT + `requireRole('student')` (`leaderboard` auth-only) | `GET /me`, `POST /check-in`, `POST /challenges/:slug/progress`, `GET /leaderboard` | **Working.** |
| `/api/admin`, `/api/notifications`, `/api/support` | JWT + `requireRole('admin')` on admin/ticket triage | `/admin/*` (`overview`, `users`, `users/:id/status`, `colleges/:id/verify`, `skills`, `announcements`, `ai-usage`); `/notifications/*`; `/support/tickets*` | **Gaps:** No `/api/admin/audit-logs`, no `/api/admin/jobs*` (general worker queue), `notificationService.js` enqueues emails into an unwired `background_jobs` table. |

---

## 2. Security, Validation & Performance Concerns Identified

1. **Broken Admin Authentication Hydration (`GET /api/auth/me`):** Admin logins succeed (`POST /login`) and receive valid JWTs, but calling `/api/auth/me` immediately fails with HTTP 500 because `ALLOWED_ROLES` in `auth.js` omits `'admin'`.
2. **Unverified Academic Credentials (`certificates/issue`, `students/me/assessments`):** Students can self-mint arbitrary skill scores and certificates, undermining recruiter trust in Module 3 (**Evidence Packets**) until restricted or separated into `self_reported` vs `verified` tiers.
3. **Unguarded Drive Registration (`collegeDrives.js`):** Missing transactional verification of institutional enrollment, eligibility gates, and offer-conflict lockout.
4. **Silent Query Failure Masking (`interviewAnalyticsService.js`):** Calling `.catch(() => ({ rows: [] }))` hides PostgreSQL `42703` undefined-column exceptions, allowing mocked unit tests (`interviewAnalytics.test.js`) to pass while failing in production.
5. **Unhandled Queue Backpressure (`background_jobs`):** Enqueueing email/async jobs without a worker consumer will accumulate `queued` rows indefinitely.

---

## 3. Required New APIs Across Modules 1–8

### Module 1: Placement Drive & Offer Tracker (`/api/college/drives`, `/api/student/drives`, `/api/placements/offers`)
- `GET /api/college/drives/:driveId/eligible-students` — Evaluate cohort eligibility (`CGPA`, `branch`, `backlogs`, `Skill Confidence Score`) returning `ELIGIBLE` vs `BLOCKED (Skill/Criteria)` + reason list.
- `PATCH /api/college/drives/:driveId` / `DELETE /api/college/drives/:driveId` — Update criteria or cancel drive.
- `GET /api/college/drives/:driveId/applicants` — Stage funnel view across `applied | shortlisted | oa | technical | hr | offer_extended | ppo_accepted | rejected`.
- `PATCH /api/college/drives/:driveId/registrations/:regId/stage` (`college` or assigned `industry`) — Advance/reject candidate stage + emit webhook event + `placement_drive_stage_events`.
- `GET /api/student/drives` & `POST /api/student/drives/:driveId/apply` — Return drives for student's verified college with precomputed eligibility status; enforce Tier-1 offer lockout & eligibility on `apply`.
- `POST /api/college/drives/:driveId/offers` & `POST /api/student/offers/:offerId/respond` — Record Offer / PPO, enforce conflict lockout on Tier-1 acceptance, auto-write verified record into `placement_outcomes` (LMI).

### Module 2: Mock Interview & Rubric Engine (`/api/ai/mock-interview/*`, `/api/interview-analytics/*`)
- Update `POST /api/ai/mock-interview/start` to accept `'DSA'` mode and optional coding problem prompt context.
- Update `POST /api/ai/mock-interview/answer` & `/end` to emit explicit `efficiencyScore`, `tradeoffScore`, `clarityScore` rubric fields and insert targeted `remediation_tasks` + roadmap nodes if any rubric score `< 60%`.
- Fix `GET /api/interview-analytics/summary` & `GET /api/interview-analytics/sessions/:sessionId/report` SQL column bindings.

### Module 3: Recruiter Shortlist & Evidence Packets (`/api/evidence-packets`)
- `POST /api/evidence-packets` (`industry` or `college` or `student` scoped) — Assemble `verification_token` (`sha256_*`), `evidence_summary` (`skill_confidence_score`, `verified_projects`, `proctored_evaluations_passed`, `github_commit_integrity`, `ats_score`), optional passcode hash, and 7-day `expires_at`.
- `GET /api/evidence-packets` & `DELETE /api/evidence-packets/:id` — List/revoke generated candidate links & inspect `evidence_packet_access_logs`.
- `POST /api/evidence-packets/verify/:token` (Public rate-limited) — Validate expiry, revocation, and passcode (`bcrypt.compare`), log access attempt (`granted | invalid_passcode | expired`), and return sanitized evidence bundle.
- `POST /api/github/sync` enhancement — Pull commit history / active week telemetry into `github_connections.commit_telemetry`.

### Module 4: Faculty Review & Office Hours (`/api/faculty/*`, `/api/students/me/remediation-tasks`, `/api/office-hours/*`)
- `GET/POST/PATCH /api/faculty/annotations` (`faculty` / `college`) — Create/resolve inline annotations (`target_type`: `resume | project | roadmap_node`, `anchor_ref`).
- `POST /api/faculty/remediation-tasks` (`faculty` / `college`) & `GET/PATCH /api/students/me/remediation-tasks` (`student`) — Assign and complete tasks inside **Today's Action**.
- `GET/POST/DELETE /api/office-hours/slots` (`faculty` / `college`) & `GET /api/office-hours/available`, `POST /api/office-hours/bookings`, `PATCH /api/office-hours/bookings/:id` (`student` / `faculty`) — Booking lifecycle + `.ics` calendar sync & completion marking.

### Module 5: Cohort Readiness & Drift Alerts (`/api/college/me/drift-alerts`, `/api/college/me/interventions`)
- `GET /api/college/me/drift-alerts` — Batch-vs-JD skill readiness breakdown (`low | moderate | critical`), 6-week drive countdown flag, and fix `/api/intelligence/early-warning` `shortageLevel` metric.
- `POST /api/college/me/drift-alerts/recompute` — Trigger immediate cohort drift run via async worker.
- `GET/POST/PATCH /api/college/me/interventions` — Persist checkbox/plan selections from `CurriculumActionCenter.jsx`.

### Module 6: Webhook, Reporting & Calendar Connectors (`/api/webhooks`, `/api/reports`, `/api/calendar`)
- `GET/POST/PATCH/DELETE /api/webhooks` & `GET /api/webhooks/:id/deliveries`, `POST /api/webhooks/deliveries/:deliveryId/retry` (`college` / `admin` / `industry`) — Register signed outbound hooks for `drive.created`, `candidate.shortlisted`, `offer.accepted`, `drift.alert_raised`.
- `GET /api/reports/college/placements` (`pdf` / `csv` / `xlsx`) — Placement summary & drive funnel report.
- `GET /api/reports/college/naac-nba` (`pdf` / `xlsx`) — Backend-compiled institutional curriculum & placement dossier (replacing client-only CSV modal, logged to `audit_log`).
- `POST /api/calendar/token` (Auth) & `GET /api/calendar/feed/:token.ics` (Tokenized `.ics` public calendar endpoint supporting campus drives & office hours).

### Module 7: Audit & Compliance Log Viewer (`/api/admin/audit-logs`, `/api/admin/compliance`)
- `GET /api/admin/audit-logs` (`admin`, query filters: `action`, `userRole`, `entityType`, `from`, `to`, paginated) — Backed by `audit_log` + `audit.js`.
- `GET /api/admin/audit-logs/export` (`csv` / `json` audit trail export).
- `GET /api/admin/compliance/health` (`admin`) — Returns security token cleanup telemetry (`revoked_access_tokens`, `security_rate_windows`, `ai_generation_leases`), index stats (`pg_stat_user_tables`), and `system_maintenance_runs` history.

### Module 8: Async Job Status & Worker Retry UI (`/api/jobs-queue`, `/api/admin/workers`)
- `GET /api/jobs-queue/my` & `GET /api/jobs-queue/:jobId/stream` (SSE for `student` / `college` / `industry` owning the job) — Live step-by-step progress (`Parsing Resume PDF -> Extracting Skill Graph -> Generating Gap Score`).
- `POST /api/jobs-queue/:jobId/retry` — Owner/Admin manual retry honoring backoff controls.
- `GET /api/admin/jobs-queue` & `GET /api/admin/workers/health` (`admin`) — Global queue inspection, dead-letter queue list, manual retry/cancel, and worker lease heartbeat monitor.
