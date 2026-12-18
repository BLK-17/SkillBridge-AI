# Runtime and database readiness — 24 October 2026

## Current verified source configuration

`docker-compose.yml` defines a loopback-only local deployment:

| Service | Expected endpoint | Dependency / check |
|---|---|---|
| Web | `http://localhost:8080/login` | Waits for healthy API; Nginx serves SPA/deep routes. |
| API | `http://localhost:4080/api/ready` | Waits for healthy PostgreSQL and successful one-off migrations. |
| AI | `http://localhost:18000/health` | Independent FastAPI health check. |
| PostgreSQL 18 | `127.0.0.1:15432` | `pg_isready`; data remains in `postgres18_data`. |

`docker compose config --quiet` passed in this verification pass. All published Docker ports are explicitly bound to `127.0.0.1`. MongoDB and Qdrant remain optional Compose-profile services.

## Start and verify

1. Copy `.env.example` to `.env`. Set a real `POSTGRES_PASSWORD`; set a unique 32+ character `JWT_SECRET` for any non-Docker/native production-like use; add only the AI-provider keys you intend to use.
2. Open Docker Desktop and wait until it reports its Linux engine is running.
3. From the repository root, run:

```powershell
node scripts/start-docker.mjs
```

`Start-Docker.cmd` is the Windows double-click alternative. The helper creates private `.env.docker` once for Docker's separate JWT secret. Do not commit or copy that file into a release.

4. Verify without browser automation:

```powershell
docker compose ps --all
Invoke-WebRequest http://127.0.0.1:8080/api/ready -UseBasicParsing
Invoke-WebRequest http://127.0.0.1:4080/api/ready -UseBasicParsing
Invoke-WebRequest http://127.0.0.1:18000/health -UseBasicParsing
```

Expected state: `web`, `api`, `ai` and `postgres` are healthy; `migrate` exited with code 0; all three HTTP calls return 200. Then manually visit `http://localhost:8080/login` and register a new account.

## Current runtime evidence

Docker Desktop's Linux engine was temporarily unavailable at the start of this pass, then became available after launch. The current Compose services are healthy and these authenticated-free health endpoints returned HTTP 200 in the final pass:

- `http://127.0.0.1:8080/api/ready`
- `http://127.0.0.1:4080/api/ready`
- `http://127.0.0.1:18000/health`

Fresh disposable migration verification, role/API HTTP checks and transactional backup verification were also rerun. The latest evidence is in `docs/final-completion-docker-*.txt`. The initial engine-unavailable failure is retained as a historical environment event, not treated as an application failure.

## Data boundaries and backups

- Docker PostgreSQL is separate from the historical Windows/native PostgreSQL installation. Native accounts/history were **not** imported.
- Never use `docker compose down --volumes` unless intentionally deleting Docker data. `docker compose stop` safely pauses services; `docker compose down` removes containers/network while retaining the named database volume.
- Create and verify a logical Docker backup with:

```powershell
node scripts/backup-docker-data.mjs --verify
```

It writes the project-local dump and validates it in a disposable database. Restore/import helpers refuse a populated target.
- `node scripts/start-docker.mjs --import-local-data` is only for a new empty Docker database. It makes a read-only logical dump; it does not mount or reset the Windows PostgreSQL data directory.
- Native PostgreSQL was not started, changed or imported in this pass. Its availability remains an environment-specific limitation.

## Stop safely

```powershell
docker compose stop
```

Use `docker compose down` only when removing containers/network is desired; omit `--volumes` to preserve Docker PostgreSQL data.

## Verified recovery — 27 October 2026

Docker engine 29.9.2 is accessible again. `node scripts/start-docker.mjs --no-build` exited 0, all services became healthy (migrate exited 0), and web/API/AI readiness endpoints returned HTTP 200. The existing Docker volume was retained. Disposable migration, role and interview-persistence checks and a transactional 39-table backup restore were rerun successfully.

The local core virtual environment's missing Python 3.10 base was repaired with the already installed Python 3.12.14. Existing application requirements installed successfully; core/retrieval tests, dependency consistency and security audits pass. The previous broken environment is preserved at `C:\Users\91903\AppData\Local\Temp\skillbridge-core-python-recovery-b357b0bf6def4440bda47aa309e79c75\venv`. No global Python installation was changed.

`services/ai/requirements-local-lock.txt` records the exact tested Windows Python 3.12 packages; Docker retains its existing requirements. To recreate locally on a compatible Windows installation, use your installed Python 3.12 executable to create `services/ai/venv`, then run:

```powershell
services/ai/venv/Scripts/python.exe -m pip install -r services/ai/requirements-local-lock.txt
services/ai/venv/Scripts/python.exe scripts/stabilization-python-checks.py
```

Virtual environments contain machine-specific paths and must be recreated when moved. The release includes dependencies and the lock; it does not install a global interpreter. For normal manual acceptance testing, use the healthy Docker application at `http://localhost:8080/login`. Native Windows PostgreSQL accounts/history remain separate and untouched.
