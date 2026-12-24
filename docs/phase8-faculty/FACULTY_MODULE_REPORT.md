# Module 4 Report — Faculty Review & Office Hours

## Phase 8 | SIH26134 | SkillBridge AI

### Executive Summary

Module 4 delivers a complete, production-structured **Faculty Review & Office Hours** system integrated directly into the existing SkillBridge AI React 19 + Express 5 + PostgreSQL 18.7 + Redis/BullMQ architecture. Existing Phase 4 faculty foundation routes (`GET /api/faculty/me`, `GET /api/faculty/status`), prior modules (Placement Drives, AI Mock Interviews & Rubrics, Recruiter Shortlist & Evidence Packets), and student workspace flows are fully preserved.

### What Was Delivered

1. **Additive, Idempotent Migration (`044_faculty_reviews_annotations_and_office_hours.sql`)**
   - Extended `mentor_annotations` (`college_user_id`, `section`, `suggested_correction`, `skill_id`, `visibility`, `status`, index `idx_mentor_annotations_college_status`).
   - Added `faculty_feedback` (7 structured categories, rating `1..5`, strengths/weaknesses/recommendations/resources JSONB, priority, follow-up date, `visibility`, `status`, isolated `private_notes`, `updated_at` trigger).
   - Added `faculty_student_assignments` (`UNIQUE(faculty_id, student_id)`, college scoping, `is_active`, `updated_at` trigger).
   - Extended `remediation_tasks` (`college_user_id`, `annotation_id`, `target_type`, `target_id`, `completion_evidence`, `evidence_submitted_at`, `verification_status`, `verified_by_id`, `verified_at`, expanded `status` constraint with `'cancelled'`).
   - Extended `office_hour_slots` (`timezone`, `is_blocked`, `recurrence_rule`, `booked_count >= 0`) and `office_hour_bookings` (`college_user_id`, `starts_at`, `ends_at`, `reschedule_requested_slot_id`, `cancellation_reason`, `cancelled_at`, `calendar_event_uid`, partial index `idx_office_hour_bookings_slot_active`).
   - Applied cleanly and idempotently to both `skillbridge_test` and `skillbridge` (`90` tables, `43` migrations, `3` users in each DB).

2. **Backend Services**
   - [facultyReviewService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/facultyReviewService.js): College/assignment authorization (`assertFacultyAccessToStudent`), live dashboard KPIs and real interview score trends (`getFacultyDashboardSummary`), filtered/paginated assigned student directory (`listAssignedStudents`), student review detail reusing `buildCandidateEvidenceProfile` (with academic fields and skill verification provenance), annotation lifecycle (`open`/`resolved`/`reopened`, author-only edit), structured feedback with strict private-notes isolation, deduplicated remediation tasks with evidence submission and faculty approval/changes-requested review, and unified student action queue (`listStudentActionQueue`).
   - [officeHoursService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/officeHoursService.js): Transactional slot scheduling and blocking, concurrency-safe booking (`pg_advisory_xact_lock` + `FOR UPDATE` + capacity check + student & faculty overlap guard + college boundary enforcement + expired/blocked rejection + calendar UID), atomic cancel/reopen, deadlock-free multi-lock rescheduling, and completion with mentor notes.
   - Non-blocking notifications via existing [placementNotificationHelper.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/placementNotificationHelper.js) (`category: 'mentoring'`); email jobs are gated on `SMTP_HOST`.

3. **Express API Routers**
   - Upgraded [faculty.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/faculty.js) (`/api/faculty`).
   - Created [officeHours.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/officeHours.js) (`/api/office-hours`).
   - Created [studentMentoring.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/studentMentoring.js) (`/api/students/me` ahead of legacy `studentRouter`).
   - Wired all routers in [server.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/server.js) with `authenticateToken` and role guards plus `logAudit` compliance logging.

4. **Frontend UI Upgrades**
   - Upgraded [Faculty.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/pages/Faculty.jsx) into a full 6-tab workspace (`overview`, `students`, `reviews`, `annotations`, `remediation`, `office-hours`).
   - Created [FacultyMentoringHub.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/student/FacultyMentoringHub.jsx) (`mentors`, `tasks`, `office-hours`).
   - Upgraded [TodayAction.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/student/TodayAction.jsx) to fetch `/api/students/me/action-queue` and visually differentiate Faculty Assigned, AI Remediation, Drift Alert, Roadmap Rec, and Placement Prep items.
   - Wired navigation & routes in [Layout.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/Layout.jsx) and [Student.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/pages/Student.jsx) using `SkillBridge` design tokens (`activeKey`, `coral`, flat `teal`/`tealDark`/`tealLight`).

### Bugs Caught & Fixed During Module 4 Verification

- `facultyReviewService.js`: Updated `interview_sessions` trend and max-score SQL from nonexistent `completed_at`/`score` to canonical `ended_at`/`overall_score`.
- `facultyReviewService.js`: Added explicit PostgreSQL casts (`$3::boolean`, `$4::uuid`, `$5::boolean`, `$6::text`) in `CASE WHEN` / `COALESCE` clauses to eliminate PG error `42804`.
- `Student.jsx`: Fixed undefined `profile?.target_role` reference (replaced with `targetRole`) and removed unused `highestDemandSkill` memo caught by ESLint `--max-warnings 0`.

### Security & Scope Guarantees

- Faculty can access only students in their own college via active `faculty_student_assignments` or approved `college_enrollments`.
- `mentor_annotations.visibility = 'private'` and `faculty_feedback.private_notes` / `visibility = 'private'` are strictly excluded from all student queries and endpoints.
- Faculty-assigned remediation tasks never auto-complete on student submission; they move to `in_progress` + `pending_review` until verified by an authorized faculty member.
- Concurrent double-booking attempts are serialized with PostgreSQL advisory transaction locks and `FOR UPDATE` row locks.
- Module 6's full iCal connector is **not** implemented here; office-hour bookings store `TIMESTAMPTZ`, timezone (`Asia/Kolkata` default), and stable `calendar_event_uid` metadata for future iCal export compatibility.
- Modules 5–8 have **not** been started.

### Delivery Archive Note (`AGENTS.md`)

- `../SkillBridge-AI-Complete.zip` is not currently present beside this checkout; refreshing it requires stopping local PostgreSQL briefly for an offline snapshot via `scripts/package-full-project.py --db-snapshot <offline-copy>`. That offline archive step was not performed during this phase to keep local PostgreSQL running for verification.
