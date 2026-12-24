# Module 5 API Documentation — Cohort Readiness & Skill Drift Alerts

All endpoints require `Authorization: Bearer <token>` and enforce strict server-side role checks and college isolation.

## 1. College Admin API (`/api/college/me` — role: `college`)

Mounted ahead of `collegeRouter` in `apps/api/src/server.js`.

| Method | Path | Purpose | Audit Entity |
| --- | --- | --- | --- |
| `GET` | `/api/college/me/cohort-readiness` | Overview KPIs, cohort matrix, skill coverage heatmap, role readiness, emerging skills, upcoming drives, recent alerts, and `dataFreshness` disclosure. Query filters: `branch`, `cohortYear`, `targetRole`, `driveId`, `severity`, `masteryThreshold`. | — |
| `GET` | `/api/college/me/cohort-readiness/:cohortId` | Single cohort drill-down with per-skill evidence counts and gap student IDs (college-isolated). | — |
| `GET` | `/api/college/me/skill-coverage` | Normalized skill coverage, highest-demand skills, lowest-coverage core skills, and emerging skills. | — |
| `GET` | `/api/college/me/role-readiness` | Aggregated role-level verified readiness and upcoming placement drives. | — |
| `GET` | `/api/college/me/drift-alerts` | List persisted `cohort_drift_alerts` (`severity`, `status`, `branch`, `targetRole`). | — |
| `GET` | `/api/college/me/drift-alerts/:id` | Single drift alert plus immutable `history` from `cohort_drift_alert_history`. | — |
| `PATCH` | `/api/college/me/drift-alerts/:id/acknowledge` | Acknowledge alert, optionally add `note` and assign college faculty `assignedTo`. | `cohort_drift_alert` (`ACKNOWLEDGE`) |
| `PATCH` | `/api/college/me/drift-alerts/:id/resolve` | Mark alert resolved with optional `note`; future audits reopen it if the gap persists. | `cohort_drift_alert` (`RESOLVE`) |
| `GET` | `/api/college/me/interventions` | List college `curriculum_interventions` (`status`, `approvalStatus`). | — |
| `POST` | `/api/college/me/interventions` | Create intervention linked to cohort/skill/drift alert (`approval_status = 'pending'`). | `curriculum_intervention` (`CREATE`) |
| `PATCH` | `/api/college/me/interventions/:id` | Approve, reject, edit, schedule, or complete intervention (`completionEvidence` required for `'completed'`, else `422`). | `curriculum_intervention` (`UPDATE`) |
| `POST` | `/api/college/me/interventions/:id/assign` | Assign intervention to same-college faculty (`facultyUserId`); when `createRemediationTasks: true`, creates deduplicated `drift_alert` remediation tasks for gap students. | `curriculum_intervention` (`ASSIGN`) |
| `GET` | `/api/college/me/faculty-mentors` | List active faculty mentors linked to the college for assignment selectors. | — |
| `POST` | `/api/college/me/cohort-audits` | Rate-limited (`10/min`) cohort audit trigger. Enqueues on BullMQ `cohort-analytics` (`202`) when `QUEUE_BACKEND=bullmq` and `!forceRun` (deduplicated via `idempotency_key`), or executes synchronously (`200`). | `cohort_audit_run` (`RUN_AUDIT`) |
| `GET` | `/api/college/me/cohort-audits` | List historical `cohort_audit_runs` for the college. | — |
| `GET` | `/api/college/me/cohort-audits/:id` | Fetch single audit run record (college-isolated). | — |

## 2. Faculty Integration (`/api/faculty` — role: `faculty`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/faculty/drift-alerts` | Lists drift alerts assigned to the faculty member or scoped to their linked college. |
| `GET` | `/api/faculty/interventions` | Lists interventions owned by the faculty member or scoped to their linked college. |
| `PATCH` | `/api/faculty/interventions/:id` | Same-college faculty can accept/activate/update/complete assigned interventions (`completionEvidence` required to mark `'completed'`). Cross-college returns `403`. |

## 3. Student Isolation (`/api/students/me` — role: `student`)

| Method | Path | Purpose | Privacy Guarantee |
| --- | --- | --- | --- |
| `GET` | `/api/students/me/skill-gaps` | Student's own skill gaps vs target role requirements (`verified_mastery`, `below_threshold`, `insufficient_evidence`), `verificationLevel`, `selfReportedLevel`, and recommended action. | Zero peer records, names, IDs, or private cohort analytics returned. |
| `GET` | `/api/students/me/learning-recommendations` | Filtered personalized recommendations plus active `remediation_tasks`. | Student-owned records only. |
