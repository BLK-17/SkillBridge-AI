# SkillBridge AI — System Architecture

## 1. High-Level Platform Topology

SkillBridge AI is a full-stack career intelligence, assessment, and workforce alignment platform organized as a Node.js + React workspace with PostgreSQL 18 persistence and an optional Python AI microservice layer.

```text
Browser SPA (React 19 + Vite + Tailwind + DesignSystem + i18n)
   │
   ├── Public Routes: /, /verify, /verify/:code, /login, /register
   └── Protected Portals: /student/*, /college/*, /industry/*, /admin/*
           │
           ▼  REST + SSE (JWT Bearer + Request-ID + Rate Limiters)
Express 5 REST API (apps/api/src/server.js)
   ├── Security Layer: Helmet, CORS, authMiddleware, rateLimiter, sessionSecurity
   ├── Performance Layer: responseTimingMiddleware, cacheService, pagination, txHelper, jobQueue
   ├── Multi-Provider AI Engine: provider.js, modelRouter.js, streamClient.js, contextManager.js, qualityEvaluator.js, telemetry.js
   │      ├── Groq (OpenAI-compatible + SSE)
   │      ├── NVIDIA NIM (OpenAI-compatible + SSE)
   │      ├── OpenRouter (OpenAI-compatible + SSE)
   │      └── Google Gemini (@google/genai + model fallback + stream)
   ├── Feature Modules:
   │      ├── Student & Career (/api/students, /api/students/me/career, /api/roadmap)
   │      ├── Resume & ATS Studio (/api/resumes)
   │      ├── AI Mock Interviews & Analytics (/api/ai/mock-interview, /api/interview-analytics)
   │      ├── Isolated Coding Platform (/api/coding — node:vm JS sandbox + isolated Python -I)
   │      ├── Jobs & GitHub Portfolio (/api/jobs, /api/github)
   │      ├── College & Industry (/api/college, /api/college/drives, /api/industry, /api/workforce, /api/intelligence)
   │      ├── Certificates & Gamification (/api/certificates, /api/gamification)
   │      ├── Reporting & Exports (/api/reports — PDF 1.4, BOM CSV, OOXML XLSX)
   │      └── Super Admin & Comms (/api/admin, /api/notifications, /api/support)
   │
   ▼
PostgreSQL 18 (schema.sql + migrations 002–028 via initDb.js)
```

## 2. Database & Migration Architecture

- **Runner:** `apps/api/src/initDb.js` acquires a PostgreSQL advisory lock (`834725109`), tracks applied scripts in `skillbridge_migrations`, runs each migration inside a `BEGIN`/`COMMIT` transaction, and skips demo seeds (`004`, `006`) when `NODE_ENV === 'production'`.
- **Migrations `020`–`028` (Additive & Idempotent):**
  - `020_ai_engine_telemetry.sql`: `ai_usage_logs` + user/provider/task indexes.
  - `021_performance_indexes.sql`: composite/partial indexes across core tables + `background_jobs` queue table.
  - `022_student_goals_recommendations.sql`: `learning_goals`, `student_saved_recommendations`.
  - `023_resume_platform.sql`: `resumes`, `resume_versions`.
  - `024_coding_platform.sql`: `coding_problems`, `coding_submissions`, `coding_contests`, `coding_contest_entries`.
  - `025_jobs_github_portfolio.sql`: `job_applications`, `github_connections`.
  - `026_college_drives_industry_analytics.sql`: `college_companies`, `placement_drives`, `placement_drive_registrations`.
  - `027_certificates_gamification.sql`: `digital_certificates`, `gamification_profiles`, `gamification_xp_events`, `gamification_challenge_progress`.
  - `028_admin_notifications_support.sql`: extends `users_role_check` for `admin` (signup still restricted to `student|college|industry`), adds `users.is_active`, `notifications`, `notification_preferences`, `support_tickets`, `platform_announcements`.

## 3. Security & Authorization Boundaries

- **Public Endpoints:** `/api/health`, `/api/ready`, `/api/health/metrics`, `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`, and sanitized `GET /api/certificates/verify/:code`.
- **Role Enforcement:** All private routers require valid HS256 JWT (`authenticateToken`) verified against `revoked_access_tokens` and enforce strict role gates via `requireRole(...)`.
- **Admin Governance:** Public `/api/auth/register` rejects `role: 'admin'`. Admin accounts can only be provisioned via operator/database seeding.
- **Sandboxed Code Execution:** JavaScript runs inside restricted `node:vm` contexts blocking `process`, `require`, `fs`, `net`, and `eval`; Python runs in isolated `-I` subprocesses with restricted system imports and hard execution timeouts.

## 4. Frontend Design System & Localization

- **Design Tokens:** Warm paper light palette (`#f5f6f3` paper, `#16232e` ink, `#2f6f62` teal, `#e2643c` coral, `#c7861a` amber) defined in `apps/web/src/styles/design-tokens.css`, paired with translucent glassmorphism utilities (`--sb-glass-bg`, `backdrop-filter: blur(14px)`).
- **Code Splitting:** Route-level `React.lazy` chunks + Vite `manualChunks` (`react-vendor`, `charts-vendor`, `flow-vendor`, `ui-vendor`).
- **i18n:** `I18nProvider` (`en`, `te`, `hi`, `mr`) with `Intl.NumberFormat` and `Intl.DateTimeFormat` aligned to `en-IN`, `te-IN`, `hi-IN`, `mr-IN`.
