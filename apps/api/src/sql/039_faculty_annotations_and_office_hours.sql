-- =========================================================
-- 039_faculty_annotations_and_office_hours.sql
-- Additive, idempotent migration:
--   * mentor_annotations (inline feedback on resumes, projects, roadmaps, assessments)
--   * office_hour_slots (faculty/mentor availability)
--   * office_hour_bookings (1-on-1 student bookings with active uniqueness guard)
-- =========================================================

CREATE TABLE IF NOT EXISTS mentor_annotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('resume', 'project', 'roadmap_node', 'assessment', 'general')),
    target_id TEXT,
    anchor_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
    comment TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'suggestion' CHECK (severity IN ('info', 'suggestion', 'action_required')),
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mentor_annotations_student_target
    ON mentor_annotations(student_id, target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_mentor_annotations_author_created
    ON mentor_annotations(author_id, created_at DESC);

DROP TRIGGER IF EXISTS mentor_annotations_updated_at ON mentor_annotations;
CREATE TRIGGER mentor_annotations_updated_at
BEFORE UPDATE ON mentor_annotations
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS office_hour_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'Mentoring Office Hours',
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    meeting_url TEXT,
    capacity INTEGER NOT NULL DEFAULT 1 CHECK (capacity >= 1 AND capacity <= 50),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'full', 'cancelled', 'completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_office_hour_slots_faculty_starts
    ON office_hour_slots(faculty_id, starts_at ASC);

CREATE INDEX IF NOT EXISTS idx_office_hour_slots_status_starts
    ON office_hour_slots(status, starts_at ASC);

DROP TRIGGER IF EXISTS office_hour_slots_updated_at ON office_hour_slots;
CREATE TRIGGER office_hour_slots_updated_at
BEFORE UPDATE ON office_hour_slots
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS office_hour_bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id UUID NOT NULL REFERENCES office_hour_slots(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    notes TEXT,
    faculty_notes TEXT,
    status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'completed', 'cancelled', 'no_show')),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_office_hour_bookings_unique_active
    ON office_hour_bookings(slot_id, student_id)
    WHERE status IN ('booked', 'completed');

CREATE INDEX IF NOT EXISTS idx_office_hour_bookings_student_status
    ON office_hour_bookings(student_id, status, created_at DESC);

DROP TRIGGER IF EXISTS office_hour_bookings_updated_at ON office_hour_bookings;
CREATE TRIGGER office_hour_bookings_updated_at
BEFORE UPDATE ON office_hour_bookings
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
