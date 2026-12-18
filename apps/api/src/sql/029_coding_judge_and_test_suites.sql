-- =========================================================
-- 029_coding_judge_and_test_suites.sql
-- Production Coding Judge schema: versioned problems,
-- strictly separated hidden test cases, weighted scoring,
-- all 7 languages, and detailed judge verdicts.
-- =========================================================

ALTER TABLE coding_problems
    ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS topic_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS input_format TEXT,
    ADD COLUMN IF NOT EXISTS output_format TEXT,
    ADD COLUMN IF NOT EXISTS sample_explanation TEXT,
    ADD COLUMN IF NOT EXISTS time_limit_ms INTEGER NOT NULL DEFAULT 1500,
    ADD COLUMN IF NOT EXISTS memory_limit_mb INTEGER NOT NULL DEFAULT 64,
    ADD COLUMN IF NOT EXISTS entry_function TEXT NOT NULL DEFAULT 'solution',
    ADD COLUMN IF NOT EXISTS checker_mode TEXT NOT NULL DEFAULT 'exact',
    ADD COLUMN IF NOT EXISTS reference_solution JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS published BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS aggregate_only_results BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS sql_schema TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS coding_problem_test_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    problem_version INTEGER NOT NULL DEFAULT 1,
    case_index INTEGER NOT NULL CHECK (case_index > 0),
    is_hidden BOOLEAN NOT NULL DEFAULT TRUE,
    category TEXT NOT NULL DEFAULT 'edge',
    is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
    weight INTEGER NOT NULL DEFAULT 1 CHECK (weight > 0),
    seed INTEGER,
    input_data JSONB NOT NULL DEFAULT '[]'::jsonb,
    expected_output JSONB,
    sql_setup TEXT,
    published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(problem_id, problem_version, case_index)
);

CREATE INDEX IF NOT EXISTS idx_coding_test_cases_lookup
    ON coding_problem_test_cases(problem_id, problem_version, is_hidden, published, case_index);

DO $$
DECLARE
    con RECORD;
BEGIN
    FOR con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'coding_submissions'::regclass
          AND contype = 'c'
          AND (pg_get_constraintdef(oid) ILIKE '%language%' OR pg_get_constraintdef(oid) ILIKE '%status%')
    LOOP
        EXECUTE format('ALTER TABLE coding_submissions DROP CONSTRAINT IF EXISTS %I', con.conname);
    END LOOP;
END $$;

ALTER TABLE coding_submissions
    ADD CONSTRAINT coding_submissions_language_v3_check
        CHECK (language IN ('javascript', 'typescript', 'python', 'sql', 'c', 'cpp', 'java')),
    ADD CONSTRAINT coding_submissions_status_v3_check
        CHECK (status IN (
            'accepted',
            'wrong_answer',
            'compilation_error',
            'runtime_error',
            'time_limit_exceeded',
            'memory_limit_exceeded',
            'output_limit_exceeded',
            'presentation_error',
            'internal_judge_error',
            'infrastructure_unavailable',
            'queued',
            'compiling',
            'running',
            'cancelled'
        ));

ALTER TABLE coding_submissions
    ADD COLUMN IF NOT EXISTS verdict TEXT NOT NULL DEFAULT 'wrong_answer',
    ADD COLUMN IF NOT EXISTS public_passed INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS public_total INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS hidden_passed INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS hidden_total INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS memory_kb INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS weighted_score INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS problem_version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS queue_wait_ms INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS custom_input TEXT;

ALTER TABLE coding_contests
    ADD COLUMN IF NOT EXISTS college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS department TEXT,
    ADD COLUMN IF NOT EXISTS aggregate_only_results BOOLEAN NOT NULL DEFAULT FALSE;
