# SkillBridge AI — major updates verification and implementation

Date: 22 October 2026 (Asia/Calcutta). This report describes the current source and checks executed for the advanced verification request. Earlier reports and ZIP archives were treated as historical evidence, not proof of current behavior. This is not a production-readiness certification.

## A. Major update verification

| Update | Status | Current evidence and limits |
|---|---|---|
| M1. Weak-skill detection | Verified Working | `skillEvidenceService.js`, `skillIntelligenceService.js`; deterministic calculation tests, database-backed alias deduplication, assessment retry tests and the Phase 6 evidence transition pass. Invalid or unfinished assessment inputs do not add evidence. Only completed interviews and the active roadmap contribute. |
| M2. Adaptive roadmap | Verified Working | `roadmap.js`, `roadmapStateService.js`; default interview refresh succeeds, stable node IDs survive repeated recalculation, completion persists, prerequisites unlock, locked mutations are rejected, completed steps cannot be restarted, and foreign owners receive 404. |
| M3. Industry → college → student loop | Partially Working | A disposable industry user publishes a requirement through the API; college curriculum gaps and student target-role gaps reflect it. Duplicate survey/district rows do not inflate openings. Consent limits reviewer access and can be withdrawn. There is no college enrollment foreign key or verified affiliation workflow: reviewer consent does not establish college membership. Automatic attribution to an institution is therefore not invented. Browser rendering remains unverified. |
| M4. AI orchestration | Partially Working | All 12 deterministic provider tests pass: fallback, normalized output, 429 handling, cooldown, attempt limits, malformed JSON, classifier responses, concurrent deduplication and input limits. Timeout-through-body handling is covered by the middleware tests. Fresh live probes succeeded for 3 of 5 configured providers; two external failures remain. |
| M5. Authentication and access control | Verified Working | JWT/role tests, registration transactions, expired/invalid sessions, student-private endpoints, industry posting ownership, reviewer scope, consent withdrawal and cross-user roadmap mutations pass. This verifies the current stateless JWT architecture; immediate server-side logout revocation is not implemented. |
| M6. Frontend/data consistency | Partially Working | All 29 web tests and the production build pass. Dashboard confidence now comes from evidence; readiness and recorded levels are separate. Verified counts require verified evidence. Talent discovery has a persisted opt-in control. Visual, keyboard, responsive and live microphone behavior could not be exercised because browser access is disabled. |
| M7. Targeted optimization | Verified Working | Market joins aggregate before combining surveys/districts; concurrent identical AI requests share pending work; roadmap refresh updates existing nodes; indexes support consent queries. Twelve local endpoint profiles were recorded. This status covers those changes, not a claim that the whole application is fully optimal. |
| M8. Automated regression | Verified Working | The isolated runner executes every API and web `.test.js` file against current code, with external AI calls disabled. Final API 93/93, web 29/29 and Python 5/5. The runner refuses a production or non-local database. |

### Discovery and preserved work

The source/configuration inventory contains 205 files; generated dependencies, virtual environments, build output, coverage, Git internals and local runtime directories were excluded. See `major-updates-source-inventory.json` for file hashes. The main stack is React 19/Vite 8, React Router, Express 5 on Node, PostgreSQL, and a separate FastAPI/scikit-learn service. Optional Streamlit/FAISS and demonstration servers are separate applications.

Frontend entry points are `apps/web/src/main.jsx` and `App.jsx`; role pages load student, college and industry modules. Express mounts authentication, role-scoped student/college/industry routes, AI routes, market intelligence and student roadmaps in `apps/api/src/server.js`. SQL migrations are applied through the ledger in `initDb.js`. Authentication uses HS256 JWTs, server-side signing configuration and route role/ownership guards. AI calls use the central provider service. Deployment uses the workspace Dockerfiles, nginx and Compose.

The repository was already dirty. Existing tracked changes were backed up to `%TEMP%/skillbridge-major-updates-baseline-20261022-173941.patch`; pre-existing untracked work remained in place. No database reset or user-data deletion was performed. New tests own disposable fixture identifiers and clean their records. The existing integration wrapper also exercises demo accounts and adds demo interview history: run the suite only on a disposable/development database.

## B. Issues fixed

All paths below are relative to the project root. The corresponding regression coverage is in `majorUpdates.test.js`, `evidenceCalculations.test.js`, `provider.test.js`, `phase6WeakSkill.test.js` and the existing suites unless stated otherwise.

| ID | Severity | Exact area and root cause | Fix and verification |
|---|---|---|---|
| MU01 | High | `roadmap.js:refreshAdaptiveRoadmapForStudent`: default source `mock_interview` violated the SQL source constraint; `nextFocus` read a nonexistent nested property. | Use a valid persisted source and the actual recommendation title. Default refresh and nonempty next focus are tested. |
| MU02 | High | `roadmap.js:buildDynamicPlan/createRoadmap`: status/progress were recreated from skill levels, losing completed learning work. | Preserve status, progress and completion by roadmap key; learning completion stays separate from proficiency. Refresh/reload and dependent-step tests pass. |
| MU03 | High | `roadmap.js` node mutation routes: ownership alone allowed locked steps and rewinding completed steps; the router lacked a student-only role guard. | Transactional state service, student guard, active-roadmap ownership, prerequisite checks and idempotent completion. 409/403/404 and repeat completion tests pass. |
| MU04 | High | `roadmap.js:createRoadmap`: repeated adaptive refresh created new versions/node sets; concurrent version selection lacked serialization. | Reuse the active roadmap for adaptive refresh; upsert existing nodes/edges under a per-student transaction lock. Stable IDs and one-roadmap checks pass. Explicit Generate/Optimize actions may still intentionally create a version. |
| MU05 | High | Roadmap completion route referenced `completed_at`, absent from the actual schema. | Additive migration `013_roadmap_completion.sql`; real completion requests now succeed. Existing progress is retained. |
| MU06 | Medium | `roadmap.js` priority calculation mixed 0–1 confidence with 0–100 inputs and read `calculation.priority` instead of `market.priority`. | Normalize confidence once, centralize the formula and persist the calculated category. Formula tests and Phase 6 priority/category assertions pass. |
| MU07 | High | `skillEvidenceService.js:buildRawEvidence/loadEvidenceRows`: repeated aliases counted one interview several times; invalid marks and archived/draft activity could contribute misleading signals. | Deduplicate by canonical skill/source/source ID; validate marks; restrict interview/roadmap state; guard invalid timestamps. Unit/database tests cover duplicates, invalid marks, missing data and repeat reads. |
| MU08 | High | `student.js:GET /me`: missing accounts or database failures returned an invented demo profile; a failed skill query was swallowed. | Missing account returns 404, database errors return 503, skill failures propagate. Negative tests confirm no fabricated profile. |
| MU09 | High | `college.js:/me/talent-pipeline`: any college could enumerate student emails/skills without a sharing relationship. | Scope to that reviewer’s explicitly consented project participants; use participant codes. Other colleges see no participant; withdrawal removes access. |
| MU10 | High | `college.js:/me/placements`: actual ownership column `institution_user_id` was not recognized and an unscoped fallback returned all records. | Recognize the real column; return an unavailable empty state when no ownership column exists. Real institution-owned fixture is visible only to its owner. |
| MU11 | High | `industry.js:/candidates`: all student profiles were published without a student visibility choice. | Add `talent_visible`, default false; persisted student profile control; query only opted-in profiles. Opt-in, reload and withdrawal tests pass. No existing student is silently opted in. |
| MU12 | High | `industry.js:recalculateDemandScores` and `skillIntelligenceService.js` role/skill signal queries: survey and district joins multiplied posting/opening totals. | Aggregate each signal before combining it. A real requirement with two surveys and two district-score records still produces one posting/three openings. |
| MU13 | High | `industry.js`: demand recalculation swallowed failures after a posting had already committed; deleted postings left stale nonzero demand. | Propagate failures; calculate inside the posting transaction; clear derived demand/count when no fresh matching posting remains. Failure propagation and create/delete integration tests pass. |
| MU14 | Medium | `skillIntelligenceService.js:getJobSkillMatch`: a real, supported skill far below the target could be labeled missing; low-confidence evidence above target could be labeled weak. | Separate no evidence, insufficient confidence, below target and matched categories. Phase 6 now preserves a weak category and unchanged job score when only confidence changes within the same category. |
| MU15 | Medium | `ai/provider.js:generateAI`: identical concurrent prompts made duplicate paid calls; generation limits were unbounded centrally. | Hash pending requests/configuration, share only in-flight work, bound pending count and validate text/token/temperature limits. No completed personal-answer cache is retained. Mock tests verify one request and input rejection. |
| MU16 | Medium | `pages/Student.jsx`: average recorded level was presented as skill confidence/readiness; a teaser claimed cryptographically signed credentials and displayed tracked skills as verified. | Use distinct metric formulas and evidence verification status; remove unsupported credential wording. Three web regressions pass. |
| MU17 | Medium | Roadmap metadata refresh changed `updated_at`, which the evidence engine interpreted as fresh student activity. The existing database trigger always rewrites that timestamp. | Add `activity_at`; carry the original activity across regenerated versions; update it only when learning state changes. Repeated recalculation preserves activity timestamps. |
| MU18 | Medium | `industry.js` publication accepted invalid numeric/text/skill inputs and silently assigned unrelated default roles/districts. | Validate bounds/types and require existing role/district selections; mirror district validation in the UI. Invalid publication leaves no new posting. |
| MU19 | Medium | `practiceAssessments.test.js` skipped server cleanup when a database cleanup query failed; the local launcher reported success before the API listened. Nested Windows test shells also failed during verification. | Cleanup in `finally`; launcher waits for HTTP readiness; isolated regression runner starts a ready API and invokes test files directly. Actual startup and full regression results are recorded. The original Windows native failure is retained, not reclassified as a passed run. |
| MU20 | High | `docker-compose.yml`: a second raw SQL/bootstrap path seeded demo accounts and could miss later migrations; production mode was not explicit; two configured AI providers were not forwarded. Web container builds also twice lost the Docker connection during transformation. | Use the API migration ledger explicitly before startup, set production mode and disable automatic migration, forward all provider settings, align model defaults, bind database/tool ports to loopback and make unused Mongo/Qdrant tools optional. Bound web build heap/workers; the next build succeeds. Compose validation, all three image builds and smoke checks pass. The daemon failures are recorded; their precise underlying host cause is not established. Existing volumes/data were not modified. |

### Weak-skill and priority trace

Proficiency is the freshness/strength-weighted mean of evidence that actually has a proficiency signal. Confidence is the weighted mean of confidence signals. Evidence strength is `1 - product(1 - sourceStrength * freshness)`. Freshness has a 180-day half-life and a 0.5 floor; it changes relative weights, while evidence strength reflects absolute support. Interview weakness contributes a confidence signal, not a new proficiency mark. Self-entered marks cannot claim server grading.

The roadmap formula, with confidence on a percentage scale, is:

```text
round(0.35*gap + 0.25*demand + 0.25*jobUrgency
      + 10*interviewWeakness + 0.05*(100-confidencePercent)
      - min(20, 0.2*priorLearningProgress))
```

The old Docker observation `0.54 → 0.50`, evidence `7 → 8`, priority `29 → 39` is mathematically possible, but its complete original inputs were not supplied. It is not treated as a production constant or a fully reproduced historical dataset. A controlled unit fixture (`gap=40`, `demand=10`, `jobUrgency=40`, progress 0) produces `round(28.8)=29` and `round(39)=39`: the interview term adds 10 and the confidence term adds 0.2. Nothing is hardcoded by skill name.

The fresh database fixture uses Git: confidence **0.85 → 0.68**, evidence **2 → 3**, proficiency/gap unchanged, job score **11 → 11**, priority **61 → 72**. Its exact persisted inputs are included in the `PHASE6_TRANSITION` line of `major-updates-final-tests.txt`: gap 50, demand 100, urgency 70 (`weak`), confidence 85 then 68, no prior learning progress. The raw sums are 60.75 and 71.6. This tests the actual formulas and category thresholds without forcing the historical Docker numbers.

## C. Files changed in this verification pass

The following 28 source, test, configuration and launcher files changed in this pass; the larger repository diff also contains preserved earlier work.

| File | Purpose |
|---|---|
| `apps/api/package.json` | Include calculation regressions in the existing unit-test command. |
| `apps/api/src/initDb.js` | Register three additive migrations. |
| `apps/api/src/sql/012_talent_visibility.sql` | Private-by-default discovery and consent indexes. |
| `apps/api/src/sql/013_roadmap_completion.sql` | Persist completion timestamps. |
| `apps/api/src/sql/014_roadmap_activity.sql` | Separate student activity from metadata refresh. |
| `apps/api/src/routes/college.js` | Scope participant/placement data; recognize real ownership column. |
| `apps/api/src/routes/industry.js` | Consent filter, validated publishing and reliable demand aggregation. |
| `apps/api/src/routes/roadmap.js` | Reuse active adaptive nodes, preserve progress, correct priority/source/response and refresh current data. |
| `apps/api/src/routes/student.js` | Truthful profile errors and persisted discovery preference. |
| `apps/api/src/services/roadmapStateService.js` | Central formula, persisted state merging and transactional mutations. |
| `apps/api/src/services/skillEvidenceService.js` | Evidence validation, deduplication, state filters and activity freshness. |
| `apps/api/src/services/skillIntelligenceService.js` | Correct market aggregation and job-match categories. |
| `apps/api/src/services/ai/provider.js` | Bounded validation and concurrent request deduplication. |
| `apps/api/src/tests/majorUpdates.test.js` | Twelve real database/API regression cases with disposable owners. |
| `apps/api/src/tests/evidenceCalculations.test.js` | Six deterministic formula/evidence regressions. |
| `apps/api/src/tests/phase6WeakSkill.test.js` | Assert unchanged proficiency/job score; record exact priority inputs. |
| `apps/api/src/tests/practiceAssessments.test.js` | Always close test resources after database failure. |
| `apps/api/src/tests/provider.test.js` | Concurrent deduplication and invalid-limit regression cases. |
| `apps/web/src/components/student/StudentProfile.jsx` | Student-controlled discovery choice. |
| `apps/web/src/pages/Student.jsx` | Accurate dashboard evidence/readiness labels and values. |
| `apps/web/src/pages/Industry.jsx` | Match server-side district validation. |
| `apps/web/src/lib/studentMetrics.js` | Separate recorded level, confidence, readiness and verified count. |
| `apps/web/src/tests/student-metrics.test.js` | Three metric distinction/empty-data tests. |
| `package.json` | Add the isolated regression command. |
| `scripts/run-regression.mjs` | Ready test API, no external AI spending, local-database guard and process cleanup. |
| `scripts/start-local.ps1` | Wait for a successful HTTP readiness probe before reporting startup. |
| `docker-compose.yml` | One migration source, explicit production settings and provider configuration. |
| `apps/web/Dockerfile` | Bound build heap and worker count; successful container build after earlier daemon failures. |

Recorded artifacts are the `docs/major-updates-*` files: baseline lint/tests/build/Phase 6, defect reproduction, focused tests, native-run failure, final lint/build/tests, Python tests/audit, production/full npm audits, live provider health, endpoint performance, Docker builds/smoke checks, startup, source inventory and this report. These are observations, not application inputs. No credentials are included in them.

## D. Executed checks

| Command/check | Actual result |
|---|---|
| Initial `npm run lint` | Passed; zero ESLint warnings/errors and API syntax checks passed. |
| Initial `npm test` | Failed with local services stopped: 62 passed, 12 failed. A failed fixture retained a listener; its cleanup defect was fixed. |
| Initial `npm run build` | Passed. |
| Baseline Phase 6 after starting PostgreSQL | Passed, while exposing null persisted priority and a different evidence count from archived activity. |
| Pre-fix `majorUpdates.test.js` | Five reproduced failures. Logged separately from the final result. |
| Final `npm run test:regression` | API **93 passed, 0 failed**; web **29 passed, 0 failed**. All `.test.js` files are included. External provider keys are replaced with unavailable placeholders only in the spawned test processes. |
| Python `unittest` discovery in `services/ai` and `services/rag_chatbot` | **3 + 2 passed, 0 failed**. |
| `npm run lint` | Passed after source changes. |
| `npm run build` | Passed; Vite build completed; API syntax passed. |
| `git -c core.safecrlf=false diff --check` | Passed. |
| `npm audit --omit=dev --json` | Zero reported production dependency vulnerabilities. |
| `npm audit --json` | Five high-severity development-tool findings remain; see MU23. |
| Virtual-environment `pip_audit` and `pip check` | No known vulnerabilities reported; no broken requirements. Audit tooling is supplied from the ignored `.local-runtime/audit-python` directory. |
| `provider:health` with 10-second provider deadlines | Five real calls: Groq 200, OpenRouter 200, Gemini 200; Mistral 429; NVIDIA 410. The command correctly exits nonzero. |
| Local endpoint profiling | Twelve endpoints, six sequential reads each: warm medians **13.3–133 ms**; roadmap median **133 ms**. Job-posting response **210,232 bytes**. Includes transfer and local demo data; not a load test or controlled before/after performance comparison. |
| `docker compose config --quiet` | Passed with validation-only environment values; no stack deployment or volume changes. |
| Docker builds/runtime smoke checks | All three current images build. API route modules load as uid 1000; FastAPI imports as uid 10001; nginx configuration test passes. Six HTTP checks through the temporary web container pass: four SPA fallback routes, proxied API health 200 and private API 401. The test container was removed. Two earlier web builds failed with daemon EOF and are retained separately. No browser rendering is inferred. |
| Local launcher readiness | Fresh server startup reached HTTP 200; a second normal launcher invocation exits 0 with existing listeners preserved. Recorded in `major-updates-startup-check.txt`. One audit output-capture shell retained a console handle after the service was ready; only that audit shell was closed, leaving the verified API running. |
| Type checking | Not configured: the application is JavaScript/JSX. No TypeScript pass is claimed. |
| Browser/Playwright end-to-end | Blocked: browser inventory reports `Local browser use is disabled in Work settings`; no configured Playwright suite. HTTP checks do not prove rendering or accessibility. |

Final runner counts intentionally exclude nested wrapper assertions: the API wrapper contains 23 additional assertions and the web-utils wrapper contains four, already represented by their file-level runner tests. Repeated focused/baseline runs are not added to the final test total. The initial Windows native exit and nested-shell failure remain in the record; the final isolated runner passes.

## E. Remaining issues and limits

| ID | Severity/status | Remaining work |
|---|---|---|
| MU21 | Medium / Partially Working | Mistral is rate-limited and the configured NVIDIA model returns 410. Supply usable quota/model configuration and rerun `npm --workspace apps/api run provider:health`. Groq/OpenRouter/Gemini are currently usable. Mock fallback success does not mean all providers are live. |
| MU22 | Medium / Blocked | Visual/responsive/keyboard/accessibility, reload rendering and actual microphone/speech capture need enabled browser access and a live voice participant. Enable local browser access in Work settings, launch the app, then exercise these flows. No simulated microphone result is claimed. |
| MU23 | Medium / Partially Working | Five high development findings affect braces → chokidar/micromatch/fast-glob → Tailwind 3. npm proposes Tailwind 4, a major CSS/build migration. No compatible patched braces version was offered by this audit. Production dependency audit is clean. The major design migration was not forced without browser coverage. |
| MU24 | Low / Blocked | Optional Streamlit/FAISS applications were not run because their runtimes are not installed in the application environment. The retrieval helper tests pass. Use a separate environment with `pip install -r services/rag_chatbot/requirements.txt` then `python -m streamlit run services/rag_chatbot/app.py`; for the studio use its own requirements and `app.py`. |

The database does not establish college enrollment; consented reviewer participants are not relabeled as enrolled students. Placement outcomes must be real owner-scoped records. Stateless JWT logout clears the client session but does not revoke a previously issued token immediately. Rate limiting remains per process. Existing client GET caches can retain reads for 30–60 seconds; local writes invalidate cached data, while another account's market changes appear on a fresh read/refresh rather than through server push. No large-cohort load test, full Compose deployment or production migration was executed. Optional Mongo/Qdrant services are not part of the core PostgreSQL workflow.

## F. Deployment readiness

Use the repository source as updated here. The single complete delivery archive is `SkillBridge-AI-Complete.zip`, placed beside the project folder, with its verification manifest inside. Future updates replace that same archive after validation. It includes this report and the current source/configuration/local data. Required configuration includes a unique 32+ character `JWT_SECRET`, PostgreSQL connection credentials/port, `CLIENT_ORIGIN`, and the provider keys/models actually used. Keep keys server-side. Current local PostgreSQL is on 5433; the existing Docker database on 5432 was not replaced. `.env` was not printed or committed.

Migrations 012–014 only add columns/indexes. They do not reset roadmaps, change existing proficiency or opt existing students into discovery. Apply through the migration ledger:

```powershell
npm ci
npm --workspace apps/api run db:init
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
npm run test:regression
npm run lint
npm run build
```

`test:regression` targets local non-production data only. For production, back up the database, set `NODE_ENV=production` and `AUTO_INIT_DB=false`, run the migration command as a release step, and start the API only after it succeeds. Production migration deliberately skips demo-demand/demo-user seeds. Existing deployments with earlier demo accounts need their owner to disable or rotate those credentials.

For a new Compose deployment, the raw `infra/postgres` bootstrap mounts have been removed so there is one migration path. After configuring secrets, build the API image, start PostgreSQL, run the API migration command against it, then start the application:

```text
docker compose build api web ai
docker compose up -d postgres
docker compose run --rm --no-deps api node apps/api/src/initDb.js
docker compose up -d api web ai
```

Use `--profile optional-tools` only when explicitly running Mongo/Qdrant tools. Never remove the existing PostgreSQL volume to apply these migrations. Previously distributed full ZIPs contain private local configuration/data; if such an archive was shared outside a trusted destination, rotate the included provider/database/JWT credentials. No actual secret values are reproduced here.

## G. Final statistics

- Eight major updates: **5 Verified Working**, **3 Partially Working**, **0 Not Implemented/Broken** as a whole; specific blocked checks are listed above.
- **24 tracked findings: 20 fixed, 4 remaining** (two partial and two blocked).
- **127 final automated tests: 127 passed, 0 failed, 0 skipped**: API 93 + web 29 + Python 5.
- Separately: **5 live provider probes, 3 successful and 2 failed**.
- 28 source/test/configuration/launcher files changed in this pass, plus recorded reports and check outputs.
- Separately: three successful image builds, three runtime/configuration smoke checks and six container HTTP checks; these are not added to the 127 test count.
- No claim of complete production readiness, verified live microphone behavior, or whole-project optimality is made.
