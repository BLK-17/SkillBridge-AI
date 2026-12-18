# SkillBridge AI v6.0.0-rc.1 — Release Notes

**Branch:** `swarm/v6-production-completion` (Built atop `main` `1c2f331` after V5 PRs `#5` and `#6`)  
**Date:** 2026-12-18  
**Release Type:** Pre-release Candidate (`--prerelease`) — stable `v6.0.0` awaits Linux/Docker container build execution, full 16-compiler integration, Python wheel build, and cloud deployment checks.

## Highlights
1. **Durable PostgreSQL Judge Queue & Private Suite Boundary (`032_coding_v6_durable_queue_private_eval.sql`):** `coding_judge_jobs` (`FOR UPDATE SKIP LOCKED`, heartbeats, lease recovery, dead-lettering), `Idempotency-Key` replay, `POST /submissions/:id/cancel` & `/retry`, `coding_private_evaluations`, and external `SKILLBRIDGE_PRIVATE_EVAL_DIR` isolation.
2. **100 Original Problems (`40 Easy / 40 Medium / 20 Hard`):** Authored 90 new problems in [`problemBankV6.js`](../apps/api/src/services/coding/problemBankV6.js) combined with 10 canonical core problems (`300` public samples + `1,344` private cases = `1,644` total PG cases; `100/100` verified non-accepting starter stubs).
3. **16 Language Adapters, Honest Memory & Modular Containers:** Complete compilation/execution adapters across all 16 languages, `memoryMeasured` telemetry (`Unavailable` rather than hardcoded estimates), `judgeHttpServer.js` remote dispatch, 15 modular [`apps/judge/Dockerfile*`](../apps/judge) worker images, and hardened `docker-compose.yml` `/var/tmp/sb:exec` profiles.
4. **Coding Arena V6 Workspace, Admin Inbox, OpenAPI V6 & `@skillbridge/*@6.0.0-rc.1`:** Live Cancel, Retry, Compare Attempts modal, `10/20/50` hub paging, Copilot FAB spacing clearance, Admin Feedback Inbox, [`docs/openapi.v6.yaml`](./openapi.v6.yaml), and verified npm `.tgz` packages + strict TypeScript declarations.

## Post-Edit Verification Summary (`v6.0.0-rc.1`)
- **Automated Tests:** **`393 / 393`** passing (`222/222` API, `164/164` Web, `5/5` npm packages, `2/2` Python SDK pytest), ESLint `0` warnings, API syntax `138/138`, contract typecheck Exit `0`, Vite build Exit `0`, clean tarball install + `tsc --noEmit` Exit `0`, `fixture-migrations` Exit `0` (`schema` + `002`–`032`), `npm audit` `0` vulnerabilities.
- **Live Verification:** `4/4` AI providers HTTP `200` (`openrouter`, `gemini`, `groq`, `nvidia`); live PG 18 durable judge queue execution (`30/30 Accepted`, `memoryMeasured: true`, `p50 <= 29.3 ms`); browser QA at `http://localhost:5173` across `360x800`, `768x1024`, `1366x768`, `1440x900`, and `1920x1080` (`0` console/HTTP `>=400` errors).
- **Remaining Local Blockers (`v6.0.0` Gates):** Docker daemon stopped on low-RAM Windows host (`apps/judge/Dockerfile*` unbuilt locally; `12/16` native/extended compilers report `infrastructure_unavailable`), PEP-517 Python wheel build missing `build`/`setuptools`, remote npm/PyPI/GHCR creds, live Render/Netlify/SMTP & `services/ai` deps. Preserved `EXCLUDED_DIFF_COUNT=0` & `SECRET_LEAKS=0`.
