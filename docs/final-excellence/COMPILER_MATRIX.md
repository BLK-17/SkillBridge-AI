# SkillBridge AI V4.0 — 16-Language Compiler & Runtime Capability Matrix

All languages are dynamically probed via `GET /api/coding/languages` (`languageRegistry.js`) and `GET /api/coding/workers/health`. Unavailable compilers or unsafe uncontainerized extended runtimes return `infrastructure_unavailable` — execution is never simulated.

## Core Languages (Initial 7 Targets)

| Language | ID | Compiler / Runtime | Container Worker Image | Windows Host Status | Live Judge Verified | Notes |
|---|---|---|---|---|---|---|
| **Python** | `python` | `py -3 -I` (`Python 3.12.10`) | `apps/judge/Dockerfile.python` | **AVAILABLE** | **YES** (`30/30` in `535.3ms`) | Isolated `-I` mode, `tracemalloc` memory |
| **JavaScript** | `javascript` | `Node.js v22.23.2` (`judgeWorker.js` + `node:vm`) | `apps/judge/Dockerfile` | **AVAILABLE** | **YES** (`114/114` async in `347.3ms`) | Stripped env, `eval`/`process` blocked |
| **TypeScript** | `typescript` | `TypeScript 7.0.2` + `Node.js v22.23.2` | `apps/judge/Dockerfile` | **AVAILABLE** | **YES** (`30/30`, `p50=209.9ms`, `p95=222.62ms`) | Transpiled & run inside isolated worker |
| **SQL** | `sql` | `SQLite 3.49.1` (`:memory:` via `py -3 -I`) | `apps/judge/Dockerfile.python` | **AVAILABLE** | **YES** (`15/15` in `442.8ms`) | Ephemeral DB per case, `SELECT`/`WITH` only |
| **C** | `c` | `gcc` (`C17`) + `stitchDriverCode` | `apps/judge/Dockerfile.cpp` | **BLOCKED** (`gcc` absent) | **BLOCKED** on host (`infrastructure_unavailable`) | Requires Docker/Linux worker profile |
| **C++** | `cpp` | `g++` (`C++20`) + `stitchDriverCode` | `apps/judge/Dockerfile.cpp` | **BLOCKED** (`g++` absent) | **BLOCKED** on host (`infrastructure_unavailable`) | Requires Docker/Linux worker profile |
| **Java** | `java` | `javac` / `java` (`OpenJDK 17`) + `stitchDriverCode` | `apps/judge/Dockerfile.java` | **BLOCKED** (`javac`/`java` absent) | **BLOCKED** on host (`infrastructure_unavailable`) | Requires Docker/Linux worker profile |

## Extended Languages (Container-Isolation Gated)

Per Section 9 isolation rules, extended runtimes (`csharp`, `go`, `rust`, `kotlin`, `ruby`, `php`, `swift`, `r`, `bash`) require BOTH compiler presence AND `SKILLBRIDGE_ISOLATED_CONTAINER=true` inside a hardened container (`read_only: true`, `network_mode: none`, `no-new-privileges`). On this Windows host they report `Unavailable` / `Container-only` cleanly.

## Local Docker Build Blockers

`com.docker.service` is `Stopped` on this host (`~1,016 MB` free physical RAM of `11,955 MB` total), so live Docker image builds for `apps/judge/Dockerfile.{python,cpp,java}` were not executed locally and require a CI runner or higher-memory Linux host.
