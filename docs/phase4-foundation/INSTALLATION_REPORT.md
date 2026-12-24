# SkillBridge AI — Phase 4 Installation Report

> **Date:** 2026-12-24  
> **Scope:** Exact npm packages, Docker images, versions, workspace lockfile updates, and import/runtime verification completed in Phase 4.  
> **Safety:** Zero secrets exposed; zero Git commits/pushes; zero Render deployments.

---

## 1. Installed npm Packages (`apps/api` Workspace)

Command executed:
```powershell
npm install --workspace apps/api bullmq ioredis --no-audit --no-fund
```

| Package | Workspace | Declared Range (`apps/api/package.json`) | Exact Installed Version | Verification |
|---|---|---|---|---|
| `bullmq` | `apps/api` | `^6.9.1` | **`6.9.1`** (`node_modules/bullmq/package.json`) | `import { Queue, Worker } from 'bullmq'` → `function function`; live Redis 7.4 enqueue/worker/retry/DLQ verified |
| `ioredis` | `apps/api` | `^6.2.0` | **`6.2.0`** (`node_modules/ioredis/package.json`) | `import Redis from 'ioredis'` → `function`; authenticated `PING`/`PONG` verified |

- **Packages added/changed:** `added 14 packages, and changed 1 package in 17s` (`NPM_INSTALL_EXIT=0`).
- **Workspace lockfile:** Root `package-lock.json` updated via npm workspaces (`npm` `12.0.2`, `node` `v22.23.2`).
- **Install script warning (non-blocking npm allowlist notice):** `@google/genai@2.23.0` (no-op preinstall), `protobufjs@7.6.6`, `msgpackr-extract@3.0.7`.
- **Note:** `bullmq` / `ioredis` were **not** previously present in either root `package.json` or `apps/api/package.json` (zero duplicate installs).

---

## 2. Docker Images Pulled & Verified

| Service | Image Tag / Digest | Runtime Version Verified | Extensions / Features Verified | Status |
|---|---|---|---|---|
| `postgres` | `pgvector/pgvector:pg18@sha256:63e9cea029fb69c2afb405eadc3e39e40d0619028d7745d203c04fd3352d3f2d` | **PostgreSQL 18.7** (`Debian 18.7-1.pgdg13+5`, Debian 13 trixie, glibc) | **`pgcrypto 1.4`**, **`vector 1.0.0`** (`cosine_distance = 0.00853986601633272`) | **Healthy** (`127.0.0.1:15432->5432/tcp`) |
| `redis` | `redis:7.4-alpine` | **Redis `7.4.12`** | **`appendonly: yes`** (`aof_enabled:1`), `requirepass` (`NOAUTH` when unauthenticated) | **Healthy** (`127.0.0.1:16379->6379/tcp`) |

- Previous image retained safely without volume deletion: `postgres:18.6-alpine` (original `skillbridge-ai_postgres18_data` volume untouched for instant rollback).

---

## 3. New npm Script Added
- `apps/api/package.json`: `"worker": "node src/worker.js"` (dedicated standalone BullMQ worker entrypoint; preserves `start`, `dev`, `db:init`, and Coding Arena dispatcher).

---

## 4. Verification Status Summary
- `npm --workspace apps/api run check`: **`148/148` files passed** (see `MIGRATION_EXECUTION_REPORT.md` for final rerun).
- `npm run typecheck:contracts`: **exit `0`**.
- `npm --workspace apps/web run lint`: **exit `0`** (`--max-warnings 0`).
- `npm --workspace apps/web run build`: **`1694` modules built in `8.14s`** (includes lazy `Faculty-DdmNXKbl.js` chunk).
- `npm --workspace apps/web test`: **`164/164` passed, `0` failed**.
- `docker compose config --quiet`: **exit `0`**.
