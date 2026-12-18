# Invisible Private Evaluation System & Confidentiality Report (V4.0)

## 1. Zero-Disclosure Confidentiality Guarantees
- **Internal Storage Separation:** Public samples (`is_hidden = FALSE`) and private evaluation suites (`is_hidden = TRUE`) live in PostgreSQL `coding_problem_test_cases`. `coding_problems.test_cases` stores public samples only.
- **Zero Private Labels in Student API & UI:** V4 removed `"Hidden Test Cases"`, lock icons identifying private cases, separate public vs hidden breakdowns, private case inputs, expected outputs, actual outputs, and reference solutions from all student responses (`sanitizeResultForStudent()`, `GET /api/coding/problems/:slug`, `GET /api/coding/submissions*`) and UI components (`CodingArena.jsx`).
- **Aggregate Student Display:** During `Submit` and in submission history, students see only overall progress & aggregate metrics: `Testcases Passed: X/N` and `Y/N Testcases Executed` (e.g., `0/30` or `114/114`).
- **Run vs Submit Isolation:** `POST /api/coding/run` executes **only** public sample tests (or custom input) and never evaluates private cases or alters leaderboards.

## 2. Canonical Problem & Evaluation Suite Inventory (`294` PG Cases)
Verified directly against PostgreSQL 18.4 (`coding_problems` & `coding_problem_test_cases`):

| # | Problem Slug | Languages | Public Samples | Total Evaluation Cases |
|---|---|---:|---:|---:|
| 1 | `two-sum-indices` | 6 | 3 | **30** |
| 2 | `valid-parentheses-stack` | 6 | 3 | **30** |
| 3 | `merge-overlapping-intervals` | 6 | 3 | **30** |
| 4 | `sliding-window-rate-limiter` | 6 | 3 | **114** |
| 5 | `coin-change-min-ways` | 6 | 3 | **15** |
| 6 | `binary-search-rotated` | 6 | 3 | **15** |
| 7 | `subarray-sum-equals-k` | 6 | 3 | **15** |
| 8 | `graph-shortest-path-bfs` | 6 | 3 | **15** |
| 9 | `sql-department-top-earners` | 1 (`sql`) | 3 | **15** |
| 10 | `sql-student-placement-funnel` | 1 (`sql`) | 3 | **15** |
| **Total** | **10 Problems** | **Up to 6 + SQL** | **30 Public** | **294 Total (`264` Private)** |

## 3. Admin Management & Bulk Suite Authoring
- `POST /api/coding/admin/problems/:slug/bulk-test-cases` supports importing up to 250 cases per request for authorized administrators.
- Student accounts receive HTTP `403` on all `/api/coding/admin/*` and `/api/coding/workers/health` endpoints (verified live and in automated tests).
