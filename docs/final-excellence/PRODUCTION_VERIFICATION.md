# Production Deployment & Infrastructure Verification (`AGENT-17`)

## 1. Repository Deployment Configuration Status
- **`render.yaml` (Updated in `swarm/v3-ai` `ce1629f`):** Fixed deprecated `GEMINI_MODEL` (`gemini-2.5-flash` -> `gemini-3.5-flash-lite`) and `GROQ_MODEL` (`openai/gpt-oss-20b`), added `NVIDIA_API_KEY` / `NVIDIA_MODEL`, and aligned `AI_PROVIDER_ROTATION=groq,nvidia,openrouter,gemini`.
- **`docker-compose.yml`:** Aligned `OPENROUTER_MODEL` default to `openrouter/free` and `GEMINI_MODEL` default to `gemini-3.5-flash-lite`.
- **`netlify.toml`:** Verified SPA redirect (`/* -> /index.html`, status `200`) and build root (`apps/web`, publish `dist`).
- **`apps/api/Dockerfile`:** Runs `node:22-alpine`. Note: `c`, `cpp`, and `java` sandbox compilers are not installed inside the minimal Alpine image unless `gcc`, `g++`, and `openjdk17` are added cleanly to the dedicated worker image.

## 2. Live Cloud & Email Verification Status (`UNVERIFIED / BLOCKED`)
- **Live Render / Netlify URLs:** **UNVERIFIED** — no external deployment credentials or production host URLs were authorized/configured in this local environment.
- **SMTP / Live Email Dispatch:** **BLOCKED locally** — SMTP credentials are not configured in local `.env` (in-app notifications and retry records operate locally; live SMTP email remains unverified).
- **Python AI Microservice (`services/ai`):** Local `py -3 -m compileall services/ai/app` succeeded, while `unittest discover` failed locally with `ModuleNotFoundError: No module named 'fastapi'` (verified passing cleanly inside GitHub Actions CI `50275374248` where `requirements-test.txt` is installed).
