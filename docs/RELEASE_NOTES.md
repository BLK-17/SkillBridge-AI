# SkillBridge AI v3.0.0-rc.1 — Release Notes

**Branch:** `swarm/v3-integration` (Branched cleanly off `main` `e51d34d` / PR #1)  
**Date:** 2026-12-18

## Highlights
1. **4 / 4 Live AI Provider Reliability:** Upgraded Gemini & OpenRouter defaults (`gemini-3.5-flash-lite`, `openrouter/free`), added `closed -> open -> half_open` circuit breaker recovery and jittered backoff, added `POST /api/ai/engine/coding-explain`, and verified Groq (`867ms`), NVIDIA (`2503ms`), OpenRouter (`3140ms`), and Gemini (`1367ms`) all returning live `HTTP 200`.
2. **Process-Isolated 7-Language Coding Judge & Hidden Tests:** Replaced in-process JS evaluation with spawned worker subprocesses, added isolated `:memory:` SQLite SQL assessment execution, added 8 canonical problems x 15 oracle-verified test cases (`120` total: `3` public + `12` hidden), enforced strict hidden test confidentiality (`aggregateOnlyResults` option included), and added `AdminCodingManager` with pre-publish reference checks and AI oracle-verified test synthesis.
3. **Coding Arena UX & Mobile Responsiveness:** Added synchronized line numbers, Find & Replace, theme/font controls, autosave, fullscreen mode, Custom Input console, AI Code Walkthrough, fixed direct self-contained student routing (`Student.jsx`), and resolved `360px` mobile header overflow (`workspace-shell.css`).

## Verification Summary & Known Limitations
- **Automated Tests (`7f3d240`):** `383 / 383` passed (`219/219` API across 42 files + `164/164` Web across 38 files), ESLint `0` warnings, API syntax `135/135`, contract typecheck exit `0`, Vite build exit `0`, `npm audit` exit `0`.
- **Browser QA:** Verified at `360x800`, `768x1024`, and `1440x900` with `0` console errors and `0px` horizontal overflow.
- **Explicit Host Limitations:** `C`, `C++`, and `Java` compilation return `infrastructure_unavailable` on hosts without `gcc`/`g++`/`javac`; live Render/Netlify URLs, SMTP delivery, and numeric Lighthouse `LCP`/`INP`/`CLS` scores remain `UNVERIFIED` locally.
- **Owner-Managed Exclusions:** `.github/workflows/ci.yml`, `package*.json`, `rateLimiter.js`, `sessionSecurity.js`, and `sharedSecurityStore.js` remain strictly untouched.
