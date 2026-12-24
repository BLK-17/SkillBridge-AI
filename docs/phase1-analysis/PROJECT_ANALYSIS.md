# SkillBridge AI — Complete Project Analysis (`SIH26134` · Phase 1)

> **Audit Mode:** Strictly read-only repository, database-schema, API, and deployed-site analysis. No application code, database objects, Git state, or production data were modified.

---

## 1. Executive Summary

**SkillBridge AI** is an existing monorepo full-stack employability and campus-to-industry intelligence platform. A line-by-line inspection of the source tree, 32 PostgreSQL SQL scripts (`schema.sql` + `002`–`032`), auxiliary Python services, deployment manifests, and the live deployment at `https://skillbridgeai-web.onrender.com/` against the **SIH26134 (`SkillBridge-AI.pdf`)** specification reveals a **substantial, well-structured foundation** alongside **critical architectural divergences, security/integrity defects, and major unbuilt extension modules**:

1. **Core Platform Already Substantive:** Authentication (JWT + token revocation), role portals (`student`, `college`, `industry`, `admin`), PostgreSQL schema (50+ tables across `schema.sql` and migrations `002`–`032`), adaptive ReactFlow skill roadmaps, deterministic + multi-provider AI orchestration (`OpenRouter`, `Groq`, `NVIDIA`, `Gemini`), durable Coding Arena execution queues (`032_coding_v6_durable_queue_private_eval.sql`), timed voice/video Mock Interviews, Resume Builder/ATS analysis, Consent-gated College Enrollment (`017`), Employer Surveys / District Heatmaps, PDF/CSV/XLSX export builders, and public QR certificate verification (`/verify/:code`) already exist.
2. **Infrastructure Divergences vs PDF Spec:**
   - **Redis & BullMQ:** **Not present anywhere** in dependencies, `docker-compose.yml`, `render.yaml`, or source code. Coding execution uses a **PostgreSQL `FOR UPDATE SKIP LOCKED` job table (`coding_judge_jobs`)** with an in-process dispatcher (`startJudgeDispatcher()`), while `background_jobs` (`021_performance_indexes.sql` + `jobQueue.js`) has **no registered handlers or running worker loop**.
   - **Vector DB / Embedding Skill Taxonomy:** `qdrant:v1.15.0` and `mongo:7` appear only under Docker Compose `profiles: [optional-tools]` and are unused by `apps/api`. Relational PostgreSQL tables (`skills`, `skill_aliases`, `skill_relationships`) and keyword/regex extractors (`nlpService.js`) power skill normalization today. Auxiliary Python prototypes (`services/rag_chatbot`, `services/ai`) use standalone in-memory FAISS/TF-IDF over small static fixtures and are disconnected from Node runtime flows; `services/ml_microservice` is a sample Wine Cultivar classifier (`load_wine()`).
3. **5-Role PDF Spec vs 4-Role Codebase:** The codebase implements `student`, `college`, `industry`, and `admin`. **No dedicated `faculty` / `mentor` role exists** (`college` acts as TPO, curriculum planner, and project reviewer). Worse, **`GET /api/auth/me` fails with HTTP 500 for `admin` accounts** due to a role-allowlist bug in `apps/api/src/routes/auth.js`.
4. **Critical Live Bugs & Data-Integrity Risks:**
   - `GET /api/auth/me` rejects `'admin'` (`ALLOWED_ROLES` excludes `'admin'`).
   - `interviewAnalyticsService.js` queries nonexistent column names (`role`, `mode`, `strengths`, `weaknesses`, `topic`, `question_order`, `answer_text`), masked by `.catch()` on summary queries and crashing with HTTP 500 on PDF session report export.
   - `POST /api/college/drives/:driveId/register` allows students to register without verifying college enrollment, drive open status, readiness score, CGPA, branch, or backlogs.
   - `POST /api/students/me/assessments` and `POST /api/certificates/issue` accept unverified client-supplied scores/titles, allowing self-minted credentials.
   - `EarlyWarningSystem.jsx` renders `"null%"` because `GET /api/intelligence/early-warning` explicitly returns `shortageLevel: null`.

---

## 2. System Architecture & Technology Stack Audit

### 2.1 Verified Stack Inventory

| Layer | PDF Spec Expectation | Verified Codebase Implementation | Source Evidence |
|---|---|---|---|
| **Frontend Web** | React SPA (`apps/web`) + real-time job progress drawer | **React `^19.1.1`**, **Vite `8.4.4`**, **Tailwind CSS `^3.4.17`**, **React Router `^7.8.2`**, **Chart.js `^4.5.0`**, **`@xyflow/react ^12.11.6`**, **`lucide-react`**, **`qrcode.react`** | `apps/web/package.json`, `apps/web/src/App.jsx` |
| **Backend API** | Node/Express REST API (`apps/api`) | **Express `^5.1.0`**, **`pg ^8.23.0`**, **`@google/genai ^2.21.0`**, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `multer`, `pdf-parse` (`mongodb ^7.10.1` installed but unused) | `apps/api/package.json`, `apps/api/src/server.js` |
| **Database** | PostgreSQL + Vector Skill Taxonomy | **PostgreSQL 18 (`postgres:18.6-alpine`)** with **50+ tables** across `schema.sql` and migrations `002`–`032`; advisory-lock migration runner (`skillbridge_migrations`) | `docker-compose.yml`, `apps/api/src/initDb.js`, `apps/api/src/sql/` |
| **Task Queues & Workers** | Redis + BullMQ async workers | **No Redis / BullMQ.** Coding Arena uses PG `coding_judge_jobs` + `startJudgeDispatcher()`; general `background_jobs` (`021`) + `jobQueue.js` has no running consumer | `apps/api/src/services/coding/executionQueue.js`, `apps/api/src/services/jobQueue.js` |
| **Code Execution** | Sandboxed judge (`apps/judge`) | Multi-container Docker judge profiles (`15` judge profiles in `docker-compose.yml`) + API queue/evaluator; local JS VM / Python `-I` execution support | `docker-compose.yml`, `apps/judge/`, `apps/api/src/routes/coding.js` |
| **AI & NLP** | Multi-provider LLM + Skill Graph | Central AI router (`services/ai/provider.js`, `modelRouter.js`, `qualityEvaluator.js`, `streamClient.js`) supporting OpenRouter, Groq, NVIDIA, Gemini + PostgreSQL single-flight lease coordination (`ai_generation_leases`) + keyword `nlpService.js` | `apps/api/src/services/ai/`, `apps/api/src/services/sharedSecurityStore.js`, `apps/api/src/services/nlpService.js` |
| **Auxiliary Microservices** | Vector/RAG & ML | `services/ai/app/main.py` (TF-IDF over 6 static topics), `services/rag_chatbot/app.py` (64-D blake2b + FAISS over 8 hardcoded docs), `services/ml_microservice/main.py` (`load_wine()` demo). **Not wired into `apps/api` runtime paths.** | `services/ai/app/main.py`, `services/rag_chatbot/app.py`, `services/ml_microservice/main.py` |
| **Deployment** | Web + API + PG | Render (`render.yaml`), Netlify SPA (`netlify.toml`), Docker Compose (`docker-compose.yml`), local snapshot packager (`scripts/package-full-project.py`) | `render.yaml`, `netlify.toml`, `docker-compose.yml`, `AGENTS.md` |

### 2.2 Architecture Topology Diagram

```mermaid
flowchart LR
    subgraph Client ["apps/web (React 19 + Vite 8 + Tailwind + ReactFlow)"]
        Landing["Public Routes: /, /verify, /login, /register"]
        StudentUI["Student Workspace (/student/*)"]
        CollegeUI["College Workspace (/college/*)"]
        IndustryUI["Industry Workspace (/industry/*)"]
        AdminUI["Admin Console (/admin/*)"]
    end

    subgraph API ["apps/api (Express 5 · server.js)"]
        Auth["Auth & JWT Revocation (auth.js / authMiddleware.js)"]
        Routers["22 Mounted /api/* Routers + /api/nlp/*"]
        AICore["Multi-Provider AI Engine + SSE + Quality Evaluator"]
        JudgeDisp["startJudgeDispatcher() [ACTIVE]"]
        OrphanQ["jobQueue.js -> background_jobs [NO WORKER LOOP]"]
    end

    subgraph Data ["Persistence & Queues"]
        PG[("PostgreSQL 18 (schema + 002..032)")]
        Optional["Qdrant v1.15.0 & Mongo 7 (docker optional-tools, UNUSED)"]
        RedisGap["Redis / BullMQ (MISSING — required in PDF §2.6/§3.2)"]
    end

    subgraph UnusedPy ["Disconnected Auxiliary Python Services"]
        PyAI["services/ai (TF-IDF)"]
        PyRAG["services/rag_chatbot (FAISS 8 docs)"]
        PyML["services/ml_microservice (sklearn wine)"]
    end

    Client -->|HTTPS / REST + SSE + Bearer JWT| API
    Routers --> PG
    AICore --> PG
    JudgeDisp -->|FOR UPDATE SKIP LOCKED| PG
    OrphanQ -.->|Writes queued rows only| PG
    API -.->|No runtime calls| UnusedPy
    API -.->|Not configured| RedisGap
    API -.->|Not configured| Optional
```

---

## 3. Repository Structure Inspection

```text
SkillBridge-AI-main/
├── package.json                  # Workspace scripts
├── render.yaml                   # Render deployment blueprint (API + Web + PG; env placeholders for AI keys)
├── netlify.toml                  # SPA fallback redirects for frontend hosting
├── docker-compose.yml            # postgres:18.6-alpine, api, ai, web, 15 coding judge profiles, optional mongo/qdrant
├── .env.example                  # Documented env vars (no Redis, no SMTP vars)
├── AGENTS.md                     # Local delivery zip rule (../SkillBridge-AI-Complete.zip)
├── scripts/
│   └── package-full-project.py   # Offline packaging + verification metadata script
├── shared/
│   └── interviewContract.mjs     # Shared Zod/contract validators for mock interviews
├── docs/
│   ├── ARCHITECTURE.md           # Existing summary (lists 002-028, omits 029-032)
│   ├── API_REFERENCE.md          # Existing short table (misses several routes/bugs)
│   └── FEATURE_MATRIX.md
├── apps/
│   ├── api/
│   │   ├── src/server.js         # Main Express app (772 lines), mount points, metrics, lifecycle
│   │   ├── src/initDb.js         # Schema + sequential SQL migration runner with advisory lock 834725109
│   │   ├── src/middleware/       # authMiddleware.js, role.js, CORS/CSRF/rate limiting
│   │   ├── src/routes/           # 22 route modules (ai, college, student, industry, coding, admin, etc.)
│   │   ├── src/services/         # 25+ business services, AI router, PDF/CSV/XLSX export builders
│   │   ├── src/sql/              # schema.sql + 002..032 SQL migrations
│   │   └── src/tests/            # interviewAnalytics.test.js, adminNotifications.test.js, collegeIndustry.test.js
│   ├── web/
│   │   ├── src/App.jsx           # React Router routes, protected routes, code-splitting
│   │   ├── src/lib/api.js        # Fetch wrapper with Bearer JWT & timeout/error normalization
│   │   ├── src/pages/            # Landing, Login, Register, CertificateVerifyPage, Student, College, Industry, Admin
│   │   └── src/components/       # layout, student/* (39 files), college/* (7 files), industry/* (3 files), roadmap/* (9 files), admin/*
│   └── judge/                    # Isolated coding execution judge runtime
└── services/
    ├── ai/                       # Standalone Python TF-IDF prototype (unwired)
    ├── rag_chatbot/              # Standalone FAISS/blake2b RAG prototype (unwired)
    └── ml_microservice/          # Sample UCI Wine demo service (unwired)
```

---

## 4. User Role & Access Control (RBAC) Audit

PDF Sections §1–§2 specify **5 user personas**: Student, Faculty/Mentor, College Admin/TPO, Industry Recruiter, and System Administrator. Code verification (`apps/api/src/middleware/authMiddleware.js` lines 5–10, `apps/api/src/middleware/role.js`, `apps/api/src/routes/auth.js`, and all route files) shows only **4 database/JWT roles**: `'student'`, `'college'`, `'industry'`, `'admin'`.

| User Role | UI Workspace & Navigation | Backend Role Guard | Verified Access Control, Gaps & Security Issues |
|---|---|---|---|
| **1. Student** (`student`) | `/student/*` (`Student.jsx`, sidebar with Journey, Roadmap, Skills, Resume, Coding, Mock Interview, Jobs, GitHub, Certificates, Gamification, Reports) | `requireRole('student')` applied cleanly on `/api/students`, `/api/roadmap`, `/api/students/me/career`, `/api/resumes`, `/api/interview-analytics`, `/api/github`, `/api/certificates` (user-scoped routes), `jobs.js` student endpoints, `gamification.js` user routes | **Security/Integrity Gaps:**<br>1. `POST /api/college/drives/:driveId/register` (`collegeDrives.js` L101–115) checks `requireRole('student')` ONLY — fails to verify enrollment at the owning college, drive `'open'` status, readiness score, CGPA, branch, or backlogs.<br>2. `POST /api/students/me/assessments` (`student.js` L1438–1560) lets students POST arbitrary `score`/`maxScore` into `assessments` (`source: 'self_reported_assessment'`).<br>3. `POST /api/certificates/issue` (`certificateService.js` L9–36) lets students mint certificates with arbitrary `title`/`skillName`/`score` with zero server verification. |
| **2. Faculty / Mentor** *(Missing Role)* | **No workspace exists.** Project reviews and curriculum gaps live under `/college/*` | **Not in `ALLOWED_ROLES`** anywhere (`authMiddleware.js`, `auth.js`, SQL `users.role` constraint) | **Critical Functional Gap:** PDF Module 4 requires Faculty/Mentor annotation on resumes/repos/roadmaps, remediation queueing into *Today's Action*, and 1-on-1 Office Hours scheduling. Currently overloaded onto `college` only for `projectReviews.js`. |
| **3. College Admin / TPO** (`college`) | `/college/*` (`College.jsx`, Curriculum, Demand, Simulator, Alignment, Early Warning, District Heatmaps, Project Reviews, Placement Drives, Company Partners, Accreditation modal, Reports) | `requireRole('college')` on `/api/college`, `/api/college/drives` (management routes), `projectReviews.js`, `reports.js` (`/college/curriculum`), `workforce.js` (`/analytics`) | **Gaps:**<br>1. **Verified vs Unverified College:** Enrollment requires `college_verifications` (`college_enrollments`), whereas curriculum/alignment/drive endpoints use `requireRole('college')` without consistently checking institutional verification status.<br>2. Student directory/pipeline queries rely on `email` / `target_role` due to missing academic transcript columns (`cgpa`, `active_backlogs`, department cohort tags) in `student_profiles`.<br>3. Cannot review student resumes/roadmaps with inline annotations or manage offer conflicts across drives. |
| **4. Industry Recruiter** (`industry`) | `/industry/*` (`Industry.jsx`, Demand, Job Postings, `RecruiterPipeline`, `TalentDiscoveryPanel`, `WorkforceAnalyticsPanel`, District Insights, Employer Surveys, Reports) | `requireRole('industry')` on `/api/industry`, `/api/workforce/talent`, `/api/jobs/recruiter/applications`, `/api/jobs/applications/:applicationId/status`, `/api/reports/industry/workforce` | **Consent & Privacy Positive:** Talent discovery and `/project-reviews` respect opt-in `talent_visible` / `pilot_consent`.<br>**Gaps:** No tokenized Evidence Packet viewer (`/evidence/:token`), no passcode verification or access audit logging, no multi-stage campus drive interview feedback loop tied to `placement_drive_registrations`. |
| **5. System Administrator** (`admin`) | `/admin/*` (`Admin.jsx`, Overview, Users, College Verification, Skill Catalog, Announcements, AI Usage, Coding Platform Manager, Support Tickets) | `requireRole('admin')` on `/api/admin/*`, `coding.js` `adminGuard` (`/workers/health`, `/admin/*`), `support.js` (`PATCH /tickets/:id`), `aiEngine.js` (`scope=global`) | **CRITICAL BUG:** In `apps/api/src/routes/auth.js`:<br>• Line 15 defines `const ALLOWED_ROLES = new Set(['student', 'college', 'industry']);` (omits `'admin'`).<br>• Line 478 (`POST /login`) explicitly permits `'admin'`.<br>• Line 627 (`GET /me`) calls `validateUserRole(user.role)` which checks `ALLOWED_ROLES`, returning **HTTP 500 `'Invalid account role'`** whenever an admin loads `/api/auth/me` (session hydration on reload)!<br>**Missing Capabilities:** No Audit & Compliance Log Viewer API/UI (`audit_log` has no endpoints) and no general AI background-job retry monitor. |

### 4.1 Frontend vs Backend RBAC Enforcement Summary

- Route prefixes in `apps/api/src/server.js` properly enforce `authenticateToken` globally per router (`server.js` L244–601) except intentionally public `/api/health`, `/api/ready`, `/api/health/metrics`, `/api/auth/login`, `/api/auth/register`, and `/api/certificates/verify/:code`.
- Ownership checks (e.g., `industryRouter.delete('/job-postings/:id')` checking `AND industry_user_id = $2`, `resume.js` user scoping, `coding.js` submission ownership) are enforced on the backend — RBAC is **not** frontend-only in general, **except** where business-rule authorization (college verification, eligibility thresholds, self-reported scores, and `/auth/me` admin role check) is missing or inconsistent.

---

## 5. Deployed Live Website Inspection (`https://skillbridgeai-web.onrender.com/`)

A strictly **read-only, non-destructive** browser inspection was conducted against the live site (`visited_origins: https://skillbridgeai-web.onrender.com`, `blocked_origins: none`).

### 5.1 Publicly Accessible Routes & HTTP Behavior

| Route | Server Status | Client Behavior | Observed Content & Interactive Controls |
|---|---|---|---|
| `/` | `200` | Renders Vite SPA (`Landing.jsx`) | Navigation (`Platform`, `Portals`, `AI Engine`, `Verify Certificate`, `Sign In`, `Get Started`), Hero stats (`3 Dedicated Portals`, `4 Regional Languages`, `QR Credential Proof`, `36 District Contexts`), Interactive 5-tab capability preview (`Student`, `College`, `Industry`, `Coding`, `Mock Interview`), System & AI Engine overview cards, Maharashtra 6-region corridor cards, inline Certificate Verification widget, and Footer. |
| `/verify` | `200` | Renders `CertificateVerifyPage` | Clean verification card (`#verify-code` placeholder `SB-CERT-...`, `Verify` button). Did not submit test codes in read-only mode. |
| `/login` | `200` | Renders split-panel Login UI | Email (`#email`), Password (`#password` + `Show password` button), `Sign in to workspace`, and collapsible `"Explore a demonstration account +"` showing **Student**, **College**, and **Industry** quick-demo buttons with explicit demo-data disclaimer (not clicked to avoid auth POSTs). |
| `/register` | `200` | Renders centered Registration card | Fields: `Name`, `Email`, `Password` (`minlength="8"`), `Account type` dropdown (`College`, `Student`, `Industry`), `Create account`. |
| `/student/*`, `/college/*`, `/industry/*`, `/dashboard`, `/nonexistent-page-check` | `200` (SPA rewrite) | Client redirect to `/login` | All protected workspace dashboards require authentication and offer no unauthenticated read-only preview. Unknown URLs silently redirect to `/login` rather than displaying a 404 page. |

### 5.2 Confirmed Live Defects, Asset Issues & UX Inconsistencies

1. **External Google Fonts Blocked (`HTTP 400` / `net::ERR_BLOCKED_BY_ORB`):** Every page repeatedly fails to load the `Fraunces` / `IBM Plex Mono` / `Inter` stylesheet from `fonts.googleapis.com`, causing browsers in strict ORB/offline contexts to fall back to default system fonts.
2. **Intermittent Connection Drops / Slow Initial Chunk Load:** Initial views render `"Loading SkillBridge..."` while lazy assets fetch; transient `net::ERR_CONNECTION_CLOSED` and load timeouts (`>10s`) were observed during repeated navigations.
3. **Mobile Drawer Transparency Defect (`/` at `375x812`):** Opening the hamburger menu displays navigation items over a translucent backdrop, letting underlying page hero/heading text bleed directly through the menu links.
4. **Inconsistent Auth Page Branding & Accessibility (`/register` vs `/` and `/login`):** `/` and `/login` feature a consistent green layered icon + `"SkillBridge."` wordmark and polished split layout, whereas `/register` renders a centered card with an `"SB"` dark square badge, omits HTML `required` attributes and `id`/`label[for]` bindings, and omits the password visibility toggle.
5. **Public Language Selector Missing:** Landing page highlights `4 Regional Languages` (`English, मराठी, हिन्दी, తెలుగు`), yet no language switcher appears anywhere on public routes (`/`, `/login`, `/register`, `/verify`).
6. **Missing SEO Meta Description:** `<meta name="description">` is absent (`null`).

---

## 6. Infrastructure & Delivery Configuration Audit

- **Render (`render.yaml`):** Configures Node API web service, static/web frontend, and managed PostgreSQL. Declares placeholder env vars for `OPENROUTER_*`, `GROQ_*`, `NVIDIA_*`, `GEMINI_*`. **Zero Redis or background worker service definitions.**
- **Docker Compose (`docker-compose.yml`):** Defines `postgres:18.6-alpine`, `api`, `ai`, `web`, and `15` language/runner `judge-*` profiles, plus `mongo:7` and `qdrant:v1.15.0` gated behind `profiles: [optional-tools]`. **Zero Redis / BullMQ containers.**
- **Environment Variables (`.env.example`):** Contains JWT, DB, CORS, AI provider, and judge timeouts; lacks `REDIS_URL`, `SMTP_*` email transport (even though `notificationService.js` calls `enqueueJob('send_email_notification', ...)`), `WEBHOOK_SIGNING_SECRET`, or S3/object storage config.
- **Delivery Packaging (`AGENTS.md` + `scripts/package-full-project.py`):** Requires maintaining a single offline archive `../SkillBridge-AI-Complete.zip` with offline PostgreSQL snapshot verification via `scripts/package-full-project.py --db-snapshot <offline-copy>` (capped at 512 MB). Note: workspace is not currently initialized with `.git`.
