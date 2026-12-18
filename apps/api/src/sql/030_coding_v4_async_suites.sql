-- =========================================================
-- 030_coding_v4_async_suites.sql
-- V4.0 Production Coding Judge & Invisible Test Suites:
--   * Real-time submission progress fields (executed_count, progress_pct, runtime_version)
--   * Editorial / hints / verified company tags / trusted driver metadata
--   * Support for initial 7 + extended language identifiers and 'processing' lifecycle
-- =========================================================

ALTER TABLE coding_problems
    ADD COLUMN IF NOT EXISTS hints JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS editorial JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS companies JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS driver_code JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS problem_order INTEGER NOT NULL DEFAULT 100;

ALTER TABLE coding_submissions
    ADD COLUMN IF NOT EXISTS executed_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS runtime_version TEXT,
    ADD COLUMN IF NOT EXISTS compile_output TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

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
    ADD CONSTRAINT coding_submissions_language_v4_check
        CHECK (language IN (
            'c', 'cpp', 'java', 'python', 'javascript', 'typescript', 'sql',
            'csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'
        )),
    ADD CONSTRAINT coding_submissions_status_v4_check
        CHECK (status IN (
            'queued',
            'processing',
            'compiling',
            'running',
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
            'cancelled'
        ));

CREATE INDEX IF NOT EXISTS idx_coding_submissions_status_updated
    ON coding_submissions(user_id, updated_at DESC);
