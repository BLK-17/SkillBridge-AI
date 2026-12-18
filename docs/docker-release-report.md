> Current 24 October stabilization supersedes the historical results below: see [final-pending-work-report.md](final-pending-work-report.md). Current suites: 237 distinct tests passed; fresh credential-free Docker snapshot; native accounts not imported. Final sealed ZIP receipt is in that workspace report.

# SkillBridge AI — Docker delivery

Date: 24 October 2026, Asia/Calcutta. This is the current delivery report; the earlier voice/enrollment reports remain historical evidence.

## What is running

**Verified Working: local Docker deployment.** Compose project `skillbridge-ai` has healthy PostgreSQL, API, AI and web services. The migration container exits successfully after applying pending schema; its exited-0 state is expected. Existing unrelated Docker containers/volumes were preserved.

| Service | Address / local image |
|---|---|
| Web | http://localhost:8080/login — `skillbridge-ai-web:local` |
| API | http://localhost:4080/api/ready — `skillbridge-ai-api:local` |
| AI service | http://localhost:18000/health — `skillbridge-ai-ai:local` |
| PostgreSQL | 127.0.0.1:15432 — `postgres:18.6-alpine` |

Images were pulled/built locally from current source. Image IDs/sizes are in `docker-release-images.txt`, container state in `docker-release-containers.jsonl`. The project is available under Containers > skillbridge-ai in Docker Desktop. No successful rendered Docker Desktop/browser inspection is claimed; its minimized window could not be controlled. CLI health and real HTTP requests provide the functional evidence.

## Starting it later

Double-click `Start-Docker.cmd`, or run `node scripts/start-docker.mjs`. This builds current images and waits for readiness; `--no-build` reuses already-built images. Normal startup preserves the Docker database. The helper generates a random 64-character Docker JWT secret once in private `.env.docker`; original `.env`, provider keys and native credentials are preserved. Direct Compose commands must load both files: `docker compose --env-file .env --env-file .env.docker up -d --build --wait`.

This delivery currently uses a **fresh, separate Docker database**. Register a new account on the Docker login page. No demo accounts were silently seeded, no institution was falsely verified and no real student enrollment was created. Test accounts were disposable and removed.

Stop with `docker compose stop`. Data persists in `skillbridge-ai_postgres18_data`. Default ports bind to loopback, leaving the existing local-app ports and unrelated PostgreSQL 17 container unchanged. Optional MongoDB/Qdrant remain opt-in; they were not started or verified in this Docker pass.

## Changes and resolved startup failures

- Compose now waits for healthy PostgreSQL, successful versioned migrations, healthy API, then web. This fixes fresh-volume startup with `AUTO_INIT_DB=false` and no initialized schema. Production migrations skip demo-user/demo-market fixtures.
- PostgreSQL 18 matches the native database major. Its volume mounts `/var/lib/postgresql`; a new volume name avoids reusing or deleting older PostgreSQL 17 data.
- Docker uses web/API/AI/database ports 8080/4080/18000/15432 and the matching frontend origin. Nginx allows the existing bounded AI request budget with 120-second proxy timeouts.
- The initial migration check correctly rejected the original development JWT setting in production. A separate generated Docker JWT resolved that issue without changing native configuration. Runtime checks confirm production mode, strong JWT, auto-init disabled and no baked `.env`/`.env.docker` in the API image. Docker/Git ignore rules exclude secrets and runtime data from image contexts/tracked source.
- Startup/import helpers preserve existing data and reject a populated import destination. Native import uses an official PostgreSQL 18.6 dump utility when available on Windows, or a bounded Docker client connection otherwise. Passwords are passed in process environment rather than printed/placed in command arguments. Native server binaries and firewall settings were not changed.
- A first HTTP fixture used the wrong invitation field and received HTTP 400; the fixture was corrected to `email`, then the expected unverified-college HTTP 403 was verified. This was a test-harness error, not a claimed application failure. Initial failed logs are retained.

## Executed checks

| Check | Actual result and evidence |
|---|---|
| Three production image builds | Passed, `docker-release-build.txt`; includes actual Vite production build |
| Fresh production schema | Passed in a new disposable Docker database; latest enrollment/interview migrations present, 16 migration records, zero demo accounts |
| Repeat migrations | Passed, unchanged ledger; disposable database removed afterwards (`docker-release-migrations.json`) |
| HTTP integration | 11 checks passed: actual production frontend/assets/deep route, API proxy, unauthenticated rejection, student/college/industry registration/login/identity, unverified invitation denial, industry enrollment denial, origin handling and real AI retrieval/invalid input (`docker-release-http.json`) |
| Disposable test accounts | Three successful-run accounts removed; no fixture account remains. Initial-run fixtures also removed |
| Interview evaluation in Linux API image | 5 tests passed, zero failed/skipped (`docker-release-interview-tests.txt`); these overlap earlier regression cases |
| Packaging unit tests | 10 passed, zero failed/skipped (`docker-release-package-tests.txt`) |
| Data backup/restore | Current Docker database dumped, restored transactionally into a disposable database, all 39 public table contents hashed/compared successfully; fixture removed (`docker-release-data-backup.json`) |
| Populated-destination guard | Import/restore refused without overwriting existing Docker data (`docker-release-import-guard.txt`) |
| Normal restart | Existing Docker services returned healthy, migrations successful (`docker-release-restart.txt`) |
| Lint / syntax | Root lint passed with zero warnings; API syntax 71/71 and Docker helper syntax passed (`docker-release-lint.txt`) |
| API production dependency audit | Zero findings, actual API image (`docker-release-api-audit.json`) |
| AI dependencies | `pip check` passed; actual image's 30 installed distributions audited, zero findings (`docker-release-ai-audit.json`). Cache/hash-tool warnings retained in the log |

The Docker pass reran **15 unit tests** (5 interview + 10 packaging), plus the separately listed integration/backup/migration checks. The preceding full 233-test verification remains historical and is not falsely counted as rerun here. OS-image vulnerability scanning, physical voice, mobile rendering and full assistive-technology acceptance were not performed in this pass; successful dependency audits do not certify those scopes.

Actual provider health from inside the API container, one bounded probe each (`docker-release-provider-health.txt`): Groq `openai/gpt-oss-20b` HTTP 200/517 ms; NVIDIA `nvidia/nemotron-3.5-lightning-30b-a3b` 200/2717 ms; OpenRouter `nvidia/nemotron-3.5-super-vl:free` 200/949 ms; Gemini `gemini-2.5-flash` 200/1130 ms. Models/credentials were preserved. Mistral was not re-added.

## Data import limitation and backup

**Blocked / Unable to Verify: copying the existing native accounts/history into Docker.** Both Docker and native `pg_dump` attempts received connection refusal on native port 5433. The local database listener was absent and its snapshot receipt did not change after the chat confirmations. No current native export or successful import is claimed. Earlier automatic approval review rejected native start/stop as `blocked by policy`; that restriction was respected. Original native files were not reset, edited, deleted or mounted into Linux.

Next action for native-account transfer: run the existing `Prepare-Release-Snapshot.cmd` manually and keep the window open; provide its actual final output and authenticated readiness. Import must go into an empty destination or a separately provisioned database. The helper intentionally refuses the currently initialized Docker database, preserving any new Docker accounts; it does not wipe it to make an import succeed.

The private ZIP retains the **last acknowledged, independently verified native offline snapshot**, taken while stopped at 10:44 AM IST (`release-db-snapshot.json`, temporary snapshot `skillbridge-final-offline-OuAWrF`). It is not falsely described as a new snapshot from this Docker pass. This pass's database-mutating checks affected only Docker fixtures/the separate Docker database. No new native database test writes occurred.

Current Docker data is separately included as `.local-runtime/docker/skillbridge-docker.dump`, with SHA-256/restore evidence in `docker-release-data-backup.json`. Refresh it with `node scripts/backup-docker-data.mjs --verify`. On a **new empty** Docker destination, `node scripts/start-docker.mjs --restore-docker-backup` validates the backup receipt/hash and restores in one transaction before normal migrations/startup. Named volumes preserve live Docker data on normal restarts.

## Single complete archive

The same private `../SkillBridge-AI-Complete.zip` is refreshed with current source, Docker setup/helpers, dependencies, hidden configuration including `.env.docker`, reports, the validated native offline snapshot and current portable Docker backup. Locally built image layers live in Docker's own storage; an exported multi-image tar is not embedded in the under-512-MB project ZIP. On another machine the startup helper builds images from included source.

Publication requires actual clean PostgreSQL-18 control data for the archived native copy, all payload hashes and member CRCs, exact/duplicate-free manifest and size strictly below 512,000,000 bytes. The previous valid ZIP is preserved until mandatory and independent checks pass. Metadata remains inside the ZIP; final whole-archive bytes/SHA-256/completion time are supplied in the final delivery receipt, since an archive cannot contain its own final hash.

Official setup references: [Compose startup dependencies](https://docs.docker.com/compose/how-tos/startup-order/), [official PostgreSQL image and PostgreSQL 18 volume layout](https://github.com/docker-library/docs/blob/master/postgres/README.md#pgdata).
