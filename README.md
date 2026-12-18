# SkillBridge AI (v6.0.0-rc.1)

> **AI-powered platform bridging the gap between academic skills and industry demands** — connecting students, colleges, industry partners, and platform administrators across Maharashtra and India.

[![CI](https://github.com/BLK-17/SkillBridge-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/BLK-17/SkillBridge-AI/actions)

---

## Overview

SkillBridge AI provides four integrated workspaces plus a public credential verification portal and multi-language support (**English**, **తెలుగు**, **हिन्दी**, **मराठी**):

- **Students** — Coding Arena Practice Hub (100 original problems: 40 Easy, 40 Medium, 20 Hard across 1,644 evaluation cases, `10/20/50` pagination) & 42/58 Side-by-Side Workspace (stub-only starter code, durable PostgreSQL `coding_judge_jobs` queue + `coding_private_evaluations` isolation, Idempotency-Key deduplication, Cancel/Retry/Compare Attempts, `Unavailable` honest unmeasured memory reporting, live JS/TS/Python 3.12/SQL execution + 16 runtime adapters & 15 modular worker Dockerfiles), personalized AI learning roadmaps, Learning Goals, Course & Project Recommendations, Digital Skill Passport, Resume & ATS Studio, Mock Interviews, Job & Internship Marketplace, GitHub Portfolio Analyzer, QR Digital Certificates, and XP/Streaks Gamification.
- **Colleges** — Curriculum–industry alignment analytics, student enrollment & consent-gated verification, placement drives & company partner management, early-warning indicators, project review center, and Maharashtra district-level skill heatmaps.
- **Industry** — Labor market intelligence (LMI), job postings & applicant recruiter pipeline, workforce shortage analytics, regional skill heatmaps, and consented talent discovery.
- **Super Admin** — User management, college verification, Coding problem & worker health monitor, feedback queue, platform announcements, AI engine telemetry dashboard, and support ticket triage.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 8, Tailwind CSS, React Router, Chart.js, XY Flow, Lucide Icons, `qrcode.react` |
| **Backend API** | Node.js 22+, Express 5, PostgreSQL 18 (migrations `schema` + `002`–`032`), OpenAPI 3.1 V6 Spec, MongoDB (optional) |
| **AI Engine** | Multi-provider router, circuit breaker & SSE streaming (`Groq`, `NVIDIA NIM`, `OpenRouter`, `Google Gemini`), Python FastAPI microservice |
| **Coding Judge** | Durable PG queue (`coding_judge_jobs`), `coding_private_evaluations` + `SKILLBRIDGE_PRIVATE_EVAL_DIR`, HTTP worker dispatch (`judgeHttpServer.js`), 15 modular `apps/judge/Dockerfile*` images |
| **Packages & SDKs** | `@skillbridge/ui`, `@skillbridge/sdk`, `@skillbridge/ai-engine`, `@skillbridge/judge-client` (`6.0.0-rc.1`), `skillbridge-ai-client` (`6.0.0rc1`) |
| **Exports & i18n** | Zero-dependency PDF 1.4, formula-safe CSV, OOXML `.xlsx`, localized `en-IN` / `te-IN` / `hi-IN` / `mr-IN` |
| **Deployment** | Netlify (frontend), Render (backend), Docker Compose modular judge profiles |

---

## Documentation Index

- **[System Architecture](docs/ARCHITECTURE.md)** — Topology, security invariants, database migrations (`002`–`032`), and AI failover design
- **[Coding Arena V6 OpenAPI 3.1 Spec](docs/openapi.v6.yaml)** & **[API Reference](docs/API_REFERENCE.md)** — Student coding hub (100 problems), idempotent submit, cancel/retry, and portal REST endpoints
- **[16-Language Compiler Matrix](docs/v6/COMPILER_MATRIX.md)** — Live host runtimes (`JS`, `TS`, `Python 3.12`, `SQLite`) & container-gated adapters (`C`, `C++`, `Java`, `C#`, `Go`, `Rust`, `Kotlin`, `Ruby`, `PHP`, `Swift`, `R`, `Bash`)
- **[V6.0 Quality Scorecard](docs/v6/QUALITY_SCORECARD.md)**, **[Release Readiness](docs/v6/RELEASE_READINESS.md)** & **[Final Report](docs/v6/FINAL_REPORT.md)** — Post-edit verification (`393/393` tests), live durable queue metrics, browser QA & host blockers
- **[Installation & Local Setup](docs/INSTALLATION.md)** — Local PostgreSQL 18, environment setup, and test commands
- **[Deployment Guide](docs/DEPLOYMENT.md)** — Netlify, Render, Docker Compose worker profiles, and production checklist
- **[Release Notes](docs/RELEASE_NOTES.md)** & **[Changelog](CHANGELOG.md)** — `v6.0.0-rc.1` release candidate details

---

## Quick Start

### Prerequisites
- **Node.js** ≥ 22 (recommended) or ≥ 18
- **Docker** & **Docker Compose** (or local PostgreSQL 18 via `scripts/local-postgres.mjs`)
- **Python** ≥ 3.10 (for sandboxed Python coding evaluation and AI microservices)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/BLK-17/SkillBridge-AI.git
cd SkillBridge-AI
cp .env.example .env
```

### 2. Run Locally (Without Docker)

```bash
# Install dependencies cleanly from lockfile
npm ci

# Start local PostgreSQL 18 (Windows helper) or Docker Postgres
node scripts/local-postgres.mjs start

# Initialize database schema & migrations (schema + 002–031)
npm --workspace apps/api run db:init

# Start frontend (http://localhost:5173) + backend (http://localhost:4000)
npm run dev
```

---

## Common Scripts

```bash
npm run dev                  # Start frontend + backend in dev mode
npm run build                # Build both apps for production
npm run lint                 # ESLint (--max-warnings 0) + API syntax check
npm run typecheck:contracts  # Verify shared TypeScript contracts
npm run verify:integration   # Ephemeral PostgreSQL integration & quality gates

# Workspace-specific
npm --workspace apps/web run test     # Frontend tests
npm --workspace apps/api run test     # Backend tests
npm --workspace apps/api run db:init  # Initialize/migrate database
```

---

## Deployment

- **Frontend (Netlify):** Configured via `netlify.toml` (build base: `apps/web`).
- **Backend (Render):** Configured via `render.yaml` with managed PostgreSQL. Set environment variables in the Render dashboard.

---

## Contributors & License

Built by [BLK-17](https://github.com/BLK-17) and [JaswanthCodeHub](https://github.com/JaswanthCodeHub).

MIT © [BLK-17](https://github.com/BLK-17) & [JaswanthCodeHub](https://github.com/JaswanthCodeHub)
