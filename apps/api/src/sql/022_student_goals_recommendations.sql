-- =========================================================
-- 022_student_goals_recommendations.sql
-- Additive, idempotent migration for Student Learning Goals
-- and Saved Course / Project Recommendations.
-- =========================================================

CREATE TABLE IF NOT EXISTS learning_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'skill' CHECK (category IN ('skill', 'course', 'project', 'interview', 'career')),
    target_skill TEXT,
    target_date DATE,
    weekly_hours NUMERIC(5,2) NOT NULL DEFAULT 5 CHECK (weekly_hours >= 0 AND weekly_hours <= 100),
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
    milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_learning_goals_user_status
    ON learning_goals(user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_learning_goals_user_created
    ON learning_goals(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS student_saved_recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rec_type TEXT NOT NULL CHECK (rec_type IN ('course', 'project')),
    item_key TEXT NOT NULL,
    title TEXT NOT NULL,
    skill_name TEXT,
    provider TEXT,
    estimated_hours INTEGER NOT NULL DEFAULT 6 CHECK (estimated_hours >= 1 AND estimated_hours <= 500),
    status TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('saved', 'in_progress', 'completed')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, rec_type, item_key)
);

CREATE INDEX IF NOT EXISTS idx_student_saved_recs_user
    ON student_saved_recommendations(user_id, rec_type, updated_at DESC);
