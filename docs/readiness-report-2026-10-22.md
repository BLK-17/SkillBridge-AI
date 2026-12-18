# SkillBridge AI — remaining issues and production readiness

Date: 22 October 2026. This report describes this checkout and this run. Historical reports and intermediate failed logs remain for traceability; final logs take precedence.

## A. Overall status

Eight scoped implementation issue groups were addressed. **162 automated tests passed**, lint has zero warnings/errors and the production build passes. Secure college enrollment, durable logout, shared PostgreSQL rate limits and AI generation coordination are implemented.

Full production readiness is **not certified**. Two configured providers remain unavailable, dependency advisories remain, browser checks are blocked and production-scale operational validation is incomplete. Existing user modifications were preserved; additive migrations did not enroll existing students or reset student data. No invitation email, external publication or production deployment was performed.

## B. Issues resolved

These eight scoped fixes do not imply that every audit phase is fully resolved.

| ID | Implemented fix | Main affected files | Regression evidence |
|---|---|---|---|
| RD01 | All-provider failure raises 503 `AI_PROVIDERS_UNAVAILABLE`; stored-context guidance is explicitly labeled as no AI generation | API `services/ai/provider.js`, `routes/ai.js` | Provider contracts and full regression |
| RD02 | Bounded 429 retry, exponential backoff, jitter, Retry-After; retries share the total call budget and reserve fallback capacity | API `services/ai/provider.js` | 16 provider tests, including short/long Retry-After and outage contracts |
| RD03 | Durable hashed-token logout revocation checked on protected requests; missing expiry and store failure fail closed | API auth middleware/router, `sessionSecurity.js`, SQL 016 | Reuse on another simulated instance denied; separate token remains valid; malformed/expired/role/outage tests |
| RD04 | Atomic PostgreSQL fixed-window user/IP rate limits, stricter authentication and AI budgets | API `rateLimiter.js`, `sharedSecurityStore.js` | Eight simultaneous requests: three accepted, five 429; store outage 503 |
| RD05 | Shared bounded AI leases, expired-lease recovery, encrypted five-second result handoff and bounded cleanup | Shared store/provider/server, SQL 016 | Single loader across coordinators; encryption, capacity, recovery and failed-lease tests |
| RD06 | Verified-college email-bound invitations, student consent, approval/rejection/revocation, scoped access and audit | Enrollment service/router/UI, SQL 017–018, operator CLI | Eleven new shared-security/enrollment tests include ownership, expiry, concurrent duplicates and withdrawal |
| RD07 | Optional apps installed and exercised; Streamlit width compatibility fixed, remote decorative logo removed, local configuration and tested lock added | Both optional apps, `.streamlit/config.toml`, optional test script/lock | Four actual Streamlit AppTests; both independent HTTP servers healthy |
| RD08 | Client waits for durable logout, preserves retry on failure and cannot erase a newer login | Web API client/Layout and client tests | Three new logout client tests; full web suite passes |

## C. Major update status

| Feature | Status | Verification boundary |
|---|---|---|
| AI reliability | Partially Working | Contracts pass; Mistral/NVIDIA live inference unavailable |
| Dependency hardening | Partially Working | Production Node/core Python clean; development/optional findings remain |
| College enrollment | Partially Working | Server workflow verified; rendered UI/institutional identity review unverified |
| Durable logout | Verified Working | Automated local integration; already authorized in-flight requests may finish |
| Shared security controls | Verified Working | Shared PostgreSQL and simulated API instances; no real multi-host rollout |
| Browser/mobile/accessibility/voice review | Blocked | Browser disabled in Work settings; no physical microphone capture |
| Optional apps | Partially Working | Actual initialization/retrieval/startup pass; Pillow and browser review remain |
| Operational performance | Partially Working | Short isolated load passes; sustained production validation remains |

## D. Security report

**Authentication.** HS256 signatures, UUID/role validation and expiration remain enforced; non-finite/missing expiry is rejected. New login/register JWTs include random `jti`. Only SHA-256 token hashes are stored for revocation. Each protected request now makes an indexed PostgreSQL check, adding database work; isolated before/after overhead was not measured. A failed revocation store returns 503, not successful logout. No existing refresh-token, password-reset or suspension endpoints were found to retrofit. Issuer/audience were not previously configured; incompatible claims were not invented.

**Shared controls.** Production always uses PostgreSQL; memory is limited to development/tests. Rate keys and AI request/configuration keys are hashed. Generation handoff results are AES-256-GCM encrypted and expire after five seconds; prompts/API keys are not persisted in coordination state. All instances need the same secure coordination key. Pending generation capacity is 256; leases, waits and polling are bounded. Cleanup removes bounded batches of expired rows every minute. Store outage denies protected/expensive work. The algorithm is a fixed window, not sliding-window limiting.

**Enrollment.** Only operator-verified colleges issue invitations. Tokens use 256 random bits, are hash-stored, email-bound and expire in 48 hours. Reissue invalidates prior unconsumed invitations. The student must explicitly consent; the owning verified college approves. One pending/approved enrollment per student is enforced by a unique partial index. Transactions and single-snapshot access checks protect consent/verification boundaries. Withdrawal/rejection/verification revocation removes access and identifying list data. Reviewer assignments and pilot consent remain separate. An authorized college manually shares its once-shown invitation; no mail integration is implied.

**Dependency findings.** Production npm audit: zero vulnerabilities. Full npm audit: five high affected development packages, one underlying unpatched [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm). Paths include Tailwind 3.4.19 → chokidar 3.6.0 → braces 3.0.3 and Tailwind → fast-glob 3.3.3 → micromatch 4.0.8 → braces. The latest braces is still 3.0.3, with no patched version listed. Trusted repository build globs and absence from the static runtime limit exposure but do not fix it. No forced Tailwind 4 migration or suppression was applied.

Main AI Python audit: zero findings; `pip check` passes. The optional runtime initially had 32 findings. Upgrading setuptools removed eight; **24 Pillow 12.3.0 advisories remain**. Audit reports 13.0.0 as fixed, but the registry resolves latest 12.3.0 and Streamlit 1.65.0 requires Pillow below 13. Optional apps remain loopback-only, with no image-upload feature. Do not publicly deploy them before resolving compatibility/security. Every remaining advisory identifier and exact package path is in [readiness-security-advisories.md](readiness-security-advisories.md); raw audit JSON is retained. The optional audit does not supply a unified severity score.

Diff review and a filename-only common credential-prefix scan found no newly added credential literal. Local `.env` remains untracked. The complete private archive deliberately includes configuration/data under the delivery policy; do not publish it.

## E. AI provider report

Command: `npm --workspace apps/api run provider:health`. Each probe requested and validated actual generated content. Final exit: **1**, correctly indicating unavailable configured providers.

| Provider | Actual tested model | HTTP | Latency | Result |
|---|---|---|---|---|
| Groq | openai/gpt-oss-20b | 200 | 2846 ms | Valid content |
| Mistral | mistral-small-latest | 429 | 485 ms | RATE_LIMIT |
| NVIDIA | meta/llama-3.1-8b-instruct | 410 | 163 ms | MODEL_UNAVAILABLE |
| OpenRouter | nvidia/nemotron-3.5-lightning:free | 200 | 6308 ms | Valid content; routed model can change |
| Gemini | gemini-2.5-flash | 200 | 1110 ms | Valid content |

Mistral catalog returned 200 and listed the configured model among 53 entries. Catalog access does not prove available generation quota. Account quota administration was unavailable; no limit was bypassed.

NVIDIA catalog returned 200 with 83 entries and omitted the configured old model. A catalog-listed `nvidia/llama-3.1-nemotron-70b-instruct` probe returned 404. Catalog/documented `deepseek-ai/deepseek-v4.1-flash` timed out at 15 seconds both normally and with low reasoning effort (15014/15017 ms). No replacement proved usable, so model configuration was not blindly changed. These extra investigations are separate from automated test counts.

Primary references inspected: [current NVIDIA model](https://docs.api.nvidia.com/nim/reference/nvidia-deepseek-v4_1-flash), [inference schema](https://docs.api.nvidia.com/nim/reference/nvidia-deepseek-v4_1-flash-infer), [Mistral request/rate-limit guidance](https://docs.mistral.ai/getting-started/quickstarts/developer/first-api-request). Actual account catalog and inference results take precedence over documentation-page existence.

## F. UI and functional test report

Browser inventory returned no browsers and **“Local browser use is disabled in Work settings.”** No alternate automation bypassed this setting. There are no new browser screenshots or microphone results; historical screenshots are not fresh validation.

The complete API/web regression passes, including existing roadmap persistence/regeneration, interview lifecycle/evaluations/reload/idempotency/termination, ownership and empty-evidence contracts. Enrollment and logout contracts were added. These tests do not prove rendered feedback, focus, contrast, mobile layout or audio capture.

Manual verification after enabling supported browser access:

1. Roadmap: start practice, save metadata, reload and restore server data. Modify stale browser cache; server data must win. Regenerate and retain activity. Simulate API failure: show error and do not falsely complete/unlock. Complete only through the intended action.
2. Interview: save five real answers, finish, render feedback and reload the same report. Interrupt/resume a partial session. Retry pending feedback in two tabs without duplicating answers/generation. Race termination with completion: terminated must remain terminated. Early termination must not invent scores/strengths. Test microphone permission/capture separately with a real participant/device.
3. Enrollment: operator verifies a college, college issues invitation, intended student consents, college approves. Exercise invalid/expired/wrong-user/cross-college tokens, rejection, withdrawal and verification revocation. Verify data access disappears and existing students are not automatically linked.
4. Student/college/industry: inspect dashboards, ownership, empty/loading/error/retry states. Logout and reject the old token through direct API access/refresh. A logout API outage must show a retryable error.
5. Repeat at phone/tablet/desktop sizes with keyboard only; check labels, contrast, dialog focus/return, overflow and long content. These checks are unverified until executed.

Optional applications use real Streamlit AppTest: initialization, keyword/FAISS retrieval, L2/inner-product modes, no-match cutoff and retrieval-off state. Both applications were independently started on loopback-only free ports; `/_stcore/health` returned 200 `ok`. Only those spawned processes were stopped. They use built-in local knowledge, require no secret/external knowledge file and do not require MongoDB/Qdrant/the PostgreSQL core. They are retrieval demonstrations, not external LLM generators. Bare-test ScriptRunContext warnings are framework notices.

## G. Build and test summary

Environment: Windows, Node/npm workspaces, local embedded PostgreSQL, Python 3.10.11; optional isolated environment: Streamlit 1.65.0, FAISS CPU 1.15.1. Regression creates/cleans disposable fixtures; load creates its own database. Production data was not the load target.

| Check | Command/evidence | Final result |
|---|---|---|
| Fresh JS baseline | `npm run test:regression`; baseline log | API 108 + web 29; zero failures/skips |
| Final JS regression | Same command; `readiness-final-tests.txt` | API 121 + web 32; zero failures/skips |
| Core Python | Existing main AI/retrieval unit tests; `readiness-python-tests.txt` | 3 + 2 passed |
| Optional apps | `.local-runtime/optional-python/Scripts/python.exe scripts/test-optional-apps.py` | 4 passed |
| Lint | `npm run lint` | Zero warnings/errors; API syntax 63/63 |
| Production build | `npm run build` | Passed |
| Dependency graph | `npm ls --all` | Passed |
| Node security | `npm audit --omit=dev --json`; `npm audit --json` | Production 0; full audit 5 high dev package entries |
| Python checks | Each environment: `python -m pip check`, `python -m pip_audit` with audit tooling on PYTHONPATH | Both consistency checks pass; main audit 0, optional 24 |
| Compose | `docker compose config --quiet`, validation-only placeholder secrets | Passed; no image build/rollout claimed |
| Diff | `git diff --check` | Passed |
| Migrations | `npm --workspace apps/api run db:init` | Additive 016–018 applied |
| Live providers | Configured health command | 3 successful, 2 failed; exit 1 |
| Optional HTTP servers | `readiness-optional-server-check.json` | Both 200 `ok` |
| Isolated load | `node scripts/load-readiness.mjs` | 120/120 succeeded, zero errors |

**162 = 121 API + 32 web + 5 core Python + 4 optional AppTests.** Historical 142 increased by 13 API, three web and four optional tests. Nested assertions/focused reruns are not counted again. The fresh JS baseline was 137 and did not include Python; it is distinct from historical 142.

Intermediate failures were corrected and retained: the retry contract changed expected call count; two old Copilot assertions needed explicitly labeled stored-context fallback after the central 503 change; the initial optional test harness had an incorrect toggle accessor/text expectation. See `readiness-focused-tests.txt`, `readiness-current-tests.txt`, `readiness-optional-initial-tests.txt`. Final logs supersede them.

Delivery encountered an interrupted packaging process and a subsequent `MemoryError` on a memory-constrained desktop. The packager now reuses a 64 KiB read buffer for writing, archive verification and final hashing; no project files are excluded. The 162 application tests above are separate from this packaging change. Complete archive hash/CRC/size verification remains mandatory before replacement. Automatic approval review blocked deletion of the interrupted `.partial` file with the generic reason “blocked by policy”; it is not the complete delivery ZIP.

Isolated load used 200 students, 2,000 skills, 500 postings and 1,500 posting skills; pool max 3; shared PostgreSQL security; external AI disabled. Across profile/evidence/roadmap endpoints: concurrency 4, 120 requests, 1.8 seconds, p50 35.1 ms, p95 151.2 ms, p99 178.7 ms, zero errors. Its own API was stopped and scratch database dropped. This is a short local smoke, not a sustained capacity/SLA or memory-leak test. Existing transaction/concurrent-write tests pass, but real multi-host deployment, OS peak memory and graceful-shutdown draining under load remain unverified.

## H. Files changed

`readiness-changed-files.json` lists **37 implementation/configuration files**, hash-compared against the previous canonical ZIP manifest. `readiness-source-inventory.json` records current hashes. Pre-existing Git modifications are not all attributed to this pass. Reports/logs are additional artifacts, outside the 37 count.

- Configuration: `.env.example`, `.streamlit/config.toml`, `docker-compose.yml`.
- API: `initDb.js`, `server.js`; `middleware/authMiddleware.js`, `middleware/rateLimiter.js`; `routes/ai.js`, `routes/auth.js`, new `routes/enrollment.js`; `services/ai/provider.js`, new `services/enrollmentService.js`, `services/sessionSecurity.js`, `services/sharedSecurityStore.js`.
- Additive SQL: `016_security_coordination.sql`, `017_college_enrollment.sql`, `018_college_verification_events.sql`.
- API tests: `provider.test.js`, `readinessSecurity.test.js`, `securityMiddleware.test.js`.
- Web: new `components/EnrollmentCenter.jsx`, `components/Layout.jsx`, `lib/api.js`, `pages/College.jsx`, `pages/Student.jsx`, `tests/api-cache.test.js`.
- Scripts: `load-readiness.mjs`, `package-full-project.py`, `test-optional-apps.py`, `verify-college.mjs`.
- Optional apps: `app.py`, `README.md`, `requirements.txt` in each of `services/genai_studio` and `services/rag_chatbot`; `services/optional-requirements-lock.txt`.

API paths above are under `apps/api/src`; web paths under `apps/web/src`; SQL under API `sql`; tests under API `tests`. The machine-readable file provides every exact path.

## I. Remaining issues

| ID / severity | Affected module and reason | Attempts/status | Required action and validation |
|---|---|---|---|
| RR01 High availability | Provider configuration/AI adapter; Mistral 429, NVIDIA 410 | Catalog and candidates checked; retry/fallback fixed, external access unresolved | Account owner resolves quota and provisions a compatible working model; only then update server environment. Run provider health command; require all configured providers healthy and exit 0 |
| RR02 High, dev tooling | Tailwind dependency chain; unpatched braces advisory | Safe patch unavailable; no forced major migration/suppression | Patched upstream or planned Tailwind 4/Vite/CSS migration with browser visual comparisons; run both npm audits, consistency, lint/build/regression. Keep build inputs trusted |
| RR03 Security, high review priority | Optional Python Pillow 12.3.0, 24 findings | Eight setuptools findings resolved; reported Pillow fix unavailable/incompatible | Keep loopback-only. Obtain patched compatible Pillow/Streamlit, regenerate lock, run pip check/audit, AppTests and both startup checks. Exact advisory IDs in ledger |
| RR04 Medium verification gap | Roadmap/interview/enrollment/role UIs | Browser disabled; microphone unavailable; automated contracts pass | Enable supported browser and run section F with actual test accounts/device, retain screenshots/audio evidence separately |
| RR05 Medium operational gap | API/DB deployment, resource lifecycle | Short load and simulated shared instances pass; sustained multi-host/memory/shutdown unverified | Isolated staging with shared PG/secrets and aggregate pool budget; sustained controlled load, node recovery, store outage, concurrent writes and shutdown-drain checks. Start with `node scripts/load-readiness.mjs` |

RR01 is partially fixed in application code but externally blocked. RR02/RR03 are confirmed dependency findings. RR04/RR05 are unverified requirements, not demonstrated UI/production source defects.

## J. Deployment and migration instructions

1. Securely retain the private ZIP. Stop services before restoring its offline PostgreSQL directory; use the matching PostgreSQL major. Virtual environments may need recreation after moving. Keep local configuration out of public repositories.
2. Back up the target DB, install locked Node dependencies with `npm ci`, configure PostgreSQL, then run `npm --workspace apps/api run db:init` under deployment control before traffic. SQL 016–018 are additive and migration-tracked; there is no enrollment backfill. Every serving API must enforce revocation; avoid mixed old/new authentication servers during rollout.
3. Supply strong `JWT_SECRET`, DB settings/verified TLS for remote DB, `CLIENT_ORIGIN` and appropriate `DB_POOL_MAX`. Set `SHARED_COORDINATION_BACKEND=postgres`; production enforces PostgreSQL. All instances share JWT and optional 32+ character `AI_COORDINATION_SECRET`. Coordinate key rotation and expire old five-second handoffs before mixing keys. Budget aggregate instance pools below DB capacity.
4. Configure provider timeout/call budgets, `AI_RATE_LIMIT_RETRIES` (default 1, max 2), `AI_USER_REQUESTS_PER_MINUTE` (default 30). Keep keys server-side. Monitor 429/503, provider health and cleanup. Fallback success does not make another provider healthy.
5. After independent institutional identity checks, set an accountable `COLLEGE_VERIFICATION_OPERATOR` and run `node scripts/verify-college.mjs <college-user-id> <verification-reference>`. Append `--revoke` to withdraw verification. This writes operator audit, cannot be public self-verification and does not enroll students. Existing colleges remain unverified until this deliberate step. Issue/share invitations through the college flow, obtain explicit student consent, then approve.
6. Optional apps: create a separate Python environment, install both app requirements using `services/optional-requirements-lock.txt` as constraints. The tested lock still has documented advisories. Run `streamlit run services/genai_studio/app.py --server.address 127.0.0.1` or the equivalent `services/rag_chatbot/app.py` on separate ports. Do not expose publicly while RR03 remains. Optional services are not necessary for the PostgreSQL core.
7. Run section G plus manual section F on staging. Intentionally verify store-outage fail-closed behavior. No production deployment, image build or network publication occurred here.
8. Refresh only `../SkillBridge-AI-Complete.zip` using `scripts/package-full-project.py --db-snapshot <offline-copy>` after copying local PostgreSQL while stopped and promptly restoring its previous running state. Replacement is atomic only after all hashes/CRC and strict 512,000,000-byte limit pass. Metadata stays inside; no dated ZIP or verification sidecar. The packaging receipt is obtained after this report is written.

## K. Final statistics

- Scoped implementation issue groups resolved: **8**, RD01–RD08.
- Remaining issue groups: **5**, RR01–RR05. RR01 has a completed code portion and unresolved external portion; these are group counts, not CVE counts.
- Major feature statuses: **2 Verified Working, 5 Partially Working, 1 Blocked**; no whole feature classified Broken/Not Implemented.
- Automated tests: **162 executed, 162 passed, 0 failed, 0 skipped**; nested assertions/reruns excluded.
- Lint/build passed; API syntax 63/63, no lint warnings/errors.
- Final live providers: 5 probes, 3 passed, 2 failed; health exit 1. Catalog/candidate investigations separate.
- Node production findings 0; Node high development package entries 5 from one advisory. Main Python findings 0; optional Pillow findings 24; setuptools findings resolved 8.
- Optional framework tests 4 included above; independent HTTP server checks 2 additional checks.
- Short isolated load: 120/120 successes, concurrency 4, zero errors; no production capacity certification.
- Implementation/configuration files changed: 37, plus report/evidence artifacts.
- Blocked verification category: physical browser/mobile/accessibility/microphone. Incomplete operational category: sustained multi-host/memory/shutdown staging validation.
