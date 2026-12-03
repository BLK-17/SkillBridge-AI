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
flowchart LR
    subgraph Portals ["Three User Portals (React 19 — apps/web)"]
        S["Student Side<br/>Roadmaps · Mock Interviews · Projects · Skill Passport"]
        C["College Side<br/>Enrollments · Verifications · District Heatmap"]
        I["Industry Side<br/>Talent Pipeline · LMI · Readiness Analytics"]
    end

    S & C & I -->|REST API + JWT| API["Express 5 Backend (apps/api)<br/>Auth · Role Guard · Business Logic"]
    API -->|Save & Query| DB[("PostgreSQL 18<br/>Users · Roadmaps · Interviews · Skills")]
    API -->|AI Requests| AI["FastAPI AI Service (services/ai)<br/>Gemini → Groq → NVIDIA → OpenRouter"]
```

### How Each Side Works

- **1. Student Side**
  - Logs into the Student Portal (`apps/web`) and receives a JWT session from `apps/api`.
  - Requests an AI-generated **Learning Roadmap**, builds projects in **Project Lab**, and practices **Mock Interviews** (text or voice mode with live draft & 15-second progress sync).
  - `services/ai` generates roadmaps and evaluates interview answers using the LLM fallback chain (**Gemini → Groq → NVIDIA → OpenRouter**).
  - Completed milestones and interviews update the student's **Skill Evidence** and **Digital Skill Passport** in PostgreSQL 18.

- **2. College Side**
  - Logs into the College Portal to manage **Student Enrollments** and trigger **Verification Events** for student skills.
  - Queries aggregated skill data from PostgreSQL 18 to view **Curriculum–Industry Alignment**, early-warning indicators, and the **Maharashtra District Skill Heatmap**.

- **3. Industry Side**
  - Logs into the Industry Portal to access **Labor Market Intelligence (LMI)** and workforce demand trends.
  - Searches the **Talent Pipeline** backed by verified student skill evidence and readiness scores stored in PostgreSQL 18.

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
