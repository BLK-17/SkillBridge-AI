# Annotation & Remediation Guide — Module 4

## 1. Inline Document Annotations (`mentor_annotations`)

Faculty members can attach contextual annotations to any authorized student artifact:

- **Target types:** `resume`, `project` (GitHub portfolio/repo), `roadmap_node`, `assessment`, `general`.
- **Anchors:** `target_id` (artifact UUID or username), `section` (e.g., `Experience`, `API Layer`, node title), and structured `anchor_ref` JSONB.
- **Severity levels:** `info`, `suggestion`, `action_required`.
- **Visibility boundary:**
  - `published`: Returned to the student on `GET /api/students/me/faculty-feedback` and visible in `FacultyMentoringHub.jsx`. Triggers a non-blocking mentoring notification.
  - `private`: Visible **strictly** to the authoring faculty member. Never leaked to students or modifiable by other faculty.
- **Lifecycle:**
  - Created as `status = 'open'`, `resolved = FALSE`.
  - Editing content/severity/visibility is restricted strictly to `author_id`.
  - Status transitions (`open`, `resolved`, `reopened`) update `resolved`, `resolved_at`, and `resolved_by` atomically (with explicit PG casts).

## 2. Structured Faculty Feedback (`faculty_feedback`)

Faculty can publish structured reviews across 7 categories: `technical`, `resume`, `project`, `communication`, `interview`, `roadmap`, and `placement`.

- Optional `rating` (`1..5`), `strengths[]`, `weaknesses[]`, `recommendations[]`, `suggested_resources[]` (URL-validated to `http:` / `https:`), `priority` (`low`, `medium`, `high`, `critical`), and `follow_up_date`.
- **Private Faculty Notes isolation:** `private_notes` is stored in a dedicated column and explicitly **excluded** from the student SQL `SELECT` projection in `listStudentPublishedFeedback()`. Even when a review row is `published`, `private_notes` is never serialized to the student.

## 3. Remediation Tasks & Today's Action Queue (`remediation_tasks`)

Module 4 unifies faculty-assigned remediation tasks with AI mock-interview remediation, cohort drift alerts, roadmap milestones, and placement preparation items:

### Deduplication & Assignment
- Faculty assignments set `source_type = 'faculty_review'` and link optionally to an `annotation_id` (validated to belong to the same student).
- A deterministic SHA-256 `dedupe_key` (`faculty:<hash(studentId|title|targetType|targetId)>`) works with partial unique index `idx_remediation_tasks_student_dedupe` (`status IN ('pending', 'in_progress')`) to block duplicate active assignments with HTTP `409`.

### Evidence & Verification Workflow
1. Student submits completion evidence (commit URL, PR link, benchmark summary) via `POST /api/students/me/remediation-tasks/:id/evidence`.
2. For `faculty_review` tasks, the task transitions to `status = 'in_progress'` and `verification_status = 'pending_review'` — **it is never auto-marked `completed`**.
3. Faculty reviews the submitted evidence in `Faculty.jsx` (`Remediation` tab) and calls `POST /api/faculty/remediation-tasks/:id/review`:
   - `approved` → `status = 'completed'`, `verification_status = 'approved'`, `verified_by_id`, `verified_at`, `completed_at = NOW()`.
   - `changes_requested` → `status = 'in_progress'`, `verification_status = 'changes_requested'`, student notified with `faculty_feedback`.
4. Generic `PATCH /api/faculty/remediation-tasks/:id` explicitly rejects setting `status = 'completed'` directly so approval always flows through the audited review endpoint.

### Today's Action Integration (`TodayAction.jsx`)
- Fetches `GET /api/students/me/action-queue` and falls back cleanly to skill-gap recommendation if offline.
- Clearly labels each task source:
  - **Faculty Assigned** (`teal` badge)
  - **AI Remediation** (`amber` badge)
  - **Drift Alert** (`coral` badge)
  - **Roadmap Rec** (`slate` badge)
  - **Placement Prep** (`success` badge)
