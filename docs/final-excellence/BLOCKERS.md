# SkillBridge AI V3.0 — Blockers, Excluded Scope & Known Limitations

## 1. Environment & Compiler Blockers (Marked Honestly)
- **C (`gcc`), C++ (`g++`), Java (`javac`/`java`) Compilers:** Missing on this Windows host. `languageRegistry.js` dynamically probes PATH and marks `c`, `cpp`, and `java` as `runtimeAvailable: false`; execution returns explicit verdict `infrastructure_unavailable` and the Coding Arena UI displays an explicit compiler warning rather than simulating execution.
- **Local System Memory & Quotas:** Windows host had ~938 MB free physical RAM (`Total 11,955 MB`); Docker Desktop VM was not started, and only 1 lightweight browser subagent (`flash`) was launched concurrently after earlier Wave 1 `invoke_subagent` calls hit `429 RESOURCE_EXHAUSTED`.
- **Python `services/ai` Local Deps:** `fastapi` is not installed in the global Windows Python environment (`test_main.py` passes in GitHub Actions CI where `requirements-test.txt` is installed).
- **Production Cloud & Email & Lighthouse:** Live Render backend, live Netlify frontend, live SMTP email delivery, and numeric Lighthouse/LCP/INP/CLS measurements remain **UNVERIFIED** locally.

## 2. Owner-Managed Strict Exclusions (Preserved `0` Diff Against `main`)
- `.github/workflows/ci.yml`
- `package.json`, `package-lock.json`, `apps/api/package.json`, `apps/api/package-lock.json`, `apps/web/package.json`, `apps/web/package-lock.json`
- `apps/api/src/middleware/rateLimiter.js`, `apps/api/src/services/sessionSecurity.js`, `apps/api/src/services/sharedSecurityStore.js`
