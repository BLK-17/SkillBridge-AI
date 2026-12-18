-- =========================================================
-- 021_performance_indexes.sql — Performance Indexes & Background Jobs
-- Additive, idempotent migration (safe inside BEGIN/COMMIT).
-- Does NOT modify existing tables/data.
-- =========================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================
-- USERS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_users_role_name
    ON users(role, name);

CREATE INDEX IF NOT EXISTS idx_users_role_created
    ON users(role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_users_students_created
    ON users(created_at DESC, id)
    WHERE role = 'student';

-- =========================================================
-- USER SKILLS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_user_skills_user_level
    ON user_skills(user_id, current_level DESC, skill_id);

CREATE INDEX IF NOT EXISTS idx_user_skills_gap_partial
    ON user_skills(user_id, skill_id)
    WHERE current_level < target_level;

-- =========================================================
-- ASSESSMENTS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_assessments_user_completed
    ON assessments(user_id, completed_at DESC)
    WHERE completed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assessments_user_skill_completed
    ON assessments(user_id, skill_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_assessments_practice_submission
    ON assessments(user_id, (metadata->>'submissionId'))
    WHERE metadata->>'source' = 'server_practice_v1';

-- =========================================================
-- ROADMAPS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_roadmaps_user_active_version
    ON roadmaps(user_id, version DESC)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_roadmaps_user_status_updated
    ON roadmaps(user_id, status, updated_at DESC);

-- =========================================================
-- ROADMAP NODES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_roadmap_nodes_roadmap_status_updated
    ON roadmap_nodes(roadmap_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_roadmap_nodes_incomplete
    ON roadmap_nodes(roadmap_id, priority, deadline)
    WHERE status <> 'completed';

CREATE INDEX IF NOT EXISTS idx_roadmap_nodes_completed_at
    ON roadmap_nodes(roadmap_id, completed_at DESC)
    WHERE status = 'completed';

-- =========================================================
-- JOB POSTINGS & JOB POSTING SKILLS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_job_postings_role_district_observed
    ON job_postings(job_role_id, district_id, observed_at DESC);

CREATE INDEX IF NOT EXISTS idx_job_postings_active_openings
    ON job_postings(posted_at DESC, job_role_id)
    WHERE openings > 0;

CREATE INDEX IF NOT EXISTS idx_job_postings_industry_created
    ON job_postings(industry_user_id, created_at DESC)
    WHERE industry_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_job_posting_skills_skill_importance
    ON job_posting_skills(skill_id, importance DESC, required_level DESC);

CREATE INDEX IF NOT EXISTS idx_job_posting_skills_job_skill_importance
    ON job_posting_skills(job_posting_id, skill_id, importance DESC);

-- =========================================================
-- INTERVIEW SESSIONS & RESPONSES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_interview_sessions_user_created
    ON interview_sessions(user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_interview_sessions_user_status
    ON interview_sessions(user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_interview_sessions_completed
    ON interview_sessions(user_id, ended_at DESC)
    WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_interview_responses_question
    ON interview_responses(question_id);

CREATE INDEX IF NOT EXISTS idx_interview_responses_session_question
    ON interview_responses(session_id, question_id, score);

-- =========================================================
-- COLLEGE ENROLLMENTS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_college_enrollments_approved_consented
    ON college_enrollments(college_id, student_id, created_at DESC)
    WHERE status = 'approved' AND sharing_consent = TRUE;

CREATE INDEX IF NOT EXISTS idx_college_enrollments_student_updated
    ON college_enrollments(student_id, updated_at DESC);

-- =========================================================
-- AUDIT LOG
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_audit_log_entity_composite
    ON audit_log(entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_user_created
    ON audit_log(user_id, created_at DESC)
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_log_action_created
    ON audit_log(action, created_at DESC);

-- =========================================================
-- BACKGROUND JOBS QUEUE TABLE
-- =========================================================

CREATE TABLE IF NOT EXISTS background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    result JSONB,
    error_message TEXT,
    run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_background_jobs_queued_run_after
    ON background_jobs(run_after ASC, created_at ASC)
    WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_background_jobs_type_status
    ON background_jobs(job_type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_background_jobs_status_updated
    ON background_jobs(status, updated_at DESC);

DROP TRIGGER IF EXISTS background_jobs_updated_at ON background_jobs;
CREATE TRIGGER background_jobs_updated_at
BEFORE UPDATE ON background_jobs
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
