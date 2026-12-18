# Changelog

All notable changes for the SkillBridge AI Multi-Agent Swarm releases are documented in this file.

## [6.0.0-rc.1] — 2026-12-18 (Branch: `swarm/v6-production-completion`)

### Added & Upgraded
- **Durable PostgreSQL Judge Queue, Idempotency & Private Evaluation Separation (`032_coding_v6_durable_queue_private_eval.sql`):** Replaced volatile async queue reliance with PostgreSQL `coding_judge_jobs` (`FOR UPDATE SKIP LOCKED`, worker leases, heartbeats, automatic stale-lease recovery & dead-lettering), added `Idempotency-Key` duplicate submission replay (`200` replay), `/submissions/:id/cancel` and `/submissions/:id/retry`, separated confidential test data in `coding_private_evaluations` + optional external `SKILLBRIDGE_PRIVATE_EVAL_DIR`, and hooked automatic problem bank seeding into `initDb.js`.
- **16 Runtime Adapters, Remote Dispatch & Honest Memory Telemetry (`codeExecutor.js`, `languageRegistry.js`, `judgeHttpServer.js`, `sqlSandbox.js`):** Implemented compile & execution adapters for all 16 languages, added GNU `/usr/bin/time` Linux RSS memory tracking (`memoryMeasured` + `null`/`Unavailable` when unmeasured), disabled Windows `System32\bash.exe`, and added HTTP worker server dispatch (`SKILLBRIDGE_JUDGE_DISPATCH_URL`) alongside 15 modular `apps/judge/Dockerfile*` images and `/var/tmp/sb:exec` Compose mounts.
- **100 Validated Original Problems (`problemBankV6.js` + `problemSeed.js`):** Expanded cleanly to `40 Easy`, `40 Medium`, and `20 Hard` (`100` total, `300` public + `1,344` private = `1,644` DB cases across 28 topics/SQL) with verified stub-only starter code (`100/100` non-passing).
- **Coding Arena V6 Controls, Admin Feedback Inbox & `6.0.0-rc.1` SDKs (`CodingArena.jsx`, `CodeEditorPane.jsx`, `AdminCodingManager.jsx`, `docs/openapi.v6.yaml`, `packages/*`):** Added live submission Cancel, Retry, side-by-side Compare Attempts modal, `10/20/50` pagination selector, Copilot FAB spacing clearance, Admin Student Feedback Inbox + durable queue metrics, V6 OpenAPI spec, and `@skillbridge/*@6.0.0-rc.1` npm/Python SDK updates.

## [5.0.0-rc.1] — 2026-12-18 (Branch: `swarm/v5-integration`)

### Added & Upgraded
- **Coding Arena Opening Page Hub & 7-Column Table (`swarm/v5-integration`, `e767631`, `1f79e7b`):** Replaced single-problem direct entry with a dedicated **Practice Hub** (`Overview Cards`, `QUESTION | DIFFICULTY | TESTCASES PASSED | SCORE | STATUS | BOOKMARK | OPEN` fitted cleanly without horizontal clipping at `1440px`, search/difficulty/topic/status/company/bookmarked/recommended filters, sorting, pagination, and preserved scroll/filter state).
- **Independent Best/Latest Tracking, Capped Scoring & Leaderboard Fix (`0c385ab`, `031_coding_v5_hub_bookmarks_drafts.sql`):** Separated Best vs Latest attempt counts and capped scores strictly `<= maxScore` (`computeNormalizedAttemptScore`), fixed multi-submission leaderboard join multiplication in `getCodingLeaderboard`, and added `coding_bookmarks`, duplicate-safe `coding_problem_votes`, `coding_problem_feedback`, `coding_drafts`, and opt-in `is_shared` public submissions.
- **Side-by-Side 42/58 Workspace, Editor Controls & Submission Actions:** Fixed desktop `lg:w-auto` split panes, added draggable horizontal/vertical splitters, light-blue examples, math superscript constraints, `Your Task`, `Helpful` + `Give Feedback`, `Save`/`Format`/word-wrap editor controls with dirty-reset confirmation, `Your Submissions` vs `Public Submissions`, and functional Eye Details modal, Restore, Download, and Share actions.
- **OpenAPI Spec & SDK Helper Parity (`9262b94`):** Added [`docs/openapi.coding-v5.yaml`](docs/openapi.coding-v5.yaml) and V5 `listProblems`, `toggleBookmark`, `getDraft`, `saveDraft`, `shareSubmission`, `listPublicSubmissions` methods to `@skillbridge/judge-client`.

## [4.0.0-rc.1] — 2026-12-18 (Branch: `swarm/v4-integration`)

### Added & Upgraded
- **16-Language Compiler Probes & Modular Worker Images (`swarm/v4-judge`, `1308da2`):** Extended `languageRegistry.js` to probe 7 core + 9 extended runtimes (`CONTAINER_ISOLATED_ONLY` enforcement for extended languages, honest `infrastructure_unavailable` reporting), added C/C++/Java `stitchDriverCode` support, and created modular `apps/judge/Dockerfile.{python,cpp,java}` + `docker-compose.yml` profiles.
- **Stub-Only Starter Templates & 294-Case Invisible Evaluation Suites (`swarm/v4-judge`, `03e2876`):** Replaced full starter implementations with clean stub templates across all 10 problems, added `Subarray Sum Equals K` & `Shortest Path in Unweighted Graph` plus a `114`-case `sliding-window-rate-limiter` suite and `30`-case suites (`294` total DB-persisted cases), added bulk test-case import (`/admin/problems/:slug/bulk-test-cases`), and stripped all student-facing `"Hidden Test Cases"` labels and private counts.
- **Async Queue & Real-Time SSE/Polling Progress (`swarm/v4-judge`, `ff1f6fc`):** Added `030_coding_v4_async_suites.sql`, `POST /api/coding/submit` (`async: true` HTTP `202`), `/submissions/:id/status`, `/submissions/:id/stream`, worker `__SB_PROGRESS__` IPC tracking, `GET /workers/health`, serialized DB status updates preventing terminal-verdict clobbering, and matching async methods in `@skillbridge/judge-client`.
- **Reference-Inspired 3-Pane Coding Arena & Worker Monitor (`swarm/v4-ui`):** Rebuilt `CodingArena.jsx` with resizable split panes, `Description` / locked `Editorial` / auto-opening `Submissions` tab (live progress bar + reload restoration), dark code editor (`CodeEditorPane.jsx`) with `Next Problem` & `Reset Code`, `Testcase` / `Test Result` console, zero hidden-test badges/locks, and `AdminCodingManager` live worker matrix.

## [3.0.0-rc.1] — 2026-12-18 (Branch: `swarm/v3-integration`)

### Added & Upgraded
- **AI Reliability (`swarm/v3-ai`):** Updated defaults & fallback chains to verified live models (`gemini-3.5-flash-lite`, `openrouter/free`), added explicit `closed`/`open`/`half_open` circuit-breaker states in telemetry/health, extended bounded exponential jitter retry for transient `429`/`5xx`/timeouts, added `coding_hint`/`coding_explain`/`test_generation` routes plus `POST /api/ai/engine/coding-explain`, and aligned `render.yaml` & `docker-compose.yml`.
- **Process-Isolated 7-Language Judge (`swarm/v3-judge`):** Moved execution out of the primary Express process into spawned child-process workers (`judgeWorker.js`) managed by `CodingExecutionQueue`, added isolated `:memory:` SQLite SQL sandbox (`sqlSandbox.js`), live 7-language capability probing (`languageRegistry.js` covering Python, JS, TS, SQL, C, C++, Java with honest `infrastructure_unavailable` reporting when native compilers are absent), and strict runtime/memory/output/compile verdicts.
- **Hidden Test Case Engine & Admin Manager (`swarm/v3-judge` + `swarm/v3-ui`):** Added migration `029_coding_judge_and_test_suites.sql` separating private `coding_problem_test_cases` from public samples, expanded library to 8 problems x 15 validated test cases (`120` total), enforced `run` vs `submit` confidentiality (`Public X/Y` + `Hidden A/B` + `Confidential test` pills), built `AdminCodingManager` with pre-publish reference validation & oracle-verified AI test synthesis, added line-numbered Find/Replace/Theme/Fullscreen/Custom-Input editor tools, fixed `360px` header overflow (`workspace-shell.css`), and fixed direct self-contained route rendering (`Student.jsx`).

## [2.1.0-rc.1] — 2026-12-18 (Branch: `swarm/integration`, Merged PR #1)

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
