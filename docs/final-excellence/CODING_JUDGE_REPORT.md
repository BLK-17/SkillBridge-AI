# Coding Judge Architecture & Verification Report (V4.0)

## 1. Execution & Asynchronous Progress Architecture
- Untrusted student code **never executes inside the primary Express API process**.
- Submissions enter `CodingExecutionQueue` (`maxConcurrency: 2`, `maxQueueDepth: 64`) and spawn stripped-env isolated OS workers (`judgeWorker.js`, `py -3 -I`, `sqlSandbox.js`).
- **Asynchronous Execution & Progress (`POST /api/coding/submit` with `async: true` -> HTTP `202`):**
  - Persists an immediate `queued` row (`030_coding_v4_async_suites.sql`), emits SSE frames over `GET /api/coding/submissions/:id/stream`, and exposes polling over `GET /api/coding/submissions/:id/status`.
  - Workers emit real batch/case progress markers (`__SB_PROGRESS__:{...}` on stderr) parsed live into `executedCount`, `passedCount`, and `progressPct` (`0 -> 100`).
  - Database writes for stage/progress transitions are serialized (`enqueueDbUpdate`) and guarded (`WHERE ... AND status IN ('queued', 'processing', 'compiling', 'running')`) so intermediate updates can never overwrite terminal verdicts (`ff1f6fc`).
- **Modular Judge Worker Containers:** Added language-specific Dockerfiles ([`Dockerfile.python`](../../apps/judge/Dockerfile.python), [`Dockerfile.cpp`](../../apps/judge/Dockerfile.cpp), [`Dockerfile.java`](../../apps/judge/Dockerfile.java)) alongside [`apps/judge/Dockerfile`](../../apps/judge/Dockerfile) and hardened profiles in [`docker-compose.yml`](../../docker-compose.yml).

## 2. Starter-Code-Only Contract & Driver Stitching
- Student-facing starter templates in `problemSeed.js` contain **only function/class stubs and comments** (`// Write your code here`), never complete reference algorithms. Verified across all 10 canonical problems and `Reset Code` in live browser QA (`function twoSum(nums, target) { // Write your code here; return []; }`).
- Backend `stitchDriverCode()` combines function-style student submissions cleanly with trusted harness drivers without exposing `driverCode` or `referenceSolution` to students.

## 3. Live Verification Summary (`swarm/v4-integration` @ `ff1f6fc`)
- **Acceptance Suite (`codingJudgeAcceptance.test.js`):** **7 / 7 passed** (10 problems stub check, 16-language probes, CE/TLE/OLE/MLE/RE verdicts, concurrent worker isolation, anti-cheat `3/3` Run vs `3/30` Submit, `114`-case SSE & polling progress, oracle pre-publish gate).
- **Live Async `114`-Case JS Submit:** HTTP `202`, `347.34ms` total wall-clock (`61ms` worker execution), `114/114` passed, `executedCount=114`, `progressPct=100`, `runtimeVersion="Node.js v22.23.2"`.
- **Live Multi-Language Verdicts:** `Python 3.12.10` (`30/30`), `TypeScript 7.0.2` (`30/30`, `p50=209.9ms`, `p95=222.62ms`), `SQLite 3.49.1` (`15/15`), and honest `infrastructure_unavailable` for missing `gcc`/`g++`/`javac`.

See [`COMPILER_MATRIX.md`](./COMPILER_MATRIX.md) for the complete 16-language breakdown.
