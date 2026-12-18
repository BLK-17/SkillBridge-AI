# Section 36 — Release, Reusable Packages & Container Ecosystem Report

## 1. GitHub Release & CI Status
- **Existing Releases / Tags on `BLK-17/SkillBridge-AI`:** None previously existed (`0` tags, `0` GitHub releases).
- **Merged Releases & PRs:**
  - PR `#1` (`swarm/integration` → `main`): Merged (`e51d34d`), CI passed (`50275374248`).
  - PR `#2` (`swarm/v3-integration` → `main`): Merged by `JaswanthCodeHub`, PR CI passed (`50283749631`, `1m59s`).
- **Semantic Version Prepared:** `3.0.0-rc.1` (release candidate; held from stable tag `v3.0.0` until blocked container/registry & production gates are cleared).

## 2. Reusable npm Packages (`packages/*`, Zero External Deps)
All 4 packages returned `404` on public `npmjs.org` (`@skillbridge` scope unclaimed globally), include `package.json`, `src/index.js`, strict `.d.ts` declarations verified with `tsc --strict --noEmit`, `README.md`, `LICENSE` (MIT), runnable `examples/`, passing `node --test` suites, verified `npm pack` `.tgz` artifacts, and isolated temp-directory `npm install <tarball>.tgz` ESM import verification (`INSTALLED_IMPORT_OK true closed 7 light`).

| Package | Path | Version | Unit Tests | `.d.ts` Check | Tarball Archive | Remote Publish Status |
|---|---|---|---|---|---|---|
| `@skillbridge/sdk` | `packages/sdk` | `3.0.0-rc.1` | **1/1 pass** | **PASS** | `skillbridge-sdk-3.0.0-rc.1.tgz` (`3.0 kB`) | **BLOCKED** (`npm whoami` `401` / org unverified) |
| `@skillbridge/ai-engine` | `packages/ai-engine` | `3.0.0-rc.1` | **1/1 pass** | **PASS** | `skillbridge-ai-engine-3.0.0-rc.1.tgz` (`2.7 kB`) | **BLOCKED** (`npm whoami` `401` / org unverified) |
| `@skillbridge/judge-client` | `packages/judge-client` | `3.0.0-rc.1` | **1/1 pass** | **PASS** | `skillbridge-judge-client-3.0.0-rc.1.tgz` (`2.9 kB`) | **BLOCKED** (`npm whoami` `401` / org unverified) |
| `@skillbridge/ui` | `packages/ui` | `3.0.0-rc.1` | **1/1 pass** | **PASS** | `skillbridge-ui-3.0.0-rc.1.tgz` (`2.2 kB`) | **BLOCKED** (`npm whoami` `401` / org unverified) |

*(Note: Root `package.json` & `package-lock.json` were strictly untouched per Section 3 owner exclusions.)*

## 3. Python Package (`packages/python-sdk` → `skillbridge-ai-client`)
- **Structure:** PEP 621 `pyproject.toml`, zero-dependency stdlib client + `redact_hidden_tests()`, `README.md`, `LICENSE`, `examples/quickstart.py`, `tests/test_client.py`.
- **Tests (`py -3 -m pytest -q tests`):** **2 / 2 passed** (`0.08s`).
- **Artifacts:** Source archive `skillbridge-ai-client-3.0.0rc1.tar.gz` generated & hashed; `.whl` build failed locally (`PY_WHEEL_EXIT=1`, `ModuleNotFoundError: No module named 'setuptools'`) — **BLOCKED locally** until `setuptools` + `build` + `wheel` are installed. PyPI publishing skipped without PyPI auth.

## 4. Docker & GHCR Container Readiness
- **Dockerfiles & Compose:** Added [`apps/judge/Dockerfile`](../../apps/judge/Dockerfile) (`node:22-bookworm-slim` + `python3`, `gcc`, `g++`, `openjdk-17-jdk-headless`, non-root `sandboxuser`) alongside existing `apps/api/Dockerfile`, `apps/web/Dockerfile`, and `services/ai/Dockerfile`.
- **Hardened `docker-compose.yml`:** Versioned GHCR image refs (`ghcr.io/blk-17/skillbridge-ai-{api,ai,web,judge}:3.0.0-rc.1`) and hardened `judge` worker profile (`read_only: true`, `network_mode: none`, `pids_limit: 64`, `mem_limit: 256m`, `no-new-privileges:true`).
- **Live Docker Image Build / GHCR Push:** **BLOCKED on host** (`com.docker.service` `Stopped`; ~938 MB free RAM) — build & runtime container verification remain **UNVERIFIED**.
