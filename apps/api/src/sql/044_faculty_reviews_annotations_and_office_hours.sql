-- =========================================================
-- 044_faculty_reviews_annotations_and_office_hours.sql
-- Additive, idempotent migration for Module 4:
--   * Extends mentor_annotations (college scope, visibility, section, skill link, status)
--   * Adds faculty_feedback (structured reviews with private notes isolated from students)
--   * Adds faculty_student_assignments (explicit mentor-student mapping)
--   * Extends remediation_tasks (faculty link, annotation link, completion evidence & review)
--   * Extends office_hour_slots & office_hour_bookings (timezone, blocking, reschedule, UID)
-- =========================================================

-- 1. Extended mentor_annotations
ALTER TABLE mentor_annotations
    ADD COLUMN IF NOT EXISTS college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS section TEXT,
    ADD COLUMN IF NOT EXISTS suggested_correction TEXT,
    ADD COLUMN IF NOT EXISTS skill_id UUID REFERENCES skills(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'published',
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open';

ALTER TABLE mentor_annotations DROP CONSTRAINT IF EXISTS mentor_annotations_visibility_check;
ALTER TABLE mentor_annotations ADD CONSTRAINT mentor_annotations_visibility_check
    CHECK (visibility IN ('private', 'published'));

ALTER TABLE mentor_annotations DROP CONSTRAINT IF EXISTS mentor_annotations_status_check;
ALTER TABLE mentor_annotations ADD CONSTRAINT mentor_annotations_status_check
    CHECK (status IN ('open', 'resolved', 'reopened'));

CREATE INDEX IF NOT EXISTS idx_mentor_annotations_college_status
    ON mentor_annotations(college_user_id, status, created_at DESC)
    WHERE college_user_id IS NOT NULL;

-- 2. Structured faculty feedback (private_notes never returned to students)
CREATE TABLE IF NOT EXISTS faculty_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    faculty_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK (
        category IN ('technical', 'resume', 'project', 'communication', 'interview', 'roadmap', 'placement')
    ),
    rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
    summary TEXT NOT NULL,
    strengths JSONB NOT NULL DEFAULT '[]'::jsonb,
    weaknesses JSONB NOT NULL DEFAULT '[]'::jsonb,
    recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
    suggested_resources JSONB NOT NULL DEFAULT '[]'::jsonb,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    follow_up_date DATE,
    visibility TEXT NOT NULL DEFAULT 'published' CHECK (visibility IN ('private', 'published')),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
    private_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_faculty_feedback_student_vis
    ON faculty_feedback(student_id, visibility, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_faculty_feedback_faculty_created
    ON faculty_feedback(faculty_id, created_at DESC);

DROP TRIGGER IF EXISTS faculty_feedback_updated_at ON faculty_feedback;
CREATE TRIGGER faculty_feedback_updated_at
BEFORE UPDATE ON faculty_feedback
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 3. Explicit faculty-student assignment ledger
CREATE TABLE IF NOT EXISTS faculty_student_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (faculty_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_faculty_student_assignments_faculty
    ON faculty_student_assignments(faculty_id, is_active);

DROP TRIGGER IF EXISTS faculty_student_assignments_updated_at ON faculty_student_assignments;
CREATE TRIGGER faculty_student_assignments_updated_at
BEFORE UPDATE ON faculty_student_assignments
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 4. Extended remediation_tasks (faculty review & completion evidence)
ALTER TABLE remediation_tasks
    ADD COLUMN IF NOT EXISTS college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS annotation_id UUID REFERENCES mentor_annotations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS target_type TEXT,
    ADD COLUMN IF NOT EXISTS target_id TEXT,
    ADD COLUMN IF NOT EXISTS completion_evidence TEXT,
    ADD COLUMN IF NOT EXISTS evidence_submitted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'not_required',
    ADD COLUMN IF NOT EXISTS verified_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

ALTER TABLE remediation_tasks DROP CONSTRAINT IF EXISTS remediation_tasks_status_check;
ALTER TABLE remediation_tasks ADD CONSTRAINT remediation_tasks_status_check
    CHECK (status IN ('pending', 'in_progress', 'completed', 'dismissed', 'cancelled'));

ALTER TABLE remediation_tasks DROP CONSTRAINT IF EXISTS remediation_tasks_verification_status_check;
ALTER TABLE remediation_tasks ADD CONSTRAINT remediation_tasks_verification_status_check
    CHECK (verification_status IN ('not_required', 'pending_review', 'approved', 'changes_requested'));

-- 5. Extended office_hour_slots & office_hour_bookings
ALTER TABLE office_hour_slots
    ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS recurrence_rule TEXT,
    ADD COLUMN IF NOT EXISTS booked_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE office_hour_slots DROP CONSTRAINT IF EXISTS office_hour_slots_booked_count_check;
ALTER TABLE office_hour_slots ADD CONSTRAINT office_hour_slots_booked_count_check
    CHECK (booked_count >= 0);

ALTER TABLE office_hour_bookings
    ADD COLUMN IF NOT EXISTS college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reschedule_requested_slot_id UUID REFERENCES office_hour_slots(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS calendar_event_uid TEXT;

CREATE INDEX IF NOT EXISTS idx_office_hour_bookings_slot_active
    ON office_hour_bookings(slot_id, status)
    WHERE status = 'booked';
