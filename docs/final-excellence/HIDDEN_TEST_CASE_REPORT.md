# Hidden Test Case System & Confidentiality Report (`AGENT-04`)

## 1. Private Storage & Confidentiality Boundaries
- **Database Separation (`029_coding_judge_and_test_suites.sql`):** All hidden test inputs, expected outputs, seeds, weights, and categories are stored exclusively in private PostgreSQL table `coding_problem_test_cases` (`is_hidden = TRUE`), while `coding_problems.test_cases` holds **only public sample cases**.
- **Public Problem Fetch (`GET /api/coding/problems/:slug`):** Strips `reference_solution` and hidden rows completely, returning only public `sampleTests` plus non-sensitive counts `{ publicCount, hiddenCount, totalCount }`.
- **Run Sample Workflow (`POST /api/coding/run`):** Executes **only** public sample tests (and optional student `customInput`). Never evaluates hidden cases and never persists submission points or alters leaderboards.
- **Submit Workflow (`POST /api/coding/submit`):** Evaluates all mandatory public + hidden test cases via `CodingExecutionQueue`, sanitizes output via `sanitizeResultForStudent()`, and returns ONLY opaque hidden test verdicts (`{ index, testCaseId, hidden: true, category, passed, verdict, weight }`) — zero hidden inputs, expected outputs, actual outputs, or SQL fixture rows. Supports `aggregateOnlyResults` flag to suppress per-case hidden items entirely.
- **Admin Role Guard (`requireRole('admin')`):** Every `/api/coding/admin/*` route rejects student/college/industry users with HTTP `403`.

## 2. Canonical Problem & Test Suite Inventory
- **8 Canonical Problems** across Arrays/Hashing, Stacks/Strings, Sorting/Intervals, System Design/Queues, Dynamic Programming, Binary Search, and 2 SQL relational challenges.
- **15 Test Cases per Problem (`3` public sample + `12` deterministic/seeded hidden = `120` total)** covering edge, empty, duplicate, negative, boundary, reverse-sorted, and stress inputs.
- **100% Oracle Verified:** Every problem's reference solution passes `15/15` test cases (`120/120` verified in `codingJudgeAcceptance.test.js`).
- **Pre-Publish & AI Synthesis Safety:** `publishAdminProblem()` blocks publishing unless `validateReferenceSolution()` passes 100% of mandatory cases. `generateAiAdversarialTestCases()` sends only inputs/constraints to AI and derives expected outputs strictly by executing the verified reference oracle in the isolated sandbox, staging results with `published = false` for admin review.
