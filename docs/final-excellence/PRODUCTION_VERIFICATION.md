# Production Deployment & Infrastructure Verification (V4.0)

## 1. Deployment & Container Configuration
- **`render.yaml`:** Configured for Node.js API + PostgreSQL with live AI defaults (`groq`, `nvidia`, `openrouter/free`, `gemini-3.5-flash-lite`).
- **`netlify.toml`:** SPA routing (`/* -> /index.html`), Vite build root `apps/web`, publish `dist`.
- **`docker-compose.yml` & `apps/judge/`:** Added modular language worker Dockerfiles ([`Dockerfile.python`](../../apps/judge/Dockerfile.python), [`Dockerfile.cpp`](../../apps/judge/Dockerfile.cpp), [`Dockerfile.java`](../../apps/judge/Dockerfile.java)) alongside the unified [`Dockerfile`](../../apps/judge/Dockerfile), with hardened worker profiles (`judge-python`, `judge-cpp`, `judge-java`, `judge-workers-modular`: `read_only: true`, `network_mode: none`, `pids_limit: 64`, `mem_limit: 256m`, `no-new-privileges:true`).

## 2. Live Infrastructure Limitations & Unverified Cloud Targets
- **Docker Builds & GHCR Push (`BLOCKED locally`):** `com.docker.service` is `Stopped` on a `1,016 MB` free RAM Windows host; live Docker image builds (`apps/judge/Dockerfile*`) and GHCR image pushes remain **UNVERIFIED** locally.
- **Render / Netlify Production URLs (`UNVERIFIED`):** No production cloud credentials or deployment hooks were invoked in this session.
- **Live SMTP Delivery (`BLOCKED locally`):** SMTP credentials are absent from `.env`.
- **Python `services/ai` Tests (`BLOCKED locally`):** `fastapi` is not installed globally on Windows Python (`services/ai` unit tests pass inside GitHub Actions CI `requirements-test.txt`).
