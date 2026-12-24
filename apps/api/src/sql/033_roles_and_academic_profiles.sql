-- =========================================================
-- 033_roles_and_academic_profiles.sql
-- Additive, idempotent migration:
--   * Adds 'faculty' role to users and platform_announcements
--   * Creates faculty_profiles table
--   * Adds academic eligibility columns to student_profiles
--   * Adds server-controlled verification_level to assessments
-- =========================================================

-- 1. Role constraints (add 'faculty'; public registration still restricted in API)
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('student', 'college', 'industry', 'admin', 'faculty'));

ALTER TABLE platform_announcements DROP CONSTRAINT IF EXISTS platform_announcements_target_role_check;
ALTER TABLE platform_announcements ADD CONSTRAINT platform_announcements_target_role_check
    CHECK (target_role IN ('all', 'student', 'college', 'industry', 'faculty'));

-- 2. Faculty profiles (admin-provisioned accounts, optionally scoped to a college)
CREATE TABLE IF NOT EXISTS faculty_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    department TEXT,
    designation TEXT,
    employee_code TEXT,
    specialization TEXT,
    office_location TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_faculty_profiles_college
    ON faculty_profiles(college_user_id)
    WHERE college_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS faculty_profiles_updated_at ON faculty_profiles;
CREATE TRIGGER faculty_profiles_updated_at
BEFORE UPDATE ON faculty_profiles
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 3. Student academic eligibility profile fields
ALTER TABLE student_profiles
    ADD COLUMN IF NOT EXISTS cgpa NUMERIC(4,2),
    ADD COLUMN IF NOT EXISTS active_backlogs INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS cohort_year INTEGER,
    ADD COLUMN IF NOT EXISTS enrollment_number TEXT,
    ADD COLUMN IF NOT EXISTS tier1_placed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS placement_eligible BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE student_profiles DROP CONSTRAINT IF EXISTS student_profiles_cgpa_check;
ALTER TABLE student_profiles ADD CONSTRAINT student_profiles_cgpa_check
    CHECK (cgpa IS NULL OR (cgpa >= 0 AND cgpa <= 10));

ALTER TABLE student_profiles DROP CONSTRAINT IF EXISTS student_profiles_active_backlogs_check;
ALTER TABLE student_profiles ADD CONSTRAINT student_profiles_active_backlogs_check
    CHECK (active_backlogs >= 0);

ALTER TABLE student_profiles DROP CONSTRAINT IF EXISTS student_profiles_cohort_year_check;
ALTER TABLE student_profiles ADD CONSTRAINT student_profiles_cohort_year_check
    CHECK (cohort_year IS NULL OR (cohort_year BETWEEN 2000 AND 2100));

CREATE INDEX IF NOT EXISTS idx_student_profiles_eligibility
    ON student_profiles(branch, cgpa, active_backlogs);

CREATE INDEX IF NOT EXISTS idx_student_profiles_cohort
    ON student_profiles(cohort_year)
    WHERE cohort_year IS NOT NULL;

-- 4. Server-controlled assessment verification levels
ALTER TABLE assessments
    ADD COLUMN IF NOT EXISTS verification_level TEXT NOT NULL DEFAULT 'self_reported',
    ADD COLUMN IF NOT EXISTS verified_by_service TEXT,
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

ALTER TABLE assessments DROP CONSTRAINT IF EXISTS assessments_verification_level_check;
ALTER TABLE assessments ADD CONSTRAINT assessments_verification_level_check
    CHECK (verification_level IN ('self_reported', 'server_verified', 'proctored_verified'));

-- Safe idempotent backfill strictly for trusted server-graded practice records
UPDATE assessments
SET verification_level = 'server_verified',
    verified_by_service = COALESCE(verified_by_service, 'practice_assessments_router'),
    verified_at = COALESCE(verified_at, completed_at, created_at)
WHERE verification_level = 'self_reported'
  AND metadata->>'source' = 'server_practice_v1';

CREATE INDEX IF NOT EXISTS idx_assessments_user_verification
    ON assessments(user_id, verification_level, completed_at DESC);
