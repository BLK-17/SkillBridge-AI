# SkillBridge AI V4.0 — Performance Measurement Report

## 1. Measured Local API, DB & Coding Judge Metrics (`http://127.0.0.1:4000`)
Measured live on `swarm/v4-integration` against embedded PostgreSQL 18.4:

| Workload | Iterations / Suite | OK | p50 (ms) | p95 (ms) | p99 (ms) | Observation |
|---|---:|---:|---:|---:|---:|---|
| `GET /api/health` | 30 | 30 | `14.76` | `17.69` | `57.42` | Well below `500 ms` non-AI p95 target |
| Indexed `coding_problem_test_cases` SQL query | 25 | 25 | `1.30` | `3.19` | `69.07` | Cold JIT outlier on p99; p95 `3.19 ms` |
| `POST /api/coding/submit` (TypeScript, 30 cases) | 5 | 5 | `209.90` | `222.62` | `222.62` | Spawned `node` worker per submission |
| `POST /api/coding/submit` (`async: true`, JS 114 cases) | 1 (`114` cases) | 1 | `347.34` (wall) | — | — | Worker runtime `61 ms`, HTTP `202` queued |
| `POST /api/coding/submit` (Python 30 cases) | 1 (`30` cases) | 1 | `535.30` | — | — | Isolated `py -3 -I` subprocess |
| `POST /api/coding/submit` (SQLite `:memory:` 15 cases) | 1 (`15` cases) | 1 | `442.80` | — | — | Ephemeral per-case DB isolation |

## 2. Frontend Bundle & Unverified Client Vitals
- **Vite Production Build (`npm run build`):** Succeeded in `5.07s` (`CodingArena` `29.82 kB`, `Admin` `16.34 kB`, `react-vendor` `227.74 kB`, `ui-vendor` `45.31 kB`).
- **Unverified Web Vitals:** Numeric Lighthouse performance/accessibility scores and `LCP`/`INP`/`CLS` metrics were not measured locally (`UNVERIFIED`).
