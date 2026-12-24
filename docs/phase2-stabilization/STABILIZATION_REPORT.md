# SkillBridge AI — Phase 2 Stabilization Report

> **Scope:** Existing application stabilization prior to developing the 8 SIH26134 extension modules. Minimal, targeted fixes only; existing architecture, working features, and technology stack preserved. No database schema migrations were executed, no production data was mutated, and no Git repository operations were performed.

---

## 1. Bugs & Security Vulnerabilities Discovered, Root Causes & Fixes

### 1.1 Admin Authentication Hydration Failure (Task 1)
- **Bug:** `GET /api/auth/me` returned **HTTP 500** (`Invalid account role`) for valid `admin` JWTs even though `POST /api/auth/login` accepted `'admin'`, breaking admin session reloads. In addition, `GET /api/auth/me` did not check `is_active` for suspended accounts holding unexpired tokens.
- **Root Cause:** `apps/api/src/routes/auth.js` shared a single `ALLOWED_ROLES = new Set(['student', 'college', 'industry'])` allowlist between `POST /register` (where `'admin'` must remain forbidden) and `GET /me` (where `'admin'` must be permitted).
- **Files Modified:** `apps/api/src/routes/auth.js`
- **Fix Implemented:**
  - Split `ALLOWED_ROLES` into `REGISTER_ROLES` (`student`, `college`, `industry`) and `ACCOUNT_ROLES` (`student`, `college`, `industry`, `admin`) with `validateAccountRole()`.
  - Selected `COALESCE(is_active, TRUE) AS is_active` in `GET /me` and returned HTTP `403` when `user.is_active === false`, matching `POST /login`.
  - Admin self-registration remains blocked (`400`).

### 1.2 Interview Analytics SQL Schema Mismatch (Task 2)
- **Bug:** `GET /api/interview-analytics/summary` silently returned empty data on PostgreSQL, and `GET /api/interview-analytics/sessions/:sessionId/report` crashed with HTTP 500 (`42703` undefined column).
- **Root Cause:** `apps/api/src/services/interviewAnalyticsService.js` queried nonexistent columns (`role`, `mode`, `summary`, `strengths`, `weaknesses`, `topic`, `question_order`, `answer_text`). Summary queries hid failures with `.catch(() => ({ rows: [] }))`, and `apps/api/src/tests/interviewAnalytics.test.js` used mocks matching the wrong column names.
- **Actual Schema Columns (`009_mock_interviews.sql`, `015_interview_report.sql`, `019_interview_voice_evaluation.sql`):**
  - `interview_sessions`: `target_role`, `interview_type`, `difficulty`, `duration`, `status`, `overall_score`, `feedback_summary`, `weak_skills`, `evaluation_report`
  - `interview_questions`: `order_index`, `question_text`, `category`
  - `interview_responses`: `response_text`, `feedback`, `score`, `weak_skills`, `evaluation` (JSONB holding `strengths` and `missingConcepts`)
- **Files Modified:** `apps/api/src/services/interviewAnalyticsService.js`, `apps/api/src/tests/interviewAnalytics.test.js`
- **Fix Implemented:**
  - Rewrote all three SQL queries to match actual PostgreSQL columns and joins.
  - Extracted strengths from `evaluation.strengths` and weaknesses from deduplicated `evaluation.missingConcepts` + `weak_skills`.
  - Removed silent `.catch(() => ({ rows: [] }))` handlers so database errors propagate properly.
  - Guarded `null` `overall_score` values so un-scored sessions do not dilute averages.
  - Preserved `trendSeries` fields consumed by `InterviewAnalyticsPanel.jsx` (`role`, `mode`, `score`, `date`, `sessionId`) while exposing `typeBreakdown` keyed by `interview_type`.
  - Upgraded `buildInterviewSessionPdfReport()` to render `Category`, `#` (`order_index + 1`), `Confirmed Answer` (`response_text`), and combined feedback/focus areas cleanly into `%PDF-1.4`.
  - Added DDL-parsing SQL validation in `apps/api/src/tests/phase2Stabilization.test.js` verifying aliased columns against `apps/api/src/sql/*.sql`.

### 1.3 Certificate Self-Issuance & Assessment Metadata Tampering (Task 3)
- **Bug:**
  1. `POST /api/certificates/issue` allowed any student to self-mint QR-verifiable certificates with arbitrary `title`, `skillName`, and `score` (`0`–`100`) without checking any completed record.
  2. `POST /api/students/me/assessments` forced `source: 'self_reported_assessment'` but copied arbitrary client `metadata` keys (`verified`, `serverGraded`, `grader`, `issuer`, `verificationCode`, etc.) without stripping or bounding metadata size.
  3. **Additional defect discovered during Phase 2 testing:** `certificateService.js` and `placementDriveService.js` threw plain `Error` objects with `err.statusCode` instead of `AppError` (`isOperational: true`), causing `apps/api/src/middleware/errorHandler.js` to convert intended `400`/`403`/`404`/`409` responses into HTTP **500**.
- **Files Modified:**
  - `apps/api/src/services/certificateService.js`
  - `apps/api/src/routes/certificates.js`
  - `apps/api/src/routes/student.js`
  - `apps/web/src/components/student/CertificatesHub.jsx`
  - `apps/api/src/tests/certificatesGamification.test.js`
  - `apps/api/src/tests/swarmE2eAcceptance.test.js`
- **Fix Implemented:**
  - Replaced plain `Error` throws with `AppError` (`isOperational: true`) with explicit error codes (`VALIDATION_ERROR`, `CERTIFICATE_INELIGIBLE`, `NOT_FOUND`, `CERTIFICATE_EXISTS`).
  - Added `listEligibleCertificateSources()` and `GET /api/certificates/eligible` (`requireRole('student')`).
  - Restricted `issueDigitalCertificate()` to require `{ evidenceType, evidenceId }` referencing an owned, server-verified completion record:
    - `assessment` (`metadata->>'source' = 'server_practice_v1'` and score ≥ `60%`; rejects `'self_reported_assessment'`).
    - `coding_submission` (`status = 'accepted'`).
    - `project_review` (`decision = 'approved'`).
    - `interview_session` (`status = 'completed'` and `overall_score >= 60`).
  - Derived `title`, `skill_name`, `score`, and `metadata` strictly from PostgreSQL, ignoring client-supplied scores and blocking duplicate active certificates (`409`).
  - Preserved public PII-free `GET /api/certificates/verify/:code` (adding non-PII `evidenceType` / `verifiedSource`).
  - Updated `CertificatesHub.jsx` modal to let students claim credentials only from eligible server-verified milestones instead of typing arbitrary titles/scores.
  - Hardened `POST /api/students/me/assessments` to strip 14 reserved trust metadata keys, enforce a `4000`-byte serialized metadata cap, validate `assessmentType`, and explicitly write `source: 'self_reported_assessment'`, `verified: false`, `serverGraded: false`.

### 1.4 Placement Drive Registration Bypass & Creation Defects (Task 4)
- **Bug:**
  1. `POST /api/college/drives/:driveId/register` blindly inserted/updated `'registered'` with zero check on drive existence, drive status (`open`), student's approved college enrollment, required skills, readiness threshold, or existing registration state (could downgrade `'shortlisted'` / `'selected'` back to `'registered'`).
  2. `placementDriveService.js` converted `minReadiness: 0` into `50` (`Number(payload.minReadiness ?? 50) || 50`), threw non-`AppError` errors, and did not verify that a supplied `companyId` belonged to the hosting college.
- **Files Modified:** `apps/api/src/routes/collegeDrives.js`, `apps/api/src/services/placementDriveService.js`
- **Fix Implemented:**
  - Verified drive exists (`404`), `status === 'open'` (`409`), approved `college_enrollments` row for `drive.college_user_id` (`403`), existing non-withdrawn registration (`409`), presence/level (`> 0`) of `required_skills` (`403` with `missingSkills`), and recorded readiness ≥ `min_readiness` (`403` with `readiness` and `minReadiness`).
  - Guarded `ON CONFLICT (drive_id, student_id) DO UPDATE SET status = 'registered' WHERE placement_drive_registrations.status = 'withdrawn'` (matching `026_college_drives_industry_analytics.sql`, which has no `updated_at` column).
  - Fixed `minReadiness: 0` handling, checked `companyId` ownership against `college_user_id`, and switched service validation errors to `AppError`.

### 1.5 Early Warning Dashboard `null%` Defect (Task 5)
- **Bug:** `EarlyWarningSystem.jsx` rendered `"null%"` for Shortage on every warning card because `/api/intelligence/early-warning` always returned `shortageLevel: null`.
- **Root Cause:** Template interpolation `` `${warning.shortageLevel}%` `` did not check for `null`/`undefined`/non-finite values, and `/early-warning` did not query existing `employer_surveys.shortage_level`.
- **Files Modified:** `apps/api/src/routes/intelligence.js`, `apps/web/src/components/college/EarlyWarningSystem.jsx`
- **Fix Implemented:**
  - In `GET /api/intelligence/early-warning`, added a `survey_shortage` CTE averaging real `employer_surveys.shortage_level` rows **only when survey samples exist**, returning `shortageLevel: null` and `shortageSampleCount: 0` when absent (no fabricated values).
  - Added `formatPercent()` and `formatNumber()` guards in `EarlyWarningSystem.jsx` displaying `'No survey data'` (never `'null%'`) when missing while preserving `'0%'` when actually zero.
  - Guarded `warningScore` and `demandGrowth` rendering cleanly and updated descriptive text to match real data inputs.

### 1.6 Public Website UI, Font Loading, Accessibility & 404 Page (Task 6)
- **Bugs Found (Phase 1 Live Audit + Phase 2 Preview Catch):**
  1. External `fonts.googleapis.com` stylesheet blocked (`HTTP 400` / `ERR_BLOCKED_BY_ORB`) in strict environments.
  2. Mobile nav drawer on `/` (`375x812`) was transparent, letting hero text bleed through nav links; initial fix also uncovered a CSS specificity clash causing `.landing-mobile-drawer a` (`#16232e`) to override `"Get Started"` button white text (`#ffffff`).
  3. `/register` used a plain `"SB"` dark badge instead of the `SkillBridge.` split-panel design used on `/login`, lacked `id`/`htmlFor` associations, lacked `required` attributes, lacked email format validation, and lacked a password visibility toggle.
  4. Missing `<meta name="description">` and `<meta name="theme-color">` in `apps/web/index.html`.
  5. `#verify-code` on `/verify` lacked `type="text"`, `name="code"`, `required`, and `autocomplete="off"`.
  6. Unknown URLs redirected silently to `/login` instead of rendering a 404 page.
- **Files Modified / Added:**
  - `apps/web/index.html` (removed Google Fonts preconnects, added `description` & `theme-color`)
  - `apps/web/src/index.css` (removed external Google Fonts `@import`; retains CSS variable font stacks with system fallbacks)
  - `apps/web/src/pages/landing.css` (opaque `#ffffff` mobile drawer & mobile `.landing-nav`, fixed `.landing-mobile-drawer a:not(.landing-btn-primary)` & explicit white text on `.landing-btn-primary`)
  - `apps/web/src/pages/Landing.jsx` (added `Escape` key handler to close mobile drawer)
  - `apps/web/src/pages/login-product.css` (styled `select` matching `input` inside `.login-form-wrap`)
  - `apps/web/src/pages/Register.jsx` (matching split-panel `SkillBridge.` branding linking to `/`, `id`/`htmlFor` bindings, `required`, email validation, `aria-invalid`/`aria-describedby`, `role="alert"`, password visibility toggle)
  - `apps/web/src/pages/CertificateVerifyPage.jsx` (`type="text"`, `name="code"`, `required`, `autoComplete="off"`)
  - `apps/web/src/pages/NotFound.jsx` (**NEW** dedicated 404 page)
  - `apps/web/src/App.jsx` (wired `path="*"` to `<NotFound user={user} />`)

---

## 2. Background Jobs Queue Review (Task 7 — No Rewrite Performed)

### Findings
Inspected `apps/api/src/services/jobQueue.js`, `apps/api/src/services/notificationService.js`, `apps/api/src/sql/021_performance_indexes.sql`, `apps/api/src/server.js`, and `apps/api/src/services/coding/executionQueue.js`:

1. **No Consumer Loop Started:** `jobQueue.js` defines `registerJobHandler()`, `enqueueJob()`, and `processNextJob()`, but **no runtime module in `apps/api/src/` registers handlers or polls `processNextJob()`**. Only `apps/api/src/tests/performance.test.js` invokes it.
2. **Unconditional Dead-Letter Enqueueing:** `notificationService.js` line 54 calls `enqueueJob('send_email_notification', ...)` whenever `prefs.email_enabled === true`, **even when `process.env.SMTP_HOST` is undefined** (marking `email_status = 'skipped'` while leaving orphan `'queued'` rows in `background_jobs`).
3. **Missing Crash Recovery / Observability:** Unlike `coding_judge_jobs` (`032_coding_v6_durable_queue_private_eval.sql`, actively dispatched via `startJudgeDispatcher()` in `server.js`), `background_jobs` lacks `user_id`, step progress (`steps`), `worker_id`, `lease_expires_at` / `heartbeat_at` (a worker crash leaves `'running'` rows permanently stuck), and a `'dead_letter'` state.
4. **In-Memory Fallback Risk:** If `background_jobs` is missing or throws, `jobQueue.js` can fall back to `memoryJobs` (`Map`) silently, losing durability across restarts.

### Architectural Recommendation (For Database & Backend Foundation Phase)
- **Complete the existing PostgreSQL-backed queue** (`background_jobs` extended with lease expiration, heartbeats, `user_id`, step progress JSONB, and `'dead_letter'` status — matching the proven `coding_judge_jobs` `FOR UPDATE SKIP LOCKED` dispatcher already running in `server.js`) wrapped behind a small queue interface.
- **Why PG-first over Redis/BullMQ right now:** Avoids provisioning paid Redis infrastructure on Render during initial deployment while preserving ACID consistency with `audit_log`, `notifications`, and `webhook_deliveries`. If sustained horizontal throughput later exceeds PostgreSQL polling capacity, the queue adapter can swap cleanly to Redis + BullMQ without rewriting business services.
- **No broad queue changes were made in Phase 2** as instructed.

---

## 3. Verification & Test Results (Task 8)

### Environment Limitations
- `node` `v22.23.2`, `npm` `12.0.2`. Locked packages installed cleanly with `npm ci --no-audit --no-fund` (`421` packages, zero lockfile edits).
- **PostgreSQL unavailable locally:** No `.env` / `apps/api/.env`, TCP `127.0.0.1:5432` closed (`False`), no `psql`/`pg_isready` on PATH, Docker Desktop daemon not running (`dockerDesktopLinuxEngine` pipe absent).

### Exact Test & Build Execution Summary

| Check / Suite | Command | Result | Details |
|---|---|---|---|
| **API Syntax Check** | `npm --workspace apps/api run check` | **PASS** | `139/139` files passed (`CHECK_EXIT=0`). |
| **Contract Typecheck** | `npm run typecheck:contracts` | **PASS** | `tsc -p tsconfig.contracts.json` exited `0`. |
| **Web ESLint** | `npm --workspace apps/web run lint` | **PASS** | `eslint . --max-warnings 0` exited `0` (re-verified after CSS fix). |
| **Web Production Build** | `npm --workspace apps/web run build` | **PASS** | `vite build` built `1693` modules in `3.60s` (`BUILD_EXIT=0`, `NotFound` chunk emitted, `Landing-F50mRLL0.css` verified). |
| **Web Unit & Render Tests** | `npm --workspace apps/web test` | **PASS** | **`164/164` passed, `0` failed** (`29.0s`). Re-ran `design-system.test.js` after final `landing.css` edit: **`4/4` passed (`DS_EXIT=0`)**. |
| **Phase 2 Targeted API Suite (Final Run)** | `node --test --test-concurrency=1` (`phase2Stabilization`, `interviewAnalytics`, `certificatesGamification`, `collegeIndustry`) | **PASS** | **`11/11` passed, `0` failed** (`TARGETED_EXIT=0`). Includes real DDL column checks for `interviewAnalyticsService.js` and `placement_drive_registrations`. |
| **Additional Non-PG API Unit Tests (Initial Batch)** | `node --test` (20 files in batch) | **83/92 initial; 86/92 after fixes** | Initial batch had 9 failures: **3** were `AppError`/test-order bugs fixed and verified in the `11/11` rerun above (`certificatesGamification`, `phase2Stabilization` Task 1 & Task 3); the remaining **6** failed strictly because PostgreSQL was unavailable (`ECONNREFUSED` / `503`). |
| **Local Browser UI Verification** | Headless browser on `http://127.0.0.1:4173/` (`vite preview`) | **PASS** | Verified: zero Google Fonts requests, zero failed network requests (`27` requests), `<meta name="description">` & `<meta name="theme-color">`, opaque `#ffffff` mobile drawer at `375x812` with zero bleed-through & crisp `#ffffff` `"Get Started"` CTA text after fix, `Escape` closes drawer, `/register` split branding + `label[for]`/`id` + `required` + password toggle (`aria-pressed` `false`→`true`→`false`), `/verify` input attributes, `/nonexistent-route-check` dedicated 404 at both `1280x800` & `375x812` with zero horizontal overflow. |

### Tests Blocked / Not Executed Due to Missing Local PostgreSQL
The following database-backed integration/E2E suites **could not execute against a live PostgreSQL instance** (`ECONNREFUSED` on `127.0.0.1:5432`):
- Failed in batch run (due to PG absent): `careerOutcomeService.test.js` (3 tests), `careerSimulationService.test.js` (2 tests), `securityMiddleware.test.js` test `"JWT expiry, algorithms, malformed identities and role boundaries are enforced"` (`503` from `isTokenRevoked` calling PG).
- Not executed (require live PostgreSQL): `api.test.js`, `aiEngine.test.js`, `codingJudgeAcceptance.test.js`, `codingPlatform.test.js`, `enrollmentInput.test.js`, `institutionalIntelligenceService.test.js`, `interviewVoiceFlow.test.js`, `jobsGithub.test.js`, `majorUpdates.test.js`, `multiProcessSecurity.test.js`, `phase10Integrity.test.js`, `phase6WeakSkill.test.js`, `practiceAssessments.test.js`, `projectWorkflow.test.js`, `readinessSecurity.test.js`, `resumePlatform.test.js`, `securityAudit.test.js` (updated assessment contract unverified live), `skillEvidenceService.test.js`, `skillIntelligenceService.test.js`, `studentCareer.test.js`, `swarmE2eAcceptance.test.js` (updated certificate flow unverified live), `ultraAudit.test.js`.

---

## 4. Remaining Known Issues (Out of Scope for Phase 2)

1. **Full Live-PG Integration Verification Pending:** Run the full `npm --workspace apps/api test` suite against PostgreSQL 18 (`initDb()`) once a local DB or Docker daemon is started (including verifying `GET /api/interview-analytics/*`, `POST /api/certificates/issue`, `POST /api/college/drives/:driveId/register`, and `GET /api/intelligence/early-warning` live).
2. **`notificationService.js` Still Enqueues Email Jobs Without SMTP:** Defer adding the worker loop + `SMTP_HOST` gate fix until the unified PostgreSQL queue phase (Phase 2 roadmap / next phase).
3. **Public Language Switcher:** Advertising `4 Regional Languages` on `/` remains informational only until `LanguageSelector.jsx` is exposed on public pages.
4. **Student Placement Drives UI Missing:** Backend drive registration is now secured, but students still have no frontend drive browser/application UI (planned for Module 1).
5. **Existing Extension Modules (M1–M8) Not Started:** `'faculty'` role, offer/PPO conflict locking, evidence packets, annotations, office hours, weekly cohort drift, webhooks/iCal/NAAC-NBA backend export, audit log viewer UI, and async job drawer remain untouched for subsequent phases.
6. **Live Render Redeployment Pending:** Fixes exist locally in this workspace; `https://skillbridgeai-web.onrender.com/` has not been redeployed, and no Git commits/pushes were performed.
7. **Offline Archive (`../SkillBridge-AI-Complete.zip`):** Per `AGENTS.md`, archive packaging requires a stopped local PostgreSQL snapshot; not generated yet because local PostgreSQL is absent.

---

## 5. Readiness Verdict

**Conditionally ready for the Database & Backend Foundation phase.** All identified Phase 2 critical bugs, security bypasses, schema column mismatches, and public UI/accessibility defects are resolved locally, unit/schema-validated/lint/build/browser checks pass, and zero regressions appeared in runnable suites. **Before starting production migrations for Modules 1–8, run the full `apps/api` integration test suite once against a live PostgreSQL instance** to close the remaining DB-execution verification gap.
