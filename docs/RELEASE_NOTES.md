# SkillBridge AI v4.0.0-rc.1 — Release Notes

**Branch:** `swarm/v4-integration` (Branched cleanly off `main` `a1cf092`)  
**Date:** 2026-12-18

## Highlights
1. **Reference-Inspired 3-Pane Coding Arena & Dark Editor:** Resizable split layout (`Description` | locked `Editorial` | auto-opening `Submissions` on Submit + dark editor inside the light SaaS shell + `Testcase`/`Test Result` console, `Next Problem`, `Reset Code`, Find/Replace, Font/Tab settings).
2. **Stub-Only Starter Templates & Invisible Private Evaluation (`294` PG Cases):** Starter templates contain only clean function/class signatures and comments (`// Write your code here`), expanded the problem library to **10 problems** (including `114` cases on `sliding-window-rate-limiter` and `30` cases on core suites), and eliminated all student-facing `"Hidden Test Cases"` labels and lock icons.
3. **Real-Time Async Submission Progress & 16-Language Probes:** Added `030_coding_v4_async_suites.sql`, `POST /api/coding/submit` (`async: true` HTTP `202`), `/submissions/:id/status` + SSE `/stream`, serialized DB progress updates (`ff1f6fc`), `@skillbridge/judge-client` async/worker-health SDK methods, modular `apps/judge/Dockerfile.{python,cpp,java}`, and `AdminCodingManager` worker health monitoring.

## Verification & Honest Host Limitations
- **Automated Tests (`ff1f6fc`):** **`391 / 391`** passed (`220/220` API across 42 files, `164/164` Web across 38 files, `5/5` npm package tests, `2/2` Python SDK pytest), ESLint `0` warnings, API syntax `135/135`, contract typecheck Exit `0`, Vite build Exit `0`, `npm audit` `0` vulnerabilities.
- **Live AI Providers:** `4/4 HTTP 200` (`Groq`, `Gemini`, `NVIDIA`, `OpenRouter`).
- **Live Browser QA:** Verified at `360x800`, `768x1024`, and `1440x900` (`0` console/network errors, `0px` horizontal overflow, reload verdict persistence verified).
- **Blockers / Unverified:** `C`, `C++`, `Java`, and 9 extended compilers report `infrastructure_unavailable` on this Windows host; Docker builds/GHCR push (`com.docker.service` stopped / `~1 GB` free RAM), remote npm/PyPI publish, live Render/Netlify URLs, SMTP delivery, and Lighthouse numeric scores remain `BLOCKED`/`UNVERIFIED` locally. Owner-managed `.github/workflows/ci.yml`, `package*.json`, and security middleware retain `EXCLUDED_DIFF_COUNT=0`.
