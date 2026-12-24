# SkillBridge AI — Rubric Scoring Guide & Roadmap Remediation Loop

Implemented in `apps/api/src/services/interviewRubricService.js` and `apps/api/src/services/interviewRemediationService.js`, seeded in `interview_rubric_templates` (`version = 'v2'`).

## 1. Configurable Rubric Weights (Validated to Sum to 100%)

### Data Structures & Algorithms (`DSA`)

| Criterion Key | Label | Weight | Anchoring / Notes |
| :--- | :--- | :---: | :--- |
| `problem_understanding` | Problem Understanding | 10% | Constraints, inputs/outputs, structure |
| `correctness` | Correctness | 30% | **Anchored to isolated Coding Arena judge pass ratio when a `coding_submissions` row is attached** (overrides inflated AI scores) |
| `time_complexity` | Time Complexity | 20% | Big-O runtime derivation & efficiency |
| `space_complexity` | Space Complexity | 10% | Auxiliary memory analysis |
| `code_efficiency` | Code Efficiency | 20% | Modularity, clarity, idiomatic data structures |
| `edge_cases` | Edge Cases | 10% | Boundary/null/empty/duplicate coverage (reflects judge pass ratio) |

### System Design (`System Design`)

| Criterion Key | Label | Weight | Focus |
| :--- | :--- | :---: | :--- |
| `requirement_understanding` | Requirement Understanding | 15% | Functional/non-functional SLOs, QPS/storage estimates |
| `architecture_design` | Architecture Design | 20% | Component boundaries, data flow, failure isolation |
| `scalability` | Scalability | 20% | Sharding, caching, queues, load balancing |
| `database_api_design` | Database & API Design | 15% | Schema modeling, indexing, contracts, idempotency |
| `architectural_tradeoffs` | Architectural Tradeoffs | 20% | Consistency vs availability, latency, cost, complexity |
| `communication` | Communication | 10% | Clear structured walkthrough and mitigations |

### Behavioral (`Behavioral`)

| Criterion Key | Label | Weight | Focus |
| :--- | :--- | :---: | :--- |
| `relevance` | Relevance | 20% | Concrete personal example addressing the prompt |
| `communication_clarity` | Communication Clarity | 25% | Concise, unambiguous explanation |
| `structured_response` | Structured Response | 20% | STAR structure (Situation, Task, Action, Result) |
| `problem_solving` | Problem Solving & Ownership | 20% | Initiative, judgment, measurable outcome |
| `professionalism` | Professionalism | 15% | Collaboration, empathy, accountability, adaptability |

Admins may adjust weights via `PUT /api/interviews/rubrics/:id`. `validateRubricCriteria()` enforces unique keys, positive weights `(0, 100]`, and total sum `100 ± 0.01` (`422` otherwise).

---

## 2. Weighted Scoring Formula

For each criterion \(i\) with weight \(w_i\) and validated score \(s_i \in [0, 100]\):

\[\text{weightedContribution}_i = \operatorname{round}_2\!\left(\frac{s_i \cdot w_i}{100}\right), \qquad \text{overallScore} = \operatorname{round}\!\left(\operatorname{clamp}_{[0,100]}\!\left(\sum_i \text{weightedContribution}_i\right)\right)\]

Session-level rollups stored on `interview_sessions`:
- `dsa_score` (for `DSA` sessions)
- `system_design_score` (for `System Design` sessions)
- `code_efficiency_score` (when `code_efficiency` criterion exists)
- `tradeoff_score` (when `architectural_tradeoffs` criterion exists)
- `communication_score` (`communication_clarity`, `communication`, or `structured_response`)

---

## 3. Verification Provenance & Fallback Rules

- **AI-Assisted vs Proctored:** Every rubric session records `assessment_verification_level = 'ai_assisted'` and `is_proctored = FALSE` with an explicit disclaimer stating it is not formally proctored or human-certified.
- **Fallback Safety:** When `generateAI` throws (timeout, rate limit, provider outage) or returns invalid/empty JSON, `interviewQuestionBankService.js` switches to deterministic non-duplicate fallback questions and heuristic keyword/judge scoring clearly tagged `generationSource = 'fallback'`.

---

## 4. Direct Roadmap Remediation Loop

When a finalized session has **at least 1 submitted answer** (`responseRows.length > 0`), `generateRemediationTasksFromInterview()` evaluates each criterion against `thresholdPct` (default **`60%`**):

| Criterion Score | Assigned Priority | Action |
| :---: | :---: | :--- |
| `< 35%` | `critical` | Creates 60-min exercise in `remediation_tasks` |
| `35% – 49%` | `high` | Creates 60-min exercise in `remediation_tasks` |
| `50% – 59%` | `medium` | Creates 60-min exercise in `remediation_tasks` |
| `>= 60%` | — | No remediation created |

Deduplication & integrity:
- Up to 4 weakest criteria per session are mapped to existing `skills` and the student's matching `roadmap_nodes`.
- Deterministic `dedupe_key = 'mock_interview:<criterion_key>'` plus partial unique index `idx_remediation_tasks_student_dedupe` guarantee zero duplicate active (`pending` / `in_progress`) tasks across retries or repeat interviews.
- Tasks are never auto-completed; `completed_at` is set only when the student explicitly marks the exercise `completed`.
- Timed-out sessions with `0` answers skip remediation generation so absent evidence never creates bogus weakness tasks.
