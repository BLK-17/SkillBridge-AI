# SkillBridge AI — Installation & Local Development Guide

## Prerequisites
- **Node.js** `>= 22.0.0` and **npm** `>= 10`
- **PostgreSQL** `18` (local service, Docker Compose `postgres:18-alpine`, or Windows `@embedded-postgres/windows-x64` via `scripts/local-postgres.mjs`)
- **Python** `>= 3.10` (`py` on Windows or `python3` on Linux/macOS) for isolated Python coding execution and optional Python AI microservices

## 1. Clone & Install Dependencies
```bash
git clone https://github.com/BLK-17/SkillBridge-AI.git
cd SkillBridge-AI
npm ci
```

## 2. Configure Environment
Copy `.env.example` to `.env` and set your database credentials, `JWT_SECRET` (at least 32 characters), and AI provider keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`).

> Never commit `.env` or `.env.docker`.

## 3. Initialize PostgreSQL Schema & Migrations
If using Docker PostgreSQL:
```bash
docker compose up postgres -d
```
Or on Windows with local embedded PostgreSQL (`npm install --prefix .local-runtime @embedded-postgres/windows-x64@18.4.0-beta.17`):
```bash
node scripts/local-postgres.mjs start
```
Then initialize all tables and migrations (`schema.sql` and `002`–`028`):
```bash
npm --workspace apps/api run db:init
```

## 4. Run Development Servers
```bash
npm run dev
```
- Frontend Vite SPA: `http://localhost:5173`
- Backend Express API: `http://localhost:4000` (health check: `http://localhost:4000/api/ready`)

## 5. Run Verification Suites
```bash
npm run lint                  # ESLint (--max-warnings 0) + API syntax check
npm run typecheck:contracts   # Shared TypeScript contract check
npm run build                 # Production frontend + API check
npm --workspace apps/web test # All frontend unit & UI tests
npm run verify:integration    # Ephemeral PostgreSQL regression + quality suite
```
