-- =========================================================
-- 023_resume_platform.sql
-- Additive, idempotent migration for Resume Builder,
-- Version History, and Estimated ATS Compatibility Analysis.
-- =========================================================

CREATE TABLE IF NOT EXISTS resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Software Engineering Resume',
    template_id TEXT NOT NULL DEFAULT 'modern-teal' CHECK (template_id IN ('classic-editorial', 'modern-teal', 'compact-technical')),
    target_role TEXT NOT NULL DEFAULT 'Backend Developer',
    active_version INTEGER NOT NULL DEFAULT 1,
    current_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_ats_score NUMERIC(5,2),
    last_ats_report JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resumes_user_updated
    ON resumes(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS resume_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resume_id UUID NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    template_id TEXT NOT NULL DEFAULT 'modern-teal',
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    ats_score NUMERIC(5,2),
    ats_report JSONB,
    change_summary TEXT NOT NULL DEFAULT 'Snapshot saved',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(resume_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_resume_versions_resume_ver
    ON resume_versions(resume_id, version_number DESC);
