# SkillBridge AI V4.0 — Blockers, Excluded Scope & Known Limitations

## 1. Host & Infrastructure Blockers (Reported Honestly)
- **Native Compilers (`gcc`, `g++`, `javac`/`java`) & Extended Toolchains (`dotnet`, `go`, `rustc`, `kotlinc`, `ruby`, `php`, `swiftc`, `Rscript`, `bash`):** Not installed / uncontainerized on this Windows host. `languageRegistry.js` dynamically probes runtimes and returns explicit `Unavailable` / `infrastructure_unavailable` status; never simulated.
- **Docker Desktop & GHCR Builds:** `com.docker.service` is `Stopped` on a host with `~1,016 MB` free physical RAM (`11,955 MB` total); modular worker images (`apps/judge/Dockerfile.{python,cpp,java}`) could not be built or pushed locally.
- **Local Python `services/ai` & Wheel Builds:** `fastapi` and `setuptools` are not installed in the global Windows Python 3.12 runtime (`services/ai` unit tests pass inside GitHub Actions CI `requirements-test.txt`).
- **Cloud Production, SMTP & Lighthouse:** Live Render/Netlify deployment verification, live SMTP email dispatch, npm/PyPI remote publish credentials, and numeric Lighthouse `LCP`/`INP`/`CLS` scores remain **UNVERIFIED / BLOCKED** locally.

## 2. Owner-Managed Strict Exclusions (`0` Diff Verified Against `main`)
- `.github/workflows/ci.yml`
- `package.json`, `package-lock.json`, `apps/api/package.json`, `apps/api/package-lock.json`, `apps/web/package.json`, `apps/web/package-lock.json`
- `apps/api/src/middleware/rateLimiter.js`, `apps/api/src/services/sessionSecurity.js`, `apps/api/src/services/sharedSecurityStore.js`
