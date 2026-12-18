# SkillBridge AI V3.0 — Performance Measurement Report (`AGENT-14`)

## 1. Real Local Benchmark Measurements (`http://127.0.0.1:4000` + PostgreSQL 18.4)
Measured directly against running local Express 5 API + embedded PostgreSQL 18.4 (`.local-runtime`):

| Workload | Iterations | OK Count | p50 (ms) | p95 (ms) | p99 (ms) | Target / Observation |
|---|---:|---:|---:|---:|---:|---|
| `GET /api/health` | 25 | 25 | `14.65` | `16.95` | `17.05` | Well below 500 ms target |
| `GET /api/coding/languages` | 25 | 25 | `14.99` | `17.68` | `470.67` | Cached after cold compiler probe |
| `GET /api/coding/problems` | 20 | 20 | `122.11` | `466.41` | `466.41` | Below 500 ms non-AI p95 target |
| `DB Indexed Problem Query` | 25 | 25 | `1.19` | `2.27` | `4.54` | Uses `coding_problems` index |
| `POST /api/coding/run` (TypeScript subprocess) | 5 | 5 | `391.65` | `433.89` | `433.89` | Isolated `node` child worker per run |
| `POST /api/coding/submit` (SQLite `:memory:` 15 cases) | 1 | 1 | — | — | `~445` | `PUBLIC 3/3`, `HIDDEN 12/12`, `26 KB` |

## 2. Queue & Frontend Bundle Status
- **Coding Judge Queue:** `maxConcurrency: 2`, `activeCount: 0`, `queuedCount: 0`, `totalEnqueued: 6`, `totalCompleted: 6`, `totalFailed: 0`.
- **Vite Production Build:** Code-split per route (`Admin` `15.37 kB`, `CodingArena` `21.03 kB`, `react-vendor` `227.74 kB`, `ui-vendor` `44.97 kB`, built cleanly in `2.24s`).
- **Unverified Client Metrics:** Lighthouse numeric scores, LCP, INP, and CLS values remain **UNVERIFIED** (no Chromium Lighthouse CLI audit run).
