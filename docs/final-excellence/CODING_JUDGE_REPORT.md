# Coding Judge Architecture & Verification Report (`AGENT-03`)

## 1. Execution Isolation Architecture
- Untrusted student code **never executes inside the primary Express API Node.js process**.
- Requests flow through [`CodingExecutionQueue`](../../apps/api/src/services/coding/executionQueue.js) (`maxConcurrency: 2`, `maxQueueDepth: 64`, backpressure `503`) to spawn isolated OS subprocesses:
  - **JavaScript / TypeScript:** Spawned `node --max-old-space-size=<limit>` running [`judgeWorker.js`](../../apps/api/src/services/coding/judgeWorker.js) with inner `vm.createContext(..., { codeGeneration: { strings: false, wasm: false } })` and stripped env (`PATH` only — zero `DB_*`, `JWT_SECRET`, or AI keys).
  - **Python 3:** Spawned `py -3 -I` / `python3 -I` isolated interpreter tracking peak heap via `tracemalloc` and stdout byte caps (`32 KB`).
  - **SQL:** [`sqlSandbox.js`](../../apps/api/src/services/coding/sqlSandbox.js) spawns an isolated `py -3 -I` subprocess creating an ephemeral `:memory:` SQLite database seeded per test case. Strict query guard allows only single `SELECT`/`WITH` statements and blocks `DROP`, `INSERT`, `ATTACH`, `PRAGMA`, or access to PostgreSQL.
  - **C / C++ / Java:** [`executeCompiledNativeOrJvm`](../../apps/api/src/services/coding/codeExecutor.js) compiles inside ephemeral `fs.mkdtempSync()` directories cleaned up unconditionally in `finally`.

## 2. All 7 Programming Languages — Honest Runtime Matrix
Probed via `GET /api/coding/languages` (`languageRegistry.js`):

| Language | Adapter Status | Host Availability (Observed) | Version Detected | Live Execution Tested |
|---|---|---|---|---|
| **Python** | Complete | **Available** | `Python 3` (`-I` isolated) | **YES** (`codingPlatform.test.js`) |
| **JavaScript** | Complete | **Available** | `Node.js v22.23.2` | **YES** (unit, E2E & live browser) |
| **TypeScript** | Complete | **Available** | `TypeScript 7.0.2` | **YES** (`p50=391.65ms` subprocess) |
| **SQL** | Complete | **Available** | `SQLite 3.49.1` (`:memory:`) | **YES** (`15/15` HTTP 201 + browser) |
| **C** | Complete adapter + starter code | **BLOCKED on Windows host** | `gcc` missing | **BLOCKED** — returns `infrastructure_unavailable` (never simulated) |
| **C++** | Complete adapter + starter code | **BLOCKED on Windows host** | `g++` missing | **BLOCKED** — returns `infrastructure_unavailable` (never simulated) |
| **Java** | Complete adapter + starter code | **BLOCKED on Windows host** | `javac`/`java` missing | **BLOCKED** — returns `infrastructure_unavailable` (never simulated) |

## 3. Verified Judge Verdicts
Tested deterministically in [`codingJudgeAcceptance.test.js`](../../apps/api/src/tests/codingJudgeAcceptance.test.js):
- `accepted`, `wrong_answer`, `compilation_error` (TS diagnostics, Python SyntaxError, missing entry function), `time_limit_exceeded`, `memory_limit_exceeded`, `output_limit_exceeded`, `runtime_error`, `infrastructure_unavailable`.
