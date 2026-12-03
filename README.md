# SkillBridge AI

Latest stabilization status: [final pending-work report](docs/final-pending-work-report.md). The canonical delivery ZIP is credential-free; the original checkout retains private local configuration and data.

> **AI-powered platform bridging the gap between academic skills and industry demands** — connecting students, colleges, and industry partners across Maharashtra, India.

[![CI](https://github.com/JaswanthCodeHub/SkillBridge/actions/workflows/ci.yml/badge.svg)](https://github.com/JaswanthCodeHub/SkillBridge/actions)

## Overview

SkillBridge AI is a full-stack platform that uses artificial intelligence to:
- **Students** — Generate personalized learning roadmaps, track skill progress with a Digital Skill Passport, simulate career paths, and get AI-powered project recommendations.
- **Colleges** — Analyze curriculum–industry alignment, monitor student performance with early warning systems, and explore Maharashtra's district-level skill heatmaps.
- **Industry** — Access labor market intelligence (LMI), talent pipeline analytics, and workforce demand forecasting.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite, Tailwind CSS, React Router, Chart.js, XY Flow |
| **Backend API** | Node.js, Express 5, PostgreSQL, MongoDB |
| **AI Service** | Python, FastAPI, Google Gemini, Groq |
| **Microservices** | Streamlit, Scikit-learn, FAISS, LangChain |
| **Infrastructure** | Docker Compose, Qdrant, Nginx |
| **Deployment** | Netlify (frontend), Render (backend) |

## Project Structure

```
skillbridge-ai/
├── apps/
│   ├── api/                  # Express.js REST API (Node.js)
│   │   └── src/
│   │       ├── server.js     # Main server entry
│   │       ├── routes/       # API route handlers
│   │       ├── services/     # Business logic & AI integration
│   │       ├── middleware/    # Auth & role middleware
│   │       ├── migrations/   # SQL migration scripts
│   │       └── tests/        # API tests
│   │
│   └── web/                  # React + Vite SPA
│       └── src/
│           ├── App.jsx       # Root component & routing
│           ├── pages/        # Page-level components
│           ├── components/   # Reusable UI components
│           ├── lib/          # API client & utilities
│           └── data/         # Static data & configs
│
├── services/                 # Python/Node.js microservices
│   ├── ai/                   # FastAPI AI service (Gemini/Groq)
│   ├── ack_api/              # Achievement Explorer API
│   ├── genai_studio/         # GenAI Apps Studio
│   ├── ml_microservice/      # ML Prediction Microservice
│   ├── rag_chatbot/          # RAG Chatbot with FAISS
│   ├── streamlit_hub/        # Data Science & CV Hub
│   └── truthy_api/           # Enterprise Auth API
│
├── infra/                    # Infrastructure configs
│   ├── postgres/             # Schema & seed data
│   ├── mongodb/              # MongoDB configs
│   └── qdrant/               # Vector DB configs
│
├── scripts/                  # Build & utility scripts
├── docker-compose.yml        # Local dev orchestration
├── netlify.toml              # Frontend deploy config
└── render.yaml               # Backend deploy config
```

## Quick Start

### Prerequisites
- **Node.js** ≥ 18
- **Docker** & **Docker Compose** (recommended)
- **Python** ≥ 3.10 (for microservices)

### 1. Clone & Setup Environment

```bash
git clone https://github.com/JaswanthCodeHub/SkillBridge.git
cd SkillBridge

# Copy environment template and fill in your API keys
cp .env.example .env
```

### 2. Start with Docker (Recommended)

```bash
node scripts/start-docker.mjs
```

On Windows, `Start-Docker.cmd` performs the same startup. Docker Desktop and Node.js 22+ must be available. Fill `.env` with your PostgreSQL password and the AI keys you use. The helper creates a separate random authentication secret in private `.env.docker` once and reuses it on later runs, preserving the original local `.env`. Credentials stay outside the images.

For direct Compose commands after initial setup, use `docker compose --env-file .env --env-file .env.docker up -d --build --wait` so the same Docker authentication secret is loaded.

The database starts first, then a one-off migration container applies pending schema changes, then the API and frontend become ready. A fresh Docker database starts without demo accounts; register an account or explicitly import your existing local data. Normal restarts preserve the Docker volume.

This runs beside the existing local app:
| Service | URL |
|---------|-----|
| Frontend | http://localhost:8080 |
| API | http://localhost:4080/api/ready |
| AI Service | http://localhost:18000/health |
| PostgreSQL 18 | localhost:15432 |

Ports bind to loopback and can be changed with `DOCKER_WEB_PORT`, `DOCKER_API_PORT`, `DOCKER_AI_PORT` and `DOCKER_POSTGRES_PORT`. Set `DOCKER_CLIENT_ORIGIN` to the frontend origin if changing its port. Optional MongoDB/Qdrant are enabled only with `docker compose --profile optional-tools up -d`.

For a **new, empty Docker database only**, `node scripts/start-docker.mjs --import-local-data` takes a consistent read-only logical dump from the configured localhost PostgreSQL and restores it transactionally into Docker. It refuses an existing populated Docker database, preserves the original local database and never mounts Windows PostgreSQL files into Linux. The private dump is kept in `.local-runtime/docker/`, excluded from image build contexts and included in the private complete ZIP. Use normal startup without the import flag for subsequent runs.

PostgreSQL 18 stores data in a separate `postgres18_data` volume mounted at `/var/lib/postgresql`. Any older PostgreSQL 17 volume is retained. Stop with `docker compose stop`; `docker compose down` removes this project's containers/network while keeping data. Do not add `--volumes` unless you intend to erase Docker data. Built images remain local unless explicitly published.

Back up current Docker data with `node scripts/backup-docker-data.mjs --verify`. This makes a portable dump and verifies a transactional restore in a disposable database. On a new empty Docker database, `node scripts/start-docker.mjs --restore-docker-backup` restores the included dump after checking its SHA-256 receipt. Both import modes refuse a populated destination. Read `docs/docker-release-report.md` for the actual delivery state and any data-import limitation.

### 3. Start Locally (Without Docker)

```bash
# Install dependencies
npm install

# If using the Docker database for native Node development, set DB_PORT=15432
# in .env. Keep your existing DB_PORT when using the native PostgreSQL runtime.
docker compose up postgres -d

# Initialize the database schema
npm --workspace apps/api run db:init

# Start frontend + backend concurrently
npm run dev
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `JWT_SECRET` | Secret key for JWT token signing | ✅ |
| `GEMINI_API_KEY` | Gemini provider key; omitted keys are skipped by provider fallback | ❌ |
| `GROQ_API_KEY` | Groq provider key; omitted keys are skipped by provider fallback | ❌ |
| `NVIDIA_API_KEY` | NVIDIA NIM provider key; omitted keys are skipped by provider fallback | ❌ |
| `OPENROUTER_API_KEY` | OpenRouter provider key; omitted keys are skipped by provider fallback | ❌ |
| `GROQ_MODEL` | Groq model default: `openai/gpt-oss-20b` | ❌ |
| `NVIDIA_MODEL` | NVIDIA model default: `nvidia/nemotron-3.5-lightning-30b-a3b` | ❌ |
| `OPENROUTER_MODEL` | OpenRouter model default: `nvidia/nemotron-3.5-super-vl:free` | ❌ |
| `GEMINI_MODEL` | Gemini model default: `gemini-2.5-flash` | ❌ |

## Scripts

```bash
npm run dev          # Start frontend + backend in dev mode
npm run build        # Build both apps for production
npm run lint         # Lint both apps

# Workspace-specific
npm --workspace apps/web run dev     # Frontend only
npm --workspace apps/api run dev     # Backend only
npm --workspace apps/api run db:init # Initialize database
npm --workspace apps/web run test    # Frontend tests
npm --workspace apps/api run test    # Backend tests
```

## Deployment

### Frontend → Netlify
The frontend deploys automatically via `netlify.toml`. Set the build base to `apps/web`.

### Backend → Render
The API deploys via `render.yaml` with a free PostgreSQL database. Configure environment variables in the Render dashboard.

## Architecture

```mermaid
graph TD
    Client[React SPA] -->|REST API| API[Express API]
    API -->|SQL| PG[(PostgreSQL)]
    API -->|Documents| Mongo[(MongoDB)]
    API -->|AI Calls| AI[FastAPI AI Service]
    AI -->|LLM| Gemini[Google Gemini]
    AI -->|Fast LLM| Groq[Groq API]
    API -->|Vectors| Qdrant[(Qdrant)]
    
    subgraph Microservices
        RAG[RAG Chatbot]
        ML[ML Microservice]
        Studio[GenAI Studio]
        Hub[Streamlit Hub]
    end
```

## Credential-free release (24 October 2026)

The canonical `../SkillBridge-AI-Complete.zip` is now a credential-free release,
following the final delivery request. The original checkout keeps its private
`.env`, `.env.docker`, Git history and native Windows database unchanged. These
private files, logs, caches and generated frontend output are excluded from this
release; dependencies and safe hidden configuration are included. Copy
`.env.example` to `.env` and supply your own passwords and provider API keys on a
different machine. `Start-Docker.cmd` generates a separate Docker JWT secret.

The running Docker database is separate from the older native Windows database;
existing native accounts were not imported. Register a new account in Docker at
`http://localhost:8080/login`. A fresh release copy of the Docker database is
logically restored into an isolated cluster without role passwords, compared
against all application tables, cleanly stopped, then copied. This Linux
PostgreSQL 18 physical copy is at `.local-runtime/docker/postgres-data` inside
the ZIP. Never open that data directory with the Windows PostgreSQL binaries.
For a fresh Docker installation, use the documented `--restore-docker-backup`
option with the included verified logical dump; the helper refuses a populated
destination. Supply the destination's own credentials via `.env`.

Release commands (after automated checks and backup validation):

```powershell
node scripts/prepare-docker-release-snapshot.mjs
# Use the exact snapshot path printed in the successful receipt.
python scripts/package-full-project.py --safe-release --database-kind docker --db-snapshot <offline-copy>
python scripts/verify-release-archive.py --snapshot <offline-copy>
```

The snapshot helper refuses credential-free packaging when Docker has real user
accounts. It never deletes those accounts or resets a database. Native account
migration remains a separate pending operation. Manual browser and microphone
acceptance is the user's responsibility; see `docs/final-pending-work-report.md`.

## Interview output and next practice

Interview simulation is the default flow: explicitly submit each reviewed answer
to advance; detailed feedback appears after the fifth confirmed answer. Choose
Coached practice in setup to review feedback after each turn instead. Text mode
works without device permissions. Voice mode speaks questions and shows live
recognition text in an editable answer draft. Optional auto microphone starts
only after the current question genuinely finishes speaking, with fresh opt-in;
it never submits an answer. Pause, manual editing, opt-out and session changes
prevent unwanted microphone restarts.

Saved session facts synchronize every 15 seconds through an authenticated,
owner-only endpoint. This checks server status/count/deadline, not AI-provider
health. Requests time out and retry with backoff; offline status preserves the
draft for later confirmation. The countdown waits for its first server time
sync. A remotely ended/advanced interview stops recording and offers to load the
latest saved progress rather than overwriting local text. Existing browser
speech support, network and microphone permissions are still required for voice.

The interview page shows the complete session transcript. Use **Copy full
transcript** to copy confirmed text; drafts and audio/video recordings are not
included. On a completed or ended interview, **Download report** creates a local
HTML file containing confirmed answers, recorded rubric feedback, settings and
AI/guided/source-not-recorded labels. Open that file and use the browser Print
option to save it as PDF. Download and clipboard failures are reported without
claiming the action succeeded.

Recommended practice appears as separate activities with curated learning links
and a next-focus cue. Check **I practised this activity** to record activity in
this browser for that interview. These marks do not change skills, evidence,
readiness or server records. Changed advice starts unchecked; unchanged activity
can retain its saved mark. Storage restrictions keep checks available for the
current visit and show an explanation.

Copilot answers show their recorded AI/guided source and the time received in
this browser. That time is not a claim about the freshness of the underlying
data. Interview impact shows confidence percentages and marks unavailable values
explicitly. Browser, real device and actual download/clipboard acceptance remain
manual checks; non-browser rendering and behavior tests cover these components.

## Non-browser verification

Use `npm run verify:integration` against a local PostgreSQL 18 service. The wrapper
creates a uniquely named test database, applies migrations, seeds the regression
fixtures, runs all API/web tests and quality gates, and drops only that database.
It accepts `VERIFY_DB_HOST` (loopback only), `VERIFY_DB_PORT`,
`VERIFY_DB_ADMIN_DATABASE`, `VERIFY_DB_USER`, and `VERIFY_DB_PASSWORD`. The admin
role needs permission to create databases. A local `.env` is optional; explicit
environment values take precedence. Live AI provider calls are disabled in this
supported command. GitHub CI supplies its own PostgreSQL service and test values.

`npm run test:regression` is the lower-level runner: it requires an already
migrated, populated disposable fixture. It does not bootstrap that fixture.
Do not point it at a database containing user data. On Windows with the bundled
PostgreSQL runtime, `node scripts/verify-disposable-local.mjs` creates and stops
an entirely new temporary cluster as well as running the wrapper and offline
interview persistence checks. `node --test scripts/verification-tools.test.mjs`
checks the portable runner and safe database configuration without a database.

This source update reuses the previously verified, stopped October Docker
database baseline. It is not a new export of current accounts or interview
history. Current Docker deployment and a fresh live snapshot are unverified
because Docker is unavailable on this machine. See the dated completion report
for current evidence. Browser, microphone, camera, mobile and accessibility
acceptance remain `Not Run — User Manual Testing Pending`.

## License

MIT © [JaswanthCodeHub](https://github.com/JaswanthCodeHub)
