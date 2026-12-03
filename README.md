# SkillBridge AI

> **AI-powered platform bridging the gap between academic skills and industry demands** — connecting students, colleges, and industry partners across Maharashtra, India.

[![CI](https://github.com/BLK-17/SkillBridge-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/BLK-17/SkillBridge-AI/actions)

---

## Overview

SkillBridge AI is a full-stack platform designed for three core personas:

- **Students** — Personalized AI learning roadmaps, Digital Skill Passport, mock interviews (text & voice simulation or coached practice), and AI-powered project recommendations.
- **Colleges** — Curriculum–industry alignment analytics, student enrollment & verification, early-warning indicators, and Maharashtra district-level skill heatmaps.
- **Industry** — Labor market intelligence (LMI), talent visibility & pipeline analytics, and workforce demand forecasting.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite, Tailwind CSS, React Router, Chart.js, XY Flow |
| **Backend API** | Node.js, Express 5, PostgreSQL 18, MongoDB (optional) |
| **AI Service** | Python, FastAPI, Google Gemini, Groq, NVIDIA NIM, OpenRouter |
| **Microservices** | Streamlit, Scikit-learn, FAISS, LangChain |
| **Infrastructure** | Docker Compose, Qdrant (optional), Nginx |
| **Deployment** | Netlify (frontend), Render (backend) |

---

## Architecture & How It Works

```mermaid
flowchart TB
    subgraph Client ["1. Frontend — React 19 SPA (apps/web)"]
        S["Student Portal<br/>Roadmaps, Mock Interview, Skill Passport"]
        C["College Portal<br/>Enrollment, Verification, District Heatmap"]
        I["Industry Portal<br/>LMI, Talent Pipeline, Forecasting"]
    end

    subgraph Backend ["2. Backend — Express 5 API (apps/api)"]
        MW["Auth (JWT) + Role Guard + Rate Limiter"]
        SVC["Domain Services<br/>Roadmap, Interview, Enrollment, Skill Evidence"]
        PROV["AI Provider Router<br/>(Fallback Chain + Guided Fallback)"]
    end

    subgraph Data ["3. Persistence — PostgreSQL 18"]
        PG[("PostgreSQL 18<br/>Users, Roadmaps, Interviews, Skill Evidence")]
    end

    subgraph AI ["4. AI & Microservices (services/)"]
        FAST["FastAPI AI Service (services/ai)"]
        LLM["Gemini → Groq → NVIDIA → OpenRouter"]
        MICRO["RAG Chatbot · ML Service · GenAI Studio · Streamlit Hub"]
    end

    S & C & I -->|HTTPS / REST + JWT| MW
    MW --> SVC
    SVC -->|SQL Queries & Migrations| PG
    SVC -->|AI Generation & Evaluation| PROV
    PROV -->|HTTP| FAST
    FAST --> LLM
    SVC -.->|Optional Tools| MICRO
```

### Runtime Flow (Step by Step)
1. **Authentication & Role Routing:** Users sign in through the React SPA (`apps/web`). The Express API (`apps/api`) verifies credentials against PostgreSQL 18, issues a JWT, and enforces role-based access (`student`, `college`, `industry`).
2. **Student Workflow (Roadmaps & Mock Interviews):**
   - When a student requests a learning roadmap or starts a mock interview (text or voice), the API creates/updates session state in PostgreSQL 18 and syncs progress every 15 seconds.
   - AI requests go through the provider router, which tries configured LLM providers in sequence (**Gemini → Groq → NVIDIA → OpenRouter**) and falls back to guided/deterministic responses if providers are unavailable.
   - Completed interviews and projects update the student's **Skill Evidence** and **Digital Skill Passport**.
3. **College & Industry Workflows:**
   - **Colleges** manage student enrollments, trigger verification events, and inspect district-level skill heatmaps backed by aggregated PostgreSQL queries.
   - **Industry** partners view talent visibility, readiness scores, and labor market intelligence derived from verified student skill evidence.
4. **Supporting Microservices (`services/`):** Specialized services (`rag_chatbot` with FAISS/LangChain, `ml_microservice`, `genai_studio`, `streamlit_hub`) run alongside the core stack for document Q&A, ML predictions, and interactive data tools.

---

## Project Structure

```text
SkillBridge-AI/
├── apps/
│   ├── api/                  # Express.js REST API (Node.js)
│   │   └── src/
│   │       ├── server.js     # Main server entry
│   │       ├── config/       # Environment & runtime config
│   │       ├── routes/       # API route handlers
│   │       ├── services/     # Business logic & AI integration
│   │       ├── middleware/   # Auth, rate limiting & error handling
│   │       ├── sql/          # SQL migration scripts (001–019+)
│   │       └── tests/        # API & security tests
│   └── web/                  # React + Vite SPA
│       └── src/
│           ├── App.jsx       # Root component & routing
│           ├── pages/        # Student, College & Industry portals
│           ├── components/   # Reusable UI, roadmap & interview components
│           ├── hooks/        # Interview & state hooks
│           └── lib/          # API client & utilities
├── services/                 # Python & Node.js microservices
│   ├── ai/                   # FastAPI AI service (Gemini / Groq)
│   ├── ack_api/              # Achievement Explorer API
│   ├── genai_studio/         # GenAI Apps Studio
│   ├── ml_microservice/      # ML Prediction Microservice
│   ├── rag_chatbot/          # RAG Chatbot with FAISS
│   ├── streamlit_hub/        # Data Science & CV Hub
│   └── truthy_api/           # Enterprise Auth API
├── shared/                   # Shared contracts (interviewContract.mjs)
├── infra/                    # Postgres, MongoDB & Qdrant configs
├── scripts/                  # Docker, local dev, backup & verification scripts
├── docs/                     # Verification reports & audit logs
├── docker-compose.yml        # Local Docker orchestration
├── netlify.toml              # Frontend deploy config
└── render.yaml               # Backend deploy config
```

---

## Quick Start

### Prerequisites
- **Node.js** ≥ 22 (recommended) or ≥ 18
- **Docker** & **Docker Compose** (recommended)
- **Python** ≥ 3.10 (for AI & optional microservices)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/BLK-17/SkillBridge-AI.git
cd SkillBridge-AI

# Copy environment template and fill in your DB password & AI API keys
cp .env.example .env
```

### 2. Run with Docker (Recommended)

```bash
node scripts/start-docker.mjs
```

On Windows, you can run `Start-Docker.cmd`. The startup helper creates a private `.env.docker` secret once, starts PostgreSQL 18, runs pending SQL migrations, and brings up the API, AI service, and frontend:

| Service | Local URL |
|---------|-----------|
| **Frontend** | http://localhost:8080 |
| **API Health** | http://localhost:4080/api/ready |
| **AI Service** | http://localhost:18000/health |
| **PostgreSQL 18** | `localhost:15432` |

> **Note:** For direct Compose commands after initial setup, run:
> `docker compose --env-file .env --env-file .env.docker up -d --build --wait`
> Add `--profile optional-tools` if you also want MongoDB and Qdrant.

### 3. Run Locally (Without Docker)

```bash
# Install dependencies
npm install

# Start PostgreSQL via Docker (set DB_PORT=15432 in .env if using Docker DB)
docker compose up postgres -d

# Initialize database schema
npm --workspace apps/api run db:init

# Start frontend + backend in dev mode
npm run dev
```

---

## Common Scripts

```bash
npm run dev                  # Start frontend + backend in dev mode
npm run build                # Build both apps for production
npm run lint                 # Lint both apps
npm run verify:integration   # Ephemeral PostgreSQL integration & quality gates

# Workspace-specific
npm --workspace apps/web run dev      # Frontend only
npm --workspace apps/api run dev      # Backend only
npm --workspace apps/api run db:init  # Initialize database
npm --workspace apps/web run test     # Frontend tests
npm --workspace apps/api run test     # Backend tests
```

---

## Key Features & Workflows

- **Mock Interview Modes:** Supports **Interview Simulation** (default: submit each reviewed answer to advance; full rubric feedback after the 5th confirmed answer) and **Coached Practice** (per-turn feedback).
- **Text & Voice Support:** Text mode works with zero device permissions; Voice mode uses browser speech recognition with an editable answer draft, explicit mic opt-in, and 15-second authenticated progress sync.
- **Reports & Transcripts:** Copy confirmed interview transcripts or download a self-contained HTML report (printable to PDF via browser Print).

<details>
<summary>Docker Backup, Data Import & Verification Details</summary>

- **Import local DB into an empty Docker DB:** `node scripts/start-docker.mjs --import-local-data`
- **Backup Docker DB with SHA-256 verification:** `node scripts/backup-docker-data.mjs --verify`
- **Restore verified backup into an empty Docker DB:** `node scripts/start-docker.mjs --restore-docker-backup`
- **Disposable local verification (Windows bundled PG):** `node scripts/verify-disposable-local.mjs`
- **Port overrides:** `DOCKER_WEB_PORT`, `DOCKER_API_PORT`, `DOCKER_AI_PORT`, `DOCKER_POSTGRES_PORT`, and `DOCKER_CLIENT_ORIGIN`.
- See [docs/final-pending-work-report.md](docs/final-pending-work-report.md) for the latest stabilization and manual acceptance status.

</details>

---

## Deployment

- **Frontend (Netlify):** Configured via `netlify.toml` (build base: `apps/web`).
- **Backend (Render):** Configured via `render.yaml` with managed PostgreSQL. Set environment variables in the Render dashboard.

---

## Contributors & License

Built by [BLK-17](https://github.com/BLK-17) and [JaswanthCodeHub](https://github.com/JaswanthCodeHub).

MIT © [BLK-17](https://github.com/BLK-17) & [JaswanthCodeHub](https://github.com/JaswanthCodeHub)
