# SkillBridge AI — Local PostgreSQL Setup Guide (Windows 11)

> **Phase 3 Deliverable · Environment Readiness**  
> Use this guide to provision a **safe, isolated local PostgreSQL 18** development and test instance for SkillBridge AI on Windows 11.  
> **Never** point `initDb.js`, local scripts, or test suites at production (`render.com` / external `DATABASE_URL`). **Never** commit `.env` or `.env.docker`.

---

## 1. Current Machine Status (Verified)

| Check | Verified State |
|---|---|
| OS | Windows 11 Home (`10.0.26300`, 64-bit) |
| Native PostgreSQL | Not installed (no binaries on `PATH`, no Windows services, no standard install directories) |
| Docker Desktop | Installed (`29.10.1`, build `c48360f`), `com.docker.service` is **Stopped** (Manual start) |
| WSL2 | `WSLService` Running; `docker-desktop` distro Stopped |
| Ports `5432`, `5433` | Free (no listeners) |
| `.env` / DB env vars | Only `.env.example` exists; no `.env`, `.env.docker`, or `DB_*`/`DATABASE_URL` env vars set |
| Node / npm / `pg` | `node v22.23.2`, `npm 12.0.2`, `pg 8.23.0` |
| `winget` | Available |

---

## 2. Choose One Local PostgreSQL Option

### Option 1 (Recommended): Use Existing Docker Desktop (`postgres:18.6-alpine`)

Matches the repository's `docker-compose.yml` (`postgres:18.6-alpine`, loopback-only port `127.0.0.1:15432`).

1. **Start Docker Desktop** from the Start menu (wait until the engine reports healthy).
2. **Create a local `.env` from `.env.example`** (PowerShell, repo root):
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Edit `.env` locally** (do not commit or share it) and replace placeholder values with unique local secrets:
   - `POSTGRES_PASSWORD`: strong local password (used by Docker `postgres`).
   - `JWT_SECRET`: unique random string of at least 32 characters (you can generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - Keep `AUTO_INIT_DB=false` and `DB_SSL=false`.
   - For running host-side API/tests against Docker Postgres, set:
     ```ini
     DB_HOST=127.0.0.1
     DB_PORT=15432
     DB_NAME=skillbridge
     DB_USER=skillbridge
     DB_PASSWORD=<same value as POSTGRES_PASSWORD>
     DB_SSL=false
     DB_POOL_MAX=5
     SHARED_COORDINATION_BACKEND=postgres
     ```
4. **Start only PostgreSQL** (fast path for DB migrations & API tests):
   ```powershell
   docker compose up -d postgres
   docker compose exec postgres pg_isready -U skillbridge -d skillbridge
   ```
   *(Alternatively, to launch the full containerized stack, run `node scripts/start-docker.mjs` — note `start-docker.mjs` creates a private `.env.docker` file for Docker's JWT secret.)*
5. **Verify clean idempotent migrations with the repo's disposable DB check:**
   ```powershell
   node scripts/verify-docker-migrations.mjs
   ```
   This script creates a temporary `skillbridge_docker_validation_<hex32>` database, runs `migrate` (`node apps/api/src/initDb.js` with `NODE_ENV=production`) twice to verify idempotency, asserts zero demo accounts were created, drops the temporary database in `finally`, and writes `docs/docker-release-migrations.json`.
6. **Create a separate dedicated test database (`skillbridge_test`):**
   ```powershell
   docker compose exec postgres psql -U skillbridge -d postgres -c "CREATE DATABASE skillbridge_test OWNER skillbridge;"
   ```
7. **Stop safely without losing data:**
   ```powershell
   docker compose stop postgres
   ```
   > **Warning:** **Do not** run `docker compose down --volumes` if you want to keep your `postgres18_data` volume.

---

### Option 2: Install Native Windows PostgreSQL 18

Use this if you prefer running PostgreSQL directly as a Windows service on `127.0.0.1:5432`.

1. **Install PostgreSQL 18** (run in an elevated PowerShell or use the official EDB Windows installer):
   ```powershell
   winget install --id PostgreSQL.PostgreSQL.18 -e
   ```
   During setup, choose a strong password for the `postgres` superuser, keep port `5432`, and leave the service enabled.
2. **Verify service and CLI:**
   ```powershell
   Get-Service postgresql*
   & "C:\Program Files\PostgreSQL\18\bin\pg_isready.exe" -h 127.0.0.1 -p 5432
   ```
   *(Add `C:\Program Files\PostgreSQL\18\bin` to your user `PATH` if `psql` is not found.)*
3. **Create the local `skillbridge` role and two separate databases (`skillbridge` and `skillbridge_test`):**
   ```powershell
   psql -U postgres -h 127.0.0.1 -p 5432
   ```
   Inside `psql`, run (replace `<your_local_password>` with your chosen local password):
   ```sql
   CREATE ROLE skillbridge WITH LOGIN PASSWORD '<your_local_password>';
   CREATE DATABASE skillbridge OWNER skillbridge;
   CREATE DATABASE skillbridge_test OWNER skillbridge;
   \q
   ```
4. **Configure repo-root `.env`** from `.env.example` (`Copy-Item .env.example .env`) with:
   ```ini
   JWT_SECRET=<unique 32+ char random string>
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_NAME=skillbridge
   DB_USER=skillbridge
   DB_PASSWORD=<your_local_password>
   DB_SSL=false
   DB_POOL_MAX=5
   AUTO_INIT_DB=false
   SHARED_COORDINATION_BACKEND=postgres
   ```
5. **Initialize the development schema safely:**
   ```powershell
   npm --workspace apps/api run db:init
   ```
   *(Stop/start service safely later via `Stop-Service postgresql*` / `Start-Service postgresql*` in an elevated shell.)*

---

### Option 3: Repo Embedded Helper (`scripts/local-postgres.mjs`)

The repository includes `scripts/local-postgres.mjs` for Windows developers who want a project-local PostgreSQL instance under `.local-runtime/` without Docker or a global Windows service.

1. Install the optional package (not currently installed in this checkout):
   ```powershell
   npm install --prefix .local-runtime @embedded-postgres/windows-x64@18.4.0-beta.17
   ```
2. Configure `.env` with `DB_HOST=127.0.0.1`, `DB_PORT=5432` (or a free loopback port), `DB_NAME=skillbridge`, `DB_USER=skillbridge`, `DB_PASSWORD=<your_local_password>`, and `DB_SSL=false`. (The helper refuses to run if `DATABASE_URL` is set or `DB_HOST` is non-loopback.)
3. Start / stop:
   ```powershell
   node scripts/local-postgres.mjs start
   node scripts/local-postgres.mjs stop
   ```
4. Create `skillbridge_test` on that instance before running destructive/mutation-heavy integration tests.

---

## 3. Required Environment Variables

`apps/api/src/config/env.js` loads dotenv from `apps/.env`, `apps/api/.env`, and repo-root `.env` (in that order; repo-root `.env` is standard). Never commit real secret values.

| Variable | Purpose | Local Default / Example | Required For |
|---|---|---|---|
| `POSTGRES_PASSWORD` | Password for Docker `postgres:18.6-alpine` container | Unique local value | Option 1 (Docker) |
| `DOCKER_POSTGRES_PORT` | Host loopback port mapped to container `5432` | `15432` | Option 1 (Docker) |
| `DOCKER_API_PORT` | Host loopback port for Docker API | `4080` | Full Docker stack |
| `DOCKER_WEB_PORT` | Host loopback port for Docker web UI | `8080` | Full Docker stack |
| `DOCKER_AI_PORT` | Host loopback port for Docker AI service | `18000` | Full Docker stack |
| `DOCKER_CLIENT_ORIGIN` | Allowed browser origin in Docker stack | `http://localhost:8080` | Full Docker stack |
| `JWT_SECRET` | Token signing secret (`NODE_ENV=production` rejects placeholders or `< 32` chars) | Unique 32+ char hex string | API & Docker |
| `DB_HOST` | PostgreSQL hostname (always loopback locally) | `127.0.0.1` | API, `initDb.js`, tests |
| `DB_PORT` | PostgreSQL port | `5432` (native/embedded) or `15432` (Docker) | API, `initDb.js`, tests |
| `DB_NAME` | Target database (`skillbridge` for dev, `skillbridge_test` for tests) | `skillbridge` | API, `initDb.js`, tests |
| `DB_USER` | PostgreSQL login role | `skillbridge` | API, `initDb.js`, tests |
| `DB_PASSWORD` | Role password — **always set explicitly**; never rely on source fallbacks | Unique local value | API, `initDb.js`, tests |
| `DB_SSL` | Enable verified TLS (`rejectUnauthorized: true`) | `false` locally; `true` for external managed DBs | API, `initDb.js`, tests |
| `DB_CA_CERT` | Optional PEM CA certificate when `DB_SSL=true` | Empty locally | External TLS DBs |
| `DB_POOL_MAX` | Per-process `pg` pool size (`1..50`) | `5` local (`10` prod) | API |
| `DB_STATEMENT_TIMEOUT_MS` | Per-query timeout in ms (`0..600000`) | `30000` | API |
| `AUTO_INIT_DB` | Run `initDb.js` automatically on server boot | `false` (recommended) | API |
| `SHARED_COORDINATION_BACKEND` | Rate-limit / AI single-flight backend | `postgres` (`memory` only for isolated tests) | API |
| `DATABASE_URL` | Optional connection URI (overrides `DB_HOST`/`DB_PORT`/etc.) | **Unset locally** — never paste production URL into local `.env` | Production/managed DB only |

> **Security Note:** `apps/api/src/services/db.js` contains a local fallback password literal when `DATABASE_URL` and `DB_PASSWORD` are both unset. Always define an explicit `DB_PASSWORD` in your local `.env` and never rely on source defaults.

---

## 4. Safe Test-Database Execution Checklist

Once PostgreSQL is running, **isolate tests strictly on `skillbridge_test`** (never `skillbridge` dev data or any remote database):

```powershell
# 1. Confirm DATABASE_URL is NOT set and target is loopback
$env:DATABASE_URL = $null
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '15432'   # use '5432' for native Windows PG or local-postgres.mjs
$env:DB_NAME = 'skillbridge_test'
$env:DB_USER = 'skillbridge'
# Set $env:DB_PASSWORD locally in your terminal or via .env (do not echo/log it)

# 2. Initialize the 31 existing migrations against skillbridge_test
npm --workspace apps/api run db:init

# 3. Run the 3 suites blocked in Phase 2 first
node --test --test-concurrency=1 `
  apps/api/src/tests/careerOutcomeService.test.js `
  apps/api/src/tests/careerSimulationService.test.js `
  apps/api/src/tests/securityMiddleware.test.js

# 4. Run the full API suite (includes the 22 other live-PG suites)
npm --workspace apps/api test
```

> **Note:** Remember to clear `$env:DB_NAME` (or open a new shell) after testing so dev commands go back to `skillbridge` from `.env`.
> Also note that when `NODE_ENV=production`, `initDb.js` intentionally skips `004_lmi_demand_data.sql` and `006_demo_users.sql`. For local dev/test seeds, leave `NODE_ENV` unset or `development`/`test`.

---

## 5. Next Action Required From Developer

1. Choose Option 1 (start Docker Desktop), Option 2 (install native PostgreSQL 18), or Option 3 (install embedded PG under `.local-runtime`).
2. Create local `.env` with unique local credentials (never commit it) and create `skillbridge_test`.
3. Reply confirming local PostgreSQL is reachable so Phase 3 DB-backed test execution (and then approval for Phase 4 foundation migrations `033+`) can proceed.
