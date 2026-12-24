# SkillBridge AI — Existing Features Report (Phase 1)

> This report classifies every existing feature found in the codebase and on `https://skillbridgeai-web.onrender.com/` based on direct source-code inspection (`frontend -> backend -> PostgreSQL`), NOT UI assumptions.

---

## Summary Classification Key

- **Verified Working:** Frontend, backend route, service logic, and database persistence/constraints are wired together cleanly (or verified on public live routes).
- **Partially Functional:** End-to-end persistence exists for a core flow, but critical validation, business rules, or PDF-specified sub-features are missing.
- **UI-Only / Unwired:** Interactive frontend state or visual component exists without backend persistence, or backend/worker table exists with no active caller.
- **Broken / Buggy:** Code path crashes, returns malformed data, or bypasses critical server verification.

---

## 1. Public Web Surface & Authentication

| Feature | Frontend Files | Backend Files | Status | Findings & Evidence |
|---|---|---|---|---|
| **Marketing Landing Page** (`/`) | `apps/web/src/pages/Landing.jsx`, `landing.css` | None (static SPA) | **Verified Working** *(UI issues)* | Live at `https://skillbridgeai-web.onrender.com/` (HTTP 200). 5-tab interactive workspace preview works client-side. Issues: mobile nav drawer transparency lets underlying text bleed through; Google Fonts blocked (`ERR_BLOCKED_BY_ORB`); lacks `<meta name="description">`; lacks public language toggle despite advertising 4 languages. |
| **Public Certificate Verification** (`/verify`, `/verify/:code`) | `apps/web/src/pages/CertificateVerifyPage.jsx`, inline widget on `Landing.jsx` | `apps/api/src/routes/certificates.js` (`GET /verify/:code`), `certificateService.js` | **Verified Working** | Public read-only endpoint strips email/PII cleanly. On `/verify`, `#verify-code` lacks HTML `required`/`type`/`name`. |
| **Login & Quick-Demo Accordion** (`/login`) | `apps/web/src/pages/Login.jsx`, `login-product.css` | `apps/api/src/routes/auth.js` (`POST /login`) | **Verified Working** | JWT HS256 (2h expiry) + `LOGIN` audit entry + rate limiter (`authLimiter`) + token revocation store on `/logout`. |
| **Account Registration** (`/register`) | `apps/web/src/pages/Register.jsx` | `apps/api/src/routes/auth.js` (`POST /register`) | **Verified Working** *(UI/accessibility inconsistencies)* | Supports `student`, `college`, `industry` (`admin` blocked). UX inconsistencies vs `/login`: dark `"SB"` square icon, no `"SkillBridge."` brand header, lacks `id`/`label[for]` bindings, HTML `required`, and password toggle. |
| **Session Hydration (`/api/auth/me`)** | `apps/web/src/App.jsx`, `lib/api.js` | `apps/api/src/routes/auth.js` L15–19 & L627–631 | **Broken / Buggy** | **Admin session bug:** `ALLOWED_ROLES = new Set(['student', 'college', 'industry'])` omits `'admin'`, causing `GET /api/auth/me` to return **HTTP 500 `'Invalid account role'`** for `admin` sessions even though `POST /login` permits `'admin'`. |
| **Unknown Route / 404 Handling** | `apps/web/src/App.jsx` | Static SPA routing | **Partially Functional** | Unmatched paths (e.g., `/nonexistent-page-check`, `/dashboard`) return HTTP 200 and silently redirect client-side to `/login` instead of rendering a 404 page. |

---

## 2. Student Portal (`/student/*`)

| Feature | Frontend Files | Backend Files | Status | Findings & Evidence |
|---|---|---|---|---|
| **Student Profile & Onboarding** | `StudentProfile.jsx`, `Student.jsx` | `routes/student.js` (`GET /me`, `PUT /me/profile`) | **Partially Functional** | Saves `degree`, `branch`, `academic_year`, `semester`, `graduation_date`, `target_role`, `hours_per_week`, `target_timeline_weeks`, `talent_visible`. **Missing academic eligibility fields:** `cgpa`, `active_backlogs`, batch/cohort ID. |
| **Today's Action & Career Journey** | `TodayAction.jsx`, `StudentJourney.jsx`, `CareerReadiness.jsx`, `CareerTwin.jsx`, `Achievements.jsx` | `routes/student.js` (`/me/journey`, `/me`), `careerOutcomeService.js` | **Verified Working** | Clean readiness, passport, outcomes, and daily focus aggregation — **except** no Mentor/Faculty Remediation Queue integration exists yet. |
| **Dynamic Skill Graph & Simulator** | `DynamicSkillGraph.jsx`, `SkillGraph.jsx`, `SkillIntelligence.jsx`, `CareerSimulator.jsx` | `skillIntelligenceService.js`, `careerSimulationService.js`, `routes/student.js` | **Verified Working** | Relational PostgreSQL graph (`skills`, `skill_aliases`, `skill_relationships`, `user_skills`). What-if simulation (`POST /me/intelligence/simulation`) works cleanly. |
| **Skill & Assessment Self-Reporting** | `AssessmentCenter.jsx`, `Student.jsx` | `routes/student.js` (`POST /me/skills`, `POST /me/assessments` L1438–1560) | **Partially Functional** *(Integrity Risk)* | Persists to PG (`user_skills`, `assessments`), **but** `POST /me/assessments` accepts unvalidated client scores (`source: 'self_reported_assessment'`) with zero server grading. |
| **Adaptive Career Roadmap (ReactFlow)** | `components/roadmap/Roadmap.jsx`, `RoadmapNode.jsx`, `RoadDrawer.jsx`, `RoadmapSelector.jsx` | `routes/roadmap.js` (`/me`, `/me/versions`, `/generate`, `/optimize`, `/nodes/:nodeId/*`) | **Verified Working** | Interactive DAG visualization, start/complete node actions, practice note storage (`PUT /nodes/:id/practice`), version snapshots, and automatic roadmap sync on interview finalization. |
| **AI Mock Interview & Voice/Video Studio** | `MockInterview.jsx`, `VideoPracticePanel.jsx`, `InterviewEvaluation.jsx`, `InterviewTranscript.jsx`, `InterviewPracticePlan.jsx`, `InterviewLiveStatus.jsx` | `routes/ai.js` (`/mock-interview/*`), `interviewSessionService.js`, `interviewEvaluation.js`, `interviewFinalizationService.js`, `shared/interviewContract.mjs` | **Partially Functional** | Strong server timer reconciliation, 5-turn conversation flow, local audio/video playback, 6-criteria rubric evaluation, fallback practice plan, and automatic `refreshAdaptiveRoadmapForStudent` call. **Missing PDF requirements:** dedicated `DSA` mode, code efficiency & architectural tradeoff scoring criteria, and unconditional targeted remediation task insertion. |
| **Interview Analytics & PDF Report** | `InterviewAnalyticsPanel.jsx`, `InterviewReportActions.jsx` | `routes/interviewAnalytics.js`, `services/interviewAnalyticsService.js` | **Broken / Buggy** | **`interviewAnalyticsService.js` schema mismatch:** queries nonexistent columns (`role`, `mode`, `strengths`, `weaknesses`, `topic`, `question_order`, `answer_text`). Summary calls swallow PG errors via `.catch(() => ({ rows: [] }))`, returning empty analytics; PDF report export (`buildInterviewSessionPdfReport`) crashes with HTTP 500! (Unit tests masked this using mocks.) |
| **Coding Arena & Durable Judge Queue** | `CodingArena.jsx`, `CodeEditorPane.jsx`, `CodingContestsPanel.jsx`, `CodingLeaderboard.jsx` | `routes/coding.js`, `services/coding/codingQueueService.js`, `executionQueue.js`, `apps/judge/` | **Verified Working** | Real durable PG queue (`coding_judge_jobs`, `032`), `FOR UPDATE SKIP LOCKED`, leases/heartbeats, SSE progress stream (`/submissions/:id/stream`), cancel/retry, drafts, bookmarks, private test evaluation, contests, and AI hints. |
| **Resume Studio, PDF Parser & ATS** | `ResumeBuilderStudio.jsx`, `ResumeLivePreview.jsx`, `ResumeVersionHistory.jsx`, `SmartInterviewKit.jsx` | `routes/resume.js`, `resumeService.js`, `pdfResume.js`, `nlpService.js` | **Verified Working** | Full CRUD, version history + restore, PDF upload (`multer` + `pdf-parse`), deterministic ATS keyword gap report, `%PDF-1.4` export, and interview-kit generation. |
| **GitHub Sync & Portfolio** | `GitHubPortfolioHub.jsx` | `routes/github.js`, `githubService.js` | **Partially Functional** | Syncs GitHub user profile + public repos (`/users/:u`, `/repos`), computes portfolio slug and language summary. **Does NOT fetch raw commit telemetry, commit frequency, PRs, or code integrity metrics**, and `skillEvidenceService.js` excludes both `resume` and `github` sources. |
| **Job & Internship Marketplace** | `JobMarketplace.jsx` | `routes/jobs.js`, `jobPortalService.js`, `skillIntelligenceService.js` | **Verified Working** | Skill match score (`getJobSkillMatch`), blockers, and job applications CRUD (`applied`, `shortlisted`, `interview`, `offered`, `rejected`, `withdrawn`). Not integrated with campus placement drives or offer-conflict lockouts. |
| **Digital Certificates Hub** | `CertificatesHub.jsx` | `routes/certificates.js`, `certificateService.js` | **Partially Functional** *(Security Flaw)* | Generates QR codes (`qrcode.react`) & `%PDF-1.4` certificates verified publicly at `/verify/:code`, **but** `POST /api/certificates/issue` lets any student mint arbitrary `title`, `skillName`, and `score` without backend verification of completed projects/assessments. |
| **Placement Drives (Student View)** | **None** | `routes/collegeDrives.js` (`GET /`, `POST /:driveId/register`) | **Missing UI / Broken Validation** | Backend registration route exists (`POST /api/college/drives/:driveId/register`), **but zero student frontend UI calls it**, and backend inserts `'registered'` with zero check on college enrollment, eligibility, CGPA, branch, or backlogs. |
| **Project Lab, Career Mentor & Copilot** | `ProjectLab.jsx`, `CareerMentorPanel.jsx`, `StudentCopilot.jsx`, `LearningGoalsPanel.jsx`, `RecommendationsPanel.jsx` | `routes/student.js` (`/me/projects`), `routes/studentCareer.js`, `routes/ai.js` (`/student-copilot`) | **Verified Working** | Consent-gated project submissions (`pilot_consent`), learning goals CRUD, recommendations save, SSE AI mentor with deterministic fallback. |
| **Gamification & Career Reports** | `GamificationCenter.jsx`, `ReportExportCenter.jsx` | `routes/gamification.js`, `routes/reports.js` | **Verified Working** | XP/streak check-in, challenge progress, leaderboard, and role-scoped PDF/CSV/XLSX career report downloads (`en`, `te`, `hi`, `mr`). |

---

## 3. College / TPO Portal (`/college/*`)

| Feature | Frontend Files | Backend Files | Status | Findings & Evidence |
|---|---|---|---|---|
| **Consent-Gated Student Enrollment** | `EnrollmentCenter.jsx` | `routes/enrollment.js`, `enrollmentService.js` (`017`) | **Verified Working** | Requires verified college; invites students, logs `enrollment_events`, and blocks unauthorized student PII access until accepted. |
| **Courses, Bulk Import & Live Alignment** | `College.jsx`, `CurriculumActionCenter.jsx` | `routes/college.js` (`/me/courses`, `/me/courses/bulk`, `/me/alignment*`, `/me/simulation`) | **Verified Working** | Single & bulk course import (up to 100 rows, audit logged), keyword skill mapping, real-time what-if alignment simulator, and persisted `alignment_snapshots`. |
| **Curriculum Action Plan Checkboxes** | `CurriculumActionCenter.jsx` L892–893 | **None** | **UI-Only / Unwired** | `const [selectedActions, setSelectedActions] = useState({})` keeps selected intervention actions purely in local React state — lost on reload and never persisted or dispatched as remediation/notifications. |
| **Early Warning System** | `EarlyWarningSystem.jsx` | `routes/intelligence.js` (`/early-warning`) | **Partially Functional** *(UI Display Bug)* | Analyzes 30-day vs prior-30-day job-posting velocity across market skills (not batch/cohort student proficiency!). **Bug:** backend returns `shortageLevel: null` (`intelligence.js` L2462), while `EarlyWarningSystem.jsx` L252–255 renders `${warning.shortageLevel}%` (`"null%"`). |
| **Maharashtra & Pune Heatmaps** | `MaharashtraSkillHeatmap.jsx`, `PuneDistrictInsights.jsx`, `SkillDistrictHeatmap.jsx` | `routes/intelligence.js` (`/demand/districts*`) | **Verified Working** | Aggregates `districts`, `job_postings`, and `employer_surveys` data cleanly across 36 regional contexts. |
| **Placement Drives & Company Partners** | `PlacementDrivesCenter.jsx`, `CompanyPartnersCenter.jsx` | `routes/collegeDrives.js` (`placementDriveService.js`) | **Partially Functional** | College can create partner companies (`college_companies`) and drives (`placement_drives`) and toggle drive status (`planned`/`open`/`completed`/`cancelled`). **Missing:** applicant list view, student eligibility filtering (CGPA/branch/backlogs/SkillGraph confidence), multi-stage tracker (`OA`/`Technical`/`HR`/`Offer`/`PPO`), offer tracking & conflict resolution. |
| **Project Review Center & Pilot Report** | `ProjectReviewCenter.jsx` | `routes/projectReviews.js`, `projectReviewService.js` (`011`) | **Verified Working** *(Scope Narrow)* | Lets a `college` user inspect consent-opted student project repos, submit rubric scores/decisions (`approved`/`changes_requested`) writing to `project_reviews` + `project_review_skills`, and view pilot metrics. Lacks annotations on resumes/roadmaps, remediation queueing, and office hours. |
| **Accreditation & Curriculum Reports** | `AccreditationExportModal` (`College.jsx` L142+), `ReportExportCenter.jsx` | `routes/reports.js` (`/college/curriculum`), client CSV builder (`College.jsx` L167–220) | **Partially Functional** | `ReportExportCenter` exports real PDF/CSV/XLSX (`reportTemplates.js`). `AccreditationExportModal` generates a simple 1-table gap CSV strictly in the browser + `window.print()`, lacking structured NAAC/NBA multi-criterion dossier compilation or audit trail logging. |

---

## 4. Industry / Recruiter Portal (`/industry/*`)

| Feature | Frontend Files | Backend Files | Status | Findings & Evidence |
|---|---|---|---|---|
| **Job Postings & NLP Skill Extraction** | `Industry.jsx` | `routes/industry.js` (`/job-postings`), `routes/ai.js` (`/analyze-job`), `nlpService.js` | **Verified Working** | Publishes job postings linked to normalized `skills` (`job_posting_skills`) and computes skill match for applicants. |
| **Recruiter Applicant Pipeline** | `RecruiterPipeline.jsx` | `routes/jobs.js` (`/recruiter/applications`, `/applications/:applicationId/status`) | **Verified Working** *(For Job Board Only)* | Updates statuses (`applied`, `shortlisted`, `interview`, `offered`, `rejected`) for marketplace `job_applications` — disconnected from college `placement_drive_registrations`, evidence packets, or offer conflict rules. |
| **Opted-In Talent Discovery** | `TalentDiscoveryPanel.jsx` | `routes/workforce.js` (`/talent`), `routes/industry.js` (`/candidates`) | **Verified Working** | Surfaces candidates who enabled `talent_visible = TRUE`, plus summary metrics — **no Evidence Packet link generator, passcode lock, expiry, commit integrity, or proctored logs**. |
| **Workforce Analytics & Employer Surveys** | `WorkforceAnalyticsPanel.jsx`, `Industry.jsx`, `ReportExportCenter.jsx` | `routes/workforce.js`, `routes/industry.js` (`/feedback*`), `routes/reports.js` | **Verified Working** | District shortage telemetry, emerging demand charts, survey submissions (`employer_surveys`), and PDF/CSV/XLSX workforce reports. |

---

## 5. System Admin Portal (`/admin/*`)

| Feature | Frontend Files | Backend Files | Status | Findings & Evidence |
|---|---|---|---|---|
| **Admin Governance Console** | `Admin.jsx` | `routes/admin.js`, `adminService.js` | **Partially Functional** *(Auth Reload Broken)* | Provides KPI overview, user list & active/suspended toggle, college verification decisions, global skill additions, announcements, and AI usage breakdown. **Blocked on session reload** by the `GET /api/auth/me` admin 500 bug (`auth.js` L15/627). |
| **Coding Platform Admin & Worker Health** | `AdminCodingManager.jsx` | `routes/coding.js` (`/workers/health`, `/admin/*`) | **Verified Working** | Manages coding problems, test cases, bulk tests, reference validation, contests, rejudging, and inspects **coding judge worker leases/heartbeats (`coding_judge_jobs`)**. |
| **Support Tickets & Notifications** | `SupportTicketsPanel.jsx`, `NotificationsCenter.jsx`, `NotificationBell.jsx` | `routes/support.js`, `routes/notifications.js`, `notificationService.js` | **Partially Functional** | In-app notifications and support ticket lifecycle work. **Unwired email worker:** `notificationService.js` enqueues `'send_email_notification'` into `background_jobs`, which has no worker consumer and no SMTP configuration. |
| **Audit & Compliance Log Viewer** | **None** | `services/audit.js` (`logAudit`, `getAuditLogs`) + `008_governance.sql` (`audit_log`) | **Backend-Only / Unwired** | `audit_log` table and `getAuditLogs()` exist, but `logAudit()` is only called in 2 places (`auth.js` `LOGIN`, `college.js` `BULK_IMPORT`), and **zero API endpoints or Admin UI pages expose audit logs**. |
| **General Async Job Queue (`background_jobs`)** | **None** | `services/jobQueue.js`, `021_performance_indexes.sql` (`background_jobs`) | **Orphaned Infrastructure** | `jobQueue.js` exposes `registerJobHandler`, `enqueueJob`, and `processNextJob`, **but no server entrypoint starts a worker loop** and only `performance.test.js` calls `processNextJob()`. |

---

## 6. AI Engine & Background Services Assessment

- **What Works Exceptionally Well (Preserve):** `apps/api/src/services/ai/` (`provider.js`, `modelRouter.js`, `streamClient.js`, `contextManager.js`, `qualityEvaluator.js`, `telemetry.js`) + `sharedSecurityStore.js` provide production-grade circuit breakers, multi-provider failover (`OpenRouter`, `Groq`, `NVIDIA`, `Gemini`), response quality scoring, SSE streaming, PostgreSQL-backed token telemetry (`ai_usage_logs`), and single-flight AI generation leases (`ai_generation_leases`).
- **What Should NOT Be Assumed Operational:** The three Python folders under `services/` (`services/ai`, `services/rag_chatbot`, `services/ml_microservice`) are isolated prototypes rather than wired production AI pipelines (`load_wine()`, 6 static TF-IDF topics, 8 hardcoded RAG strings).
