# SkillBridge AI

> **AI-powered platform bridging the gap between academic skills and industry demands** — connecting students, colleges, industry partners, and platform administrators across Maharashtra and India.

[![CI](https://github.com/BLK-17/SkillBridge-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/BLK-17/SkillBridge-AI/actions)

---

## Overview

SkillBridge AI provides four integrated workspaces plus a public credential verification portal and multi-language support (**English**, **తెలుగు**, **हिन्दी**, **मराठी**):

- **Students** — Personalized AI learning roadmaps, Learning Goals, Course & Project Recommendations, Digital Skill Passport, Resume & ATS Studio (live templates, version snapshots, PDF export), Mock Interviews (text, voice, and local video rehearsal + analytics PDF reports), Isolated Coding Arena (JavaScript & Python sandbox, contests, leaderboard), Job & Internship Marketplace, GitHub Portfolio Analyzer, QR Digital Certificates, and XP/Streaks Gamification.
- **Colleges** — Curriculum–industry alignment analytics, student enrollment & consent-gated verification, placement drives & company partner management, early-warning indicators, project review center, and Maharashtra district-level skill heatmaps.
- **Industry** — Labor market intelligence (LMI), job postings & applicant recruiter pipeline, workforce shortage analytics, regional skill heatmaps, and consented talent discovery.
- **Super Admin** — User management, college verification, platform announcements, AI engine telemetry dashboard, and support ticket triage.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 8, Tailwind CSS, React Router, Chart.js, XY Flow, Lucide Icons, `qrcode.react` |
| **Backend API** | Node.js 22+, Express 5, PostgreSQL 18 (migrations `schema` + `002`–`028`), MongoDB (optional) |
| **AI Engine** | Multi-provider router & SSE streaming (`Groq`, `NVIDIA NIM`, `OpenRouter`, `Google Gemini`), Python FastAPI microservice |
| **Exports & i18n** | Zero-dependency PDF 1.4, formula-safe CSV, OOXML `.xlsx`, localized `en-IN` / `te-IN` / `hi-IN` / `mr-IN` |
| **Infrastructure** | Docker Compose, Qdrant (optional), Nginx |
| **Deployment** | Netlify (frontend), Render (backend) |

---

## Documentation Index

- **[System Architecture](docs/ARCHITECTURE.md)** — Topology, security invariants, database migrations (`002`–`028`), and AI failover design
- **[API Reference](docs/API_REFERENCE.md)** — Complete REST & SSE endpoint reference across all portals
- **[Feature Matrix](docs/FEATURE_MATRIX.md)** — Implemented capabilities mapped to routes, UI modules, and migrations
- **[Installation & Local Setup](docs/INSTALLATION.md)** — Local PostgreSQL 18, environment setup, and test commands
- **[User Guide](docs/USER_GUIDE.md)** — Portal walkthroughs for Students, Colleges, Industry, and Admins
- **[Deployment Guide](docs/DEPLOYMENT.md)** — Netlify, Render, Docker, and production checklist
- **[Release Notes](docs/RELEASE_NOTES.md)** & **[Changelog](CHANGELOG.md)** — Release candidate details
- **[Swarm Execution & Final Report](docs/swarm/FINAL_REPORT.md)** — Multi-agent delivery, QA test results, and readiness status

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

# Initialize database schema & migrations (schema + 002–028)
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
