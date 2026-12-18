-- =========================================================
-- 025_jobs_github_portfolio.sql
-- Additive, idempotent migration for Job & Internship
-- Marketplace, Applications, and GitHub Portfolio Hub.
-- =========================================================

CREATE TABLE IF NOT EXISTS job_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_posting_id UUID NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resume_id UUID,
    status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('saved', 'applied', 'shortlisted', 'interview', 'offered', 'rejected', 'withdrawn')),
    cover_note TEXT,
    recruiter_notes TEXT,
    match_score NUMERIC(5,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(job_posting_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_job_applications_student
    ON job_applications(student_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_job_applications_posting_status
    ON job_applications(job_posting_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS github_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    github_username TEXT NOT NULL,
    profile_url TEXT NOT NULL,
    avatar_url TEXT,
    bio TEXT,
    followers INTEGER NOT NULL DEFAULT 0,
    public_repos INTEGER NOT NULL DEFAULT 0,
    portfolio_slug TEXT NOT NULL UNIQUE,
    imported_repos JSONB NOT NULL DEFAULT '[]'::jsonb,
    project_analysis JSONB NOT NULL DEFAULT '{}'::jsonb,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_github_connections_username
    ON github_connections(LOWER(github_username));
