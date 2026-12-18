# Changelog

All notable changes for the SkillBridge AI Multi-Agent Swarm Release Candidate are documented in this file.

## [2.1.0-rc.1] — 2026-12-18 (Branch: `swarm/integration`)

### Added
- **Multi-Provider AI Engine (`AGENT-01`):**
  - Added task-aware routing (`modelRouter.js`), dynamic model fallback on `404 MODEL_UNAVAILABLE` (including Gemini candidate chain), SSE streaming (`streamClient.js` + `/api/ai/stream`), sliding-window context compaction (`contextManager.js`), response quality evaluation (`qualityEvaluator.js`), and persistent telemetry (`020_ai_engine_telemetry.sql`, `telemetry.js`, `/api/ai/engine/*`).
- **Design System & Landing Page (`AGENT-02`):**
  - Added `design-tokens.css`, glassmorphism utilities, 13 accessible reusable primitives in `DesignSystem.jsx` (re-exported from `UI.jsx`), and the editorial `Landing.jsx` page at `/`.
- **Database & Performance (`AGENT-11`):**
  - Added composite & partial PostgreSQL indexes + `background_jobs` queue table (`021_performance_indexes.sql`), `withTransaction` serialization retries (`txHelper.js`), safe pagination/cursors (`pagination.js`), bounded LRU/TTL cache with tag invalidation (`cacheService.js`), `responseTimingMiddleware`, and Vite vendor chunk splitting.
- **Reporting & Multilingual i18n (`AGENT-12`):**
  - Added zero-dependency multi-page `%PDF-1.4` generator (`pdfBuilder.js`), formula-safe CSV & OOXML `.xlsx` ZIP export builders (`exportBuilders.js`), localized report templates (`/api/reports/*`), `I18nProvider` supporting English (`en`), Telugu (`te`), Hindi (`hi`), and Marathi (`mr`), `LanguageSelector`, and `ReportExportCenter`.
- **Student Career Platform (`AGENT-03`):**
  - Added Learning Goals CRUD (`022_student_goals_recommendations.sql`, `/api/students/me/career/goals`), skill-gap-ranked Course & Project Recommendations, and grounded AI Career Mentor (`CareerMentorPanel.jsx`).
- **Resume & ATS Studio (`AGENT-04`):**
  - Added Resume Builder with 3 live templates, PDF/raw-text parser, version snapshot history & restore, Estimated ATS Compatibility scoring against job descriptions, and PDF export (`023_resume_platform.sql`, `/api/resumes/*`).
- **AI Interview Video & Analytics (`AGENT-05`):**
  - Added opt-in local video rehearsal mirror (`VideoPracticePanel.jsx`), score progression analytics (`/api/interview-analytics/summary`), and downloadable session PDF reports (`/api/interview-analytics/sessions/:id/report`).
- **Coding Assessment Platform (`AGENT-06`):**
  - Added isolated JavaScript (`node:vm`) and Python (`-I`) sandboxed execution, curated problem sets, hidden test grading, AI hints with deterministic fallback, coding contests, submission history, and leaderboard (`024_coding_platform.sql`, `/api/coding/*`, `CodingArena.jsx`).
- **Job Portal & GitHub Integration (`AGENT-07`):**
  - Added paginated Job & Internship marketplace with student skill-match ranking, application tracking, recruiter status pipeline, GitHub repository sync & engineering quality analyzer, and developer portfolio hub (`025_jobs_github_portfolio.sql`, `/api/jobs/*`, `/api/github/*`).
- **College Drives & Industry Workforce (`AGENT-08`):**
  - Added Campus Placement Drives, Company Partner Directory (`026_college_drives_industry_analytics.sql`, `/api/college/drives/*`), Workforce Analytics heatmaps, and consented Talent Discovery (`/api/workforce/*`).
- **Certificates & Gamification (`AGENT-09`):**
  - Added QR-verifiable Digital Certificates with public sanitized verification (`/verify/:code`, `/api/certificates/verify/:code`) and PDF export, plus XP, daily streaks, badges, challenges, and XP leaderboard (`027_certificates_gamification.sql`, `/api/gamification/*`).
- **Super Admin, Notifications & Support (`AGENT-10`):**
  - Added Super Admin Console (`/admin`, `/api/admin/*`), In-App & optional email Notification Center + topbar Bell + preferences (`/api/notifications/*`), and Support Ticket system (`/api/support/*`, `028_admin_notifications_support.sql`).

### Preserved
- Left owner-managed `.github/workflows/ci.yml`, `package.json`, `package-lock.json`, `rateLimiter.js`, `sessionSecurity.js`, and `sharedSecurityStore.js` unmodified.
