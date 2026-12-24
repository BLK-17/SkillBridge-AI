# SkillBridge AI — Module 2 Interview API Documentation

All endpoints under `/api/interviews` and `/api/interview-analytics` require JWT authentication. Operational errors follow `{ error: { message, code, details? } }`.

---

## 1. Configuration, Rubrics & Coding Problem Preview (`/api/interviews`)

Router: `apps/api/src/routes/interviewEngine.js`

| Method | Path | Role | Purpose / Validation | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/interviews/config` | Any authenticated | Returns 3 interview modes (`DSA`, `System Design`, `Behavioral`) with topics/guidance, merged `roles` (11 standard + DB `job_roles`), `difficulties`, `durationsMinutes` (`[15,30,45,60]`), `questionCounts` (`[3..7]`), `experienceLevels`, `supportedLanguages`, `remediationThresholdPct` (`60`), and active DB `rubrics`. | `200` |
| `GET` | `/api/interviews/rubrics` | Any authenticated | Lists active rubric templates (optional `?type=DSA\|System Design\|Behavioral`). | `200` |
| `PUT` | `/api/interviews/rubrics/:id` | `admin` | Updates `criteria` (validated unique keys, positive weights summing strictly to `100`) and optional `isActive`. Logs audit event. | `200`, `403`, `404`, `422` |
| `GET` | `/api/interviews/coding-problems` | `student` | Lists published Arena coding problems filtered by `?difficulty=` / `?topic=` (metadata only — never hidden tests). | `200` |

---

## 2. Timed Structured Interview Lifecycle (`/api/interviews/sessions`)

Role: `student`. All session lookups scope strictly to `user_id = req.user.userId` (cross-student requests return `404`).

| Method | Path | Request / Behavior | Response / Errors |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/interviews/sessions` | Optional `?status=`, `?mode=`, `?limit=` (`1..100`). Returns summary rows including category scores and `answers_count`. | `200 { sessions }` |
| `POST` | `/api/interviews/sessions` | `{ mode/interviewType, targetRole, difficulty, experienceLevel, experienceContext, durationMinutes, questionCount (1..7), preferredLanguage, topic?, codingProblemSlug? }`. Creates session with server-authoritative `expires_at = NOW() + make_interval(mins => durationMinutes)`, `assessment_verification_level = 'ai_assisted'`, `is_proctored = FALSE`. DSA links a published `coding_problems` row (public tests only). | `201 { session, timer, rubricTemplate, codingProblem, currentQuestion, questions, responses }` |
| `GET` | `/api/interviews/sessions/:sessionId` | Returns full session, synchronized `timer` (`serverNow`, `startedAt`, `expiresAt`, `remainingSeconds`, `isExpired`), rubric template, sanitized coding problem, questions, responses, and linked remediation tasks. | `200`, `404`, `422` |
| `POST` | `/api/interviews/sessions/:sessionId/code/run` | Delegates strictly to existing `runOrSubmitCode(..., { submit: false })` isolated Coding Arena judge. Rejects expired sessions (`409 INTERVIEW_TIME_EXPIRED`). | `200`, `404`, `409` |
| `POST` | `/api/interviews/sessions/:sessionId/code/submit` | Delegates strictly to existing `runOrSubmitCode(..., { submit: true })` isolated Coding Arena judge. Rejects expired sessions. | `201`, `404`, `409` |
| `POST` | `/api/interviews/sessions/:sessionId/answer` | `{ questionId, answerText, codeSubmission?, codeLanguage?, codingSubmissionId?, timeComplexity?, spaceComplexity? }`. Checks idempotent replay (`alreadySaved: true` on identical text, `409 ANSWER_CONFLICT` on mismatch), enforces server timer (`409 INTERVIEW_TIME_EXPIRED`), fetches trusted `coding_submissions` row scoped to student, evaluates rubric with AI + fallback, inserts response & adaptive follow-up inside a `FOR UPDATE` transaction. | `200 { alreadySaved, response, rubricScorecard, evaluation, nextQuestion, isReadyForFinalize, progressPct }`, `404`, `409`, `422` |
| `POST` | `/api/interviews/sessions/:sessionId/finalize` | Optional `{ reason: 'TIME_LIMIT', remediationThresholdPct }`. Idempotent transactional finalization: aggregates rubric breakdown & category rollups, sets `assessment_verification_level = 'ai_assisted'` & `is_proctored = FALSE`, generates deduplicated 60-min `remediation_tasks` (only when `responses.length > 0`), refreshes adaptive roadmap via savepoint, logs audit, dispatches non-blocking in-app notification (`category = 'interviews'`). | `200 { alreadyCompleted, report, remediation, remediationTasks }`, `404`, `409` |

---

## 3. Remediation Queue & Analytics

| Method | Path | Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/interviews/remediation-tasks` | `student` | Lists student's remediation tasks (filters: `status`, `sourceType`, `sessionId`) joined with `skills` and `roadmap_nodes`. |
| `PATCH` | `/api/interviews/remediation-tasks/:taskId` | `student` | Updates task `status` (`pending`, `in_progress`, `completed`, `dismissed`); sets `completed_at = NOW()` only on explicit `'completed'`. |
| `GET` | `/api/interviews/analytics` | `student` | Returns enriched analytics summary (category averages, rubric criterion averages, completion & remediation rates, strengths/weaknesses, trends). |
| `GET` | `/api/interview-analytics/summary` | `student` | Preserved endpoint upgraded with the same enriched analytics payload. |
| `GET` | `/api/interview-analytics/sessions/:sessionId/report` | `student` | Generates downloadable `%PDF-1.4` report including verification notice, weighted rubric scorecard, transcript/complexity notes, and linked remediation tasks. |

---

## 4. Preserved Classic Endpoints (`/api/ai/mock-interview/*`)

All existing classic endpoints (`POST /start`, `POST /answer`, `POST /end`, `POST /evaluate`, `GET /session/:id/live`, `GET /session/:id`, `GET /history`) remain intact and contract-compatible (`shared/interviewContract.mjs`). `POST /evaluate` now additionally invokes the remediation savepoint so classic sessions feed the shared `remediation_tasks` queue safely.
