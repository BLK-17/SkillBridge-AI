# SkillBridge AI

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
docker compose up --build
```

This starts:
| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| API | http://localhost:4000 |
| AI Service | http://localhost:8000 |
| PostgreSQL | localhost:5432 |
| MongoDB | localhost:27017 |
| Qdrant | localhost:6333 |

### 3. Start Locally (Without Docker)

```bash
# Install dependencies
npm install

# Start databases (still needs Docker for databases)
docker compose up postgres mongo qdrant -d

# Initialize the database schema
npm --workspace apps/api run db:init

# Start frontend + backend concurrently
npm run dev
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `JWT_SECRET` | Secret key for JWT token signing | ✅ |
| `GEMINI_API_KEY` | Google Gemini API key for AI features | ✅ |
| `GROQ_API_KEY` | Groq API key for fast LLM inference | ✅ |
| `GROQ_MODEL` | Groq model name (default: `qwen/qwen3.8-27b`) | ❌ |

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

## License

MIT © [JaswanthCodeHub](https://github.com/JaswanthCodeHub)
