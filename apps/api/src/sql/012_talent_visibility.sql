-- Student-controlled discovery; existing accounts remain private by default.
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS talent_visible BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_student_profiles_talent_visible ON student_profiles(user_id) WHERE talent_visible;
CREATE INDEX IF NOT EXISTS idx_project_progress_reviewer_consent ON student_project_progress(reviewer_id,student_id) WHERE pilot_consent;
