# SkillBridge AI V3.0 — Shared Contracts & Ownership

## 1. Isolated Coding Judge & 7-Language Contract
- **Supported Language Slugs (`CANONICAL_LANGUAGE_SPECS`):**
  `javascript`, `typescript`, `python`, `sql`, `c`, `cpp`, `java`
- **Verdict Enum (`JUDGE_VERDICTS`):**
  `accepted`, `wrong_answer`, `compilation_error`, `runtime_error`, `time_limit_exceeded`, `memory_limit_exceeded`, `output_limit_exceeded`, `presentation_error`, `internal_judge_error`, `infrastructure_unavailable`, `queued`, `compiling`, `running`, `cancelled`
- **Confidentiality Contract:**
  - `POST /api/coding/run`: Runs public sample cases OR `customInput` only. Never touches hidden test cases. Never updates leaderboard or official scores.
  - `POST /api/coding/submit`: Enqueues into `CodingExecutionQueue`, evaluates public + mandatory hidden test cases in isolated worker subprocesses, returns `{ publicPassed, publicTotal, hiddenPassed, hiddenTotal, passedCount, totalCount, verdict, status, runtimeMs, memoryKb, weightedScore, problemVersion, testResults }` where hidden entries contain ONLY opaque `{ index, testCaseId, hidden: true, category, passed, verdict }` (zero `input`, `expected`, `actual`, or hidden error output). When `aggregateOnly` is true on a problem/contest, returns counts only (`hiddenTestsConfidential: true`).
  - `GET /api/coding/languages`: Returns capability matrix (`id`, `label`, `version`, `runtimeAvailable`, `executionMode`, `blockerReason`, `timeLimitMs`, `memoryLimitMb`).
  - **Admin Coding Routes (`/api/coding/admin/*`, `requireRole('admin')`):**
    - `GET /api/coding/admin/problems`
    - `POST /api/coding/admin/problems`
    - `PUT /api/coding/admin/problems/:slug`
    - `POST /api/coding/admin/problems/:slug/test-cases`
    - `DELETE /api/coding/admin/problems/:slug/test-cases/:id`
    - `POST /api/coding/admin/problems/:slug/validate-reference`
    - `POST /api/coding/admin/problems/:slug/publish`
    - `POST /api/coding/admin/problems/:slug/generate-tests`
    - `POST /api/coding/admin/problems/:slug/rejudge`
    - `GET /api/coding/admin/analytics`

## 2. AI Reliability Contract
- Validated live provider fallback models:
  - `gemini`: `['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']` (with `defaultModel: 'gemini-3.5-flash-lite'`)
  - `openrouter`: `['openrouter/free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'nvidia/nemotron-3.5-super-vl:free']`
- Circuit breaker state machine: `closed` -> `open` (cooldown) -> `half_open` (single recovery probe) -> `closed`.
- Bounded exponential backoff with jitter on transient `RATE_LIMIT` / `SERVER_ERROR` / `TIMEOUT`.
- Task routes include `coding_hint`, `coding_explain`, `test_generation`, and multilingual `language` awareness.
- `POST /api/ai/engine/coding-explain` exposes AI code walkthroughs/feedback with honest `503` unavailability when providers fail.
