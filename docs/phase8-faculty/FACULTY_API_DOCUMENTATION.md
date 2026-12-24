# Module 4 API Documentation — Faculty Review & Office Hours

## Authentication & Authorization

All endpoints require a valid JWT via `Authorization: Bearer <token>` (`authenticateToken` in `server.js`). Role enforcement is applied server-side via `requireRole(...)`.

- **Faculty authorization rule:** A faculty member (`faculty_profiles.college_user_id`) may access a student if and only if:
  1. An active row exists in `faculty_student_assignments (faculty_id, student_id, college_user_id, is_active = TRUE)`, **OR**
  2. An approved row exists in `college_enrollments (college_id = faculty.college_user_id, student_id, status = 'approved')`.
- Cross-college or unassigned access returns `403 Forbidden`. Unauthenticated requests return `401 Unauthorized`.

---

## 1. Faculty Portal API (`/api/faculty` — role: `faculty`)

| Method | Path | Purpose | Audit Entity |
| --- | --- | --- | --- |
| `GET` | `/api/faculty/me` | Preserved Phase 4 faculty profile endpoint | — |
| `GET` | `/api/faculty/status` | Preserved Phase 4 readiness endpoint (`moduleStatus: 'active_module_4'`) | — |
| `GET` | `/api/faculty/dashboard` | Live KPI counts and aggregated monthly mock-interview score trend (authorized students only) | — |
| `GET` | `/api/faculty/students` | Filtered, sorted, paginated directory (`search`, `skill`, `branch`, `cohort`, `readiness`, `reviewStatus`, `sort`, `page`, `limit`) | — |
| `GET` | `/api/faculty/students/:studentId` | Full student review snapshot: academic profile, verified/self-reported skills, resumes, GitHub, Coding Arena count, mock interviews, roadmap nodes, annotations, feedback, remediation tasks | — |
| `POST` | `/api/faculty/students/:studentId/feedback` | Create structured review (`category`, `rating` 1–5, `summary`, `strengths`, `weaknesses`, `recommendations`, `suggestedResources`, `priority`, `followUpDate`, `visibility`, `status`, `privateNotes`) | `faculty_feedback` (`CREATE`) |
| `GET` | `/api/faculty/annotations` | List annotations visible to faculty (`studentId`, `targetType`, `status`, `visibility`, `limit`, `offset`) | — |
| `POST` | `/api/faculty/annotations` | Create inline annotation on `resume`, `project`, `roadmap_node`, `assessment`, or `general` | `mentor_annotation` (`CREATE`) |
| `PATCH` | `/api/faculty/annotations/:id` | Edit own annotation only (non-author returns `403`) | `mentor_annotation` (`UPDATE`) |
| `PATCH` | `/api/faculty/annotations/:id/status` | Transition annotation status (`open`, `resolved`, `reopened`) | `mentor_annotation` (`UPDATE_STATUS`) |
| `POST` | `/api/faculty/remediation-tasks` | Assign deduplicated remediation task (`source_type: 'faculty_review'`); duplicate active task returns `409` | `remediation_task` (`CREATE`) |
| `GET` | `/api/faculty/remediation-tasks` | List authorized remediation tasks (`studentId`, `status`, `verificationStatus`, `sourceType`, `overdue`) | — |
| `PATCH` | `/api/faculty/remediation-tasks/:id` | Update task metadata or cancel (`status: 'cancelled'`); cannot bypass review to set `'completed'` | `remediation_task` (`UPDATE`) |
| `POST` | `/api/faculty/remediation-tasks/:id/review` | Review submitted evidence (`decision: 'approved' \| 'changes_requested'`, optional `facultyFeedback`) | `remediation_task` (`REVIEW`) |

---

## 2. Office Hours Scheduler API (`/api/office-hours`)

| Method | Path | Allowed Roles | Purpose | Audit Entity |
| --- | --- | --- | --- | --- |
| `GET` | `/api/office-hours/availability` | `faculty` | List faculty's own published/blocked slots (`includePast=true\|false`) | — |
| `POST` | `/api/office-hours/slots` | `faculty` | Publish future slot or blocked period (advisory lock blocks overlaps with `409`) | `office_hour_slot` (`CREATE`) |
| `PATCH` | `/api/office-hours/slots/:id` | `faculty` | Edit, block/unblock, resize capacity (`>= active_bookings`), or cancel slot (auto-cancels active bookings & notifies students) | `office_hour_slot` (`UPDATE`) |
| `GET` | `/api/office-hours/slots` | `student`, `faculty` | Students receive open, unblocked, future, college-scoped slots with `availableSeats`; faculty receive availability | — |
| `POST` | `/api/office-hours/bookings` | `student` | Concurrency-safe booking (`slotId`, `topic`, `notes`); returns `booking` with `calendarEvent.uid`; double-book/full/overlap/blocked/expired returns `409`, cross-college returns `403` | `office_hour_booking` (`CREATE`) |
| `GET` | `/api/office-hours/bookings` | `student`, `faculty` | Role-scoped bookings with `calendarEvent` metadata; `faculty_notes` visible to student only once `status === 'completed'` | — |
| `PATCH` | `/api/office-hours/bookings/:id/cancel` | `student`, `faculty` | Owner cancels booking; decrements `booked_count` and reopens `'full'` future slot | `office_hour_booking` (`CANCEL`) |
| `PATCH` | `/api/office-hours/bookings/:id/reschedule` | `student`, `faculty` | Deadlock-free atomic move to `newSlotId` (checks college scope, capacity, overlap; reopens old slot) | `office_hour_booking` (`RESCHEDULE`) |
| `PATCH` | `/api/office-hours/bookings/:id/complete` | `faculty` | Hosting faculty marks session `'completed'` with optional `facultyNotes` | `office_hour_booking` (`COMPLETE`) |

---

## 3. Student Mentoring & Action Queue API (`/api/students/me` — role: `student`)

Mounted ahead of `studentRouter` in `apps/api/src/server.js`:

| Method | Path | Purpose | Security Note |
| --- | --- | --- | --- |
| `GET` | `/api/students/me/faculty-feedback` | Returns `{ mentors, feedback, annotations }` for the authenticated student | Filters `visibility = 'published'` & `status = 'published'`; omits `private_notes` from SQL projection |
| `GET` | `/api/students/me/remediation-tasks` | Returns unified action queue (`tasks`, `roadmapRecommendations`, `placementPrepItems`, `counts`) | Student-owned records only |
| `GET` | `/api/students/me/action-queue` | Alias powering upgraded `TodayAction.jsx` | Student-owned records only |
| `POST` | `/api/students/me/remediation-tasks/:id/evidence` | Submits completion evidence (`{ evidence }`); sets `status='in_progress'`, `verification_status='pending_review'` for faculty tasks | Never auto-completes faculty tasks; wrong student returns `403` |

---

## Error Status Conventions

- `401` — Missing or invalid JWT.
- `403` — Role mismatch, cross-college access, non-author edit, or non-owner booking/task action.
- `404` — Entity does not exist.
- `409` — Duplicate remediation task, overlapping slot, full/blocked/expired/cancelled slot, concurrent booking loss, or invalid state transition.
- `422` — Request validation error (`ValidationError` from `errorHandler.js`).
