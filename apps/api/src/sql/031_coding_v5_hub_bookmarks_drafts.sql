-- =========================================================
-- 031_coding_v5_hub_bookmarks_drafts.sql
-- V5.0 Coding Arena Opening Hub, Independent Best/Latest Tracking,
-- Student Bookmarks, Helpful Votes, Problem Feedback, Cloud Drafts,
-- and Opt-in Public Submissions Sharing.
-- =========================================================

ALTER TABLE coding_problems
    ADD COLUMN IF NOT EXISTS is_recommended BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS helpful_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE coding_submissions
    ADD COLUMN IF NOT EXISTS is_shared BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS coding_bookmarks (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, problem_id)
);

CREATE TABLE IF NOT EXISTS coding_problem_votes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, problem_id)
);

CREATE TABLE IF NOT EXISTS coding_problem_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN (
        'incorrect_example',
        'incorrect_constraint',
        'unclear_description',
        'starter_template',
        'judge_issue',
        'other'
    )),
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coding_drafts (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    language TEXT NOT NULL,
    code TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, problem_id, language)
);

CREATE INDEX IF NOT EXISTS idx_coding_submissions_user_prob_recent
    ON coding_submissions(user_id, problem_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coding_submissions_shared_public
    ON coding_submissions(problem_id, status, is_shared, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coding_feedback_problem
    ON coding_problem_feedback(problem_id, created_at DESC);
