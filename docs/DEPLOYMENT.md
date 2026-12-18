# SkillBridge AI — Deployment Guide

## 1. Deployment Architecture
- **Frontend SPA (Netlify):** Configured in `netlify.toml` (build base `apps/web`, command `npm run build`, publish `dist`). Set `VITE_API_URL` to your deployed backend `/api` URL.
- **Backend API & PostgreSQL (Render / Docker):** Configured in `render.yaml` and `docker-compose.yml`.

## 2. Production Environment Checklist
Set these environment variables securely in your hosting provider (never commit secrets):
- `NODE_ENV=production`
- `JWT_SECRET` — minimum 32 random characters (startup fails fast in production if missing or placeholder)
- `DATABASE_URL` (or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=true`)
- `CLIENT_ORIGIN` — exact deployed frontend origin for CORS
- `AUTO_INIT_DB=false` — run migrations explicitly via release/init command (`npm --workspace apps/api run db:init`)
- AI Provider Keys: `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, and `AI_PROVIDER_ROTATION`
- Optional SMTP config (`SMTP_HOST`) for outbound email notification jobs

## 3. Running Migrations Safely
```bash
NODE_ENV=production npm --workspace apps/api run db:init
```
- Runs `schema.sql` through `028_admin_notifications_support.sql` under advisory lock `834725109`.
- Automatically skips demo/sample seed files (`004_lmi_demand_data.sql`, `006_demo_users.sql`) in `production`.

## 4. Docker Deployment
```bash
node scripts/start-docker.mjs
```
Starts PostgreSQL 18, runs pending migrations (`001`–`028`), starts API (`/api/ready`), AI service (`/health`), and frontend (`http://localhost:8080`).

## 5. Pre-Release Gate
Wait for repository owner CI/dependency remediation integration on `main`, then verify:
1. `npm run verify:integration` (clean disposable PostgreSQL regression, lint, typecheck, build, audits)
2. Live provider readiness check (`node apps/api/src/scripts/provider-health.js`)
3. Health probe check (`GET /api/ready` -> HTTP 200)
