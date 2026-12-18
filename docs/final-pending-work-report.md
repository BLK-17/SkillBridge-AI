# SkillBridge AI — final stabilization and delivery

24 October 2026, Asia/Calcutta. This supersedes the earlier reports and private-backup delivery policy. It covers current source and the `skillbridge-ai` Docker deployment. No browser was launched or controlled in this pass.

## Status

- **Automated Checks: Passed.** 237 distinct runner-reported tests passed, zero final failures/skips/cancellations. HTTP/provider/schema/backup checks are separate.
- **Release Archive:** conditional on the actual packager and independent verification commands. The post-seal receipt appended to this workspace report supplies the final **Verified / Not Verified** status, exact bytes and SHA-256. The ZIP retains this immutable pre-seal report because an archive cannot contain its own final hash.
- **Manual Browser Acceptance: Pending User Testing.** All physical microphone, audible playback, transcript accuracy, camera, rendering, responsive layout, accessibility and full UI journey checks are **Not Run — User Manual Testing Pending**.

## Actual issues found and fixed

1. **Interview retry race.** Reproduced in full regression: an identical answer committed between the initial saved-answer lookup and latest-question lookup could return HTTP 409. The route now rechecks the saved answer before rejecting a changed/missing current question. A deterministic integration test pauses the first lookup, commits a second request, resumes the first and verifies identical evaluation/follow-up plus exactly one response. Conflicting answers, ownership and terminated-session restrictions remain enforced.
2. **Incorrect quality exit status.** The existing orchestrator ignored a failing full Node audit when deciding its final exit code. It now fails for any required check failure. No advisories were suppressed.
3. **Missing fresh regression fixtures.** Older suites assumed a populated demo student, roadmap and college curriculum. The new wrapper creates a disposable Docker database, applies existing test migrations and seeds only those required fixtures there, then drops only its uniquely named database. Tests were not weakened. Production initialization still seeds zero demo users.
4. **Private ZIP conflicted with the new no-secrets requirement.** Added safe-release filtering and cross-chunk configured-secret detection. Private `.env` files, Git history, original native databases, logs, caches and generated frontend output are excluded from delivery; current source, dependencies, reports and safe hidden configuration are included. Originals remain untouched in the checkout. Any configured credential match blocks publication without printing its value.
5. **Fresh credential-free database snapshot.** Docker PostgreSQL was cleanly stopped/copied and promptly restarted. A disposable source copy was logically restored into a newly initialized isolated cluster without role passwords, avoiding secret remnants in old catalog pages/WAL. All 39 application tables match. The release cluster was cleanly stopped and copied again. Only owned disposable resources were removed.

## Files changed

| File | Purpose |
|---|---|
| `apps/api/src/routes/ai.js` | Correct identical-answer retry race. |
| `apps/api/src/tests/interviewVoiceFlow.test.js` | Deterministic race regression. |
| `scripts/run-final-remediation-checks.mjs` | Propagate full audit failure. |
| `scripts/stabilization-checks.mjs` | Existing Node checks/API flows with isolated fixtures and redacted outer logs. |
| `scripts/stabilization-python-checks.py` | Supported Python tests, consistency and audits. |
| `scripts/prepare-docker-release-snapshot.mjs` | Fresh stopped Docker release copy without altering source data/native PostgreSQL. |
| `scripts/package-full-project.py` | Safe filtering, secret scan, Docker snapshot gates and atomic publication. |
| `scripts/test-package-full-project.py` | Three new filtering/secret-boundary/inventory tests. |
| `scripts/verify-release-archive.py` | Independent CRC/hash/source/snapshot/required-file verification. |
| `README.md` | Own-secret setup, Linux snapshot, safe restore and native-account limits. |
| Current reports, inventories and `docs/stabilization-*` | Actual results and retained initial failures. |

The corrected API Docker image was rebuilt and restarted. Four live services are healthy; one-off migration exited 0. Ports bind to `127.0.0.1`. Unrelated projects/volumes were preserved.

## Commands and real final results

The Node wrapper selects `127.0.0.1:15432` and creates a unique `skillbridge_stabilize_<uuid>` database. Credentials are environment inputs, not literal command arguments. Exact child commands/exits are recorded in `stabilization-quality-results.json`, `stabilization-final-command-results.json` and `stabilization-python-results.json`.

| Command | Result / evidence |
|---|---|
| `node scripts/stabilization-checks.mjs --quality-only` | Exit 0; creates/cleans disposable fixtures and runs the next six checks. |
| `npm run test:regression` | API **151/151**, frontend **64/64**; zero failed/skipped. `stabilization-final-regression.txt`. |
| `npm run lint` | Exit 0, zero ESLint warnings, API syntax **71/71**. |
| `npm run build` | Exit 0; actual production frontend build and API syntax check. |
| `npm audit --json` | Exit 0, **0 findings**, full workspace tree. |
| `npm audit --omit=dev --json` | Exit 0, **0 findings**. |
| `npm ls --all` | Exit 0. Missing optional platform/tool adapters are not required dependency failures. |
| `services/ai/venv/Scripts/python.exe scripts/stabilization-python-checks.py` | Exit 0; exact interpreters, working directories and arguments saved in Python results. |
| Core Python: `-m unittest -v test_main`, working directory `services/ai` | **3/3** passed. |
| Core Python: `-m unittest -v test_retrieval`, directory `services/rag_chatbot` | **2/2** passed. |
| Optional Python: `scripts/test-optional-apps.py -v` | **4/4** passed using Streamlit AppTest, not browser rendering. |
| Core and optional Python: `-m pip check` | Both exit 0. |
| Audit-tool PYTHONPATH + optional Python: `-m pip_audit --path <installed-packages> --format=json --progress-spinner=off --output <report>` | Core **64**, optional **37**, tool **29** distributions: **0 findings** each. Exact expanded commands in Python results. |
| `services/ai/venv/Scripts/python.exe scripts/test-package-full-project.py -v` | **13/13** passed: corruption, CRC/hash, duplicates/exact sets, missing source, strict size, clean snapshot, safe filtering and preserving old delivery on failure. |
| `node scripts/verify-live-interview.mjs` with isolated Docker connection and evidence prefix `stabilization` | Exit 0; five saved answers/evaluations, completed session, reopened report matches, retries make no additional provider calls. Synthetic text fixture, not speech. |
| `node scripts/verify-docker-http.mjs` | **11 HTTP checks** passed after updated API image deployment. Three disposable users removed; zero remain. |
| `node scripts/verify-docker-migrations.mjs` | Fresh production schema has **16 ledger rows**, latest interview/enrollment migrations, zero demo accounts; repeat idempotent. Disposable database removed. |
| `docker compose build api` then `node scripts/start-docker.mjs --no-build` | Exit 0, four healthy services, migration exit 0. |
| `docker compose exec -T api npm audit --omit=dev --json` | Updated Linux API image: exit 0, **0 findings**. |
| `docker compose exec -T ai python -m pip check` | Exit 0. Earlier unchanged-image vulnerability audit is historical, not counted as a new audit. |
| `node --check scripts/stabilization-checks.mjs` and `node --check scripts/prepare-docker-release-snapshot.mjs` | Exit 0; Python release scripts also compile. |
| `git -c core.safecrlf=false diff --check` | Exit 0. |

**Distinct total: 151 API + 64 frontend + 3 core Python + 2 retrieval + 4 optional + 13 packaging = 237.** The API legacy aggregate file contains 23 internal HTTP assertions and is counted once by its runner. Reruns, nested assertions, HTTP probes, migrations and provider/backup checks are not added again.

Initial fixture failures and the real race are preserved in `stabilization-initial-missing-fixture-regression.txt` and `stabilization-initial-race-and-curriculum.txt`. The first combined workflow correctly exited 1. The final quality receipt and final logs supersede those initial failures.

## Student, College, Industry and interview behavior

HTTP checks verify all three roles' registration/login/authenticated identity, unauthenticated denial, role restrictions, unverified-college invitation rejection, uncached enrollment, SPA/deep-route/proxy/assets/origin behavior, and real AI retrieval plus invalid-input errors. Full suites additionally cover authorization, consent, persistence and tenant isolation.

Five-answer live API validation passed (`stabilization-live-interview.json`). Sources were **fallback, AI, AI, fallback, fallback**; final prose summary was explicitly fallback. Fallback is not reported as provider-generated success. Saved evaluations, contextual follow-ups, ownership, conflicting edits, interruption/termination, repeat submissions, final report/history persistence are covered. Existing automated browser-API mocks cover loading/error states, permission failures, silence/timeouts, cancellation/retry and device-resource release; they are not physical observations.

## Four AI providers

Architecture and working models are preserved. `node apps/api/src/scripts/provider-health.js` exited 0 (`stabilization-providers.txt`):

| Provider | Model | HTTP | Latency |
|---|---|---:|---:|
| Groq | `openai/gpt-oss-20b` | 200 | 1673 ms |
| NVIDIA | `nvidia/nemotron-3.5-lightning-30b-a3b` | 200 | 6021 ms |
| OpenRouter | `nvidia/nemotron-3.5-super-vl:free` | 200 | 2359 ms |
| Gemini | `gemini-2.5-flash` | 200 | 1542 ms |

Regression covers configuration validation, bounded timeout/body reading and request/retry budgets, cooldowns, malformed/empty responses, auth/quota errors and OpenRouter 502 fallback. Failures/cooldowns are not marked healthy. Probes are time-specific evidence, not uptime guarantees. Mistral has no active adapter/configuration; its name remains only in historical/rejection-test contexts. Secret values are not written into frontend code or current delivery logs.

## Database and preserved original data

Current Docker app: `http://localhost:8080/login`; API readiness `http://localhost:4080/api/ready`; AI health `http://localhost:18000/health`. **Docker uses a separate fresh database. Native accounts/history were not imported. Register a new account in Docker.**

`node scripts/backup-docker-data.mjs --verify` passed a transactional restore and exact comparison of **39 public tables**. Included logical backup `.local-runtime/docker/skillbridge-docker.dump`: **113,039 bytes**, SHA-256 `2f8abb448e972b60cb944de76a425121e14acb94fd5a50dec5d1115792226e38` (`docker-release-data-backup.json`).

`node scripts/prepare-docker-release-snapshot.mjs` passed. Source clean copy at **09:00:00 UTC / 14:30:00 IST**; finished **09:02:19 UTC / 14:32:19 IST**. Original Docker PostgreSQL restarted promptly; subsequent API readiness HTTP 200 confirms normal operation. Release cluster: **39 matching public tables, zero users, zero role password verifiers**. All **1,497 snapshot files** pass matching PostgreSQL 18 control validation, `shut down`, no running marker and configured-credential scan. Receipts: `stabilization-docker-snapshot.json`, `stabilization-snapshot-preflight.json`.

The snapshot is **Linux Docker PostgreSQL 18**, included at `.local-runtime/docker/postgres-data`. Never start it using Windows native binaries. Prefer the verified logical backup restore helper on a fresh empty Docker target with your own `.env` credentials; populated-target protection remains. A physical release copy has local trust settings: establish your own authentication before network exposure.

Original `.env`, `.env.docker`, Git history, Windows database and user data remain unchanged in the checkout and are deliberately excluded from this credential-free ZIP. Native PostgreSQL startup/import is still unavailable: prior automatic approval review rejected that operation as **blocked by policy**, and no new actual startup output/readiness was received. No wrapper/GUI bypass was used. No repeated manual helper/browser request was made. The old native snapshot remains historical; it is not represented as this fresh Docker copy.

## Canonical archive and independent verification

Location: `C:\Users\91903\Downloads\skillbridge-ai (2)\skillbridge-ai\SkillBridge-AI-Complete.zip`.

```text
services/ai/venv/Scripts/python.exe scripts/package-full-project.py --safe-release --database-kind docker --db-snapshot C:\Users\91903\AppData\Local\Temp\skillbridge-docker-offline-iejGqR\postgres-data
services/ai/venv/Scripts/python.exe scripts/verify-release-archive.py --snapshot C:\Users\91903\AppData\Local\Temp\skillbridge-docker-offline-iejGqR\postgres-data
```

Required gates: unique exact members, every payload SHA-256 and member CRC, required source/config/dependency/safe hidden files, current source and fresh snapshot match, configured secrets absent, strict size **less than 512,000,000 bytes**. The prior valid ZIP is recoverable in a separate temporary location until independent verification succeeds. A passing candidate atomically replaces the same canonical ZIP; no dated ZIP/verification sidecar is placed beside the project. Nothing is published externally.

The independent verifier does not import the packager. It reconstructs source/snapshot paths, checks all member contents and hashes, required bootstrap files, current test receipts and logical backup hash. The post-seal report footer is the only intentional source appendix: its immutable prefix must match the archived report and its receipt must match the actual ZIP SHA. Every other included source file must match fully.

Initial delivery scan: **33,787 files, zero configured-credential matches**. Fresh snapshot scanned separately. Publication repeats the scan for every included payload. This checks configured values; it is not a universal guarantee about unknown external secrets. Excluding private files follows the latest user request and does not delete them.

## Manual acceptance — user responsibility

All below: **Not Run — User Manual Testing Pending**. No physical result or rendered-browser success is claimed.

1. Register/sign in at Docker localhost; check Student/College/Industry UI, loading/errors, mobile layout, keyboard focus and accessibility.
2. Voice interview: real microphone consent, audible questions, Pause/Resume/Stop/Speak again; recording starts explicitly. Camera stays off unless separately enabled.
3. Speak original English answers; stop and check transcript accuracy and released microphone indicator. Edit/submit explicitly, finish five questions and review contextual questions/evaluations.
4. Reload/reopen interview history and compare report; exercise denied/busy/missing devices, silence, interrupted recognition, cancellation/retry, navigation/resumption and preserved drafts.
5. Verify camera release and full rendered journeys while preserving institution verification, enrollment consent and role restrictions.

