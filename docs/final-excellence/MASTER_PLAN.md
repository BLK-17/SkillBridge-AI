# SkillBridge AI V3.0 — Master Execution Plan

- **Base State:** `main` (`e51d34d`, PR #1 merged cleanly from `0b0565e`, CI green `50275374248`)
- **Target Branch:** `swarm/v3-integration` (isolated Git worktree off `e51d34d`)
- **Execution Mode:** Credit-aware Master Orchestrator across 4 isolated V3 Git worktrees (`swarm/v3-ai`, `swarm/v3-judge`, `swarm/v3-ui`, `swarm/v3-integration`) preserving all existing implementations, security controls, and owner-managed CI/dependency manifests.
- **V3 Priority Execution Waves:**
  1. **Wave V3-0:** Host/compiler discovery, system memory audit (~938 MB free RAM), V3 contracts & file ownership registry.
  2. **Wave V3-1 (Parallel):**
     - `swarm/v3-ai` (`AGENT-01`): Live Gemini 3.5 & OpenRouter auto-router defaults, circuit-breaker `closed/open/half_open` state machine, transient backoff retries, `coding_hint`/`coding_explain`/`test_generation` routes, `render.yaml`/`docker-compose.yml` alignment.
     - `swarm/v3-judge` (`AGENT-03`, `AGENT-04`): Process-isolated child workers (`judgeWorker.js`), `CodingExecutionQueue`, SQL `:memory:` sandbox (`sqlSandbox.js`), 7-language capability registry, migration `029_coding_judge_and_test_suites.sql` separating private hidden test cases from public samples, 8 problems x 15 validated test cases (`120` total), admin problem/test CRUD, pre-publish reference validation, AI oracle-verified test generation, 20-point acceptance tests.
     - `swarm/v3-ui` (`AGENT-02`, `AGENT-05`, `AGENT-12`, `AGENT-13`): Upgraded 7-language `CodeEditorPane` (line numbers, bracket indicator, find/replace, light/dark, font sizes, autosave, fullscreen, custom input console), confidential verdict summary in `CodingArena`, `AdminCodingManager` inside `Admin.jsx`, 4-locale coding UI translations (`en`, `te`, `hi`, `mr`).
  3. **Wave V3-2:** Incremental integration into `swarm/v3-integration`, migration `029` idempotency check, full ephemeral PostgreSQL regression (`383/383`), real latency benchmark (`p50/p95/p99`), live desktop/tablet/mobile (`360px`/`768px`/`1440px`) browser QA + fixes (`7f3d240`), and final evidence reports.
