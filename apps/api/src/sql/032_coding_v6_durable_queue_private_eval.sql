-- =========================================================
-- 032_coding_v6_durable_queue_private_eval.sql
-- V6.0 Production Judge Infrastructure:
--   * PostgreSQL durable queue (jobs, leases, heartbeats, dead-letter)
--   * Submission idempotency, retry lineage, measured memory flag
--   * Dedicated private evaluation storage boundary
-- =========================================================

ALTER TABLE coding_submissions
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
    ADD COLUMN IF NOT EXISTS memory_measured BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS worker_id TEXT,
    ADD COLUMN IF NOT EXISTS retry_of UUID REFERENCES coding_submissions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_coding_submissions_idempotency
    ON coding_submissions(user_id, problem_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS coding_judge_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL UNIQUE REFERENCES coding_submissions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    problem_version INTEGER NOT NULL DEFAULT 1,
    language TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN (
        'queued', 'processing', 'completed', 'failed', 'dead_letter', 'cancelled'
    )),
    priority INTEGER NOT NULL DEFAULT 5,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 2,
    worker_id TEXT,
    lease_expires_at TIMESTAMPTZ,
    heartbeat_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coding_judge_jobs_claim
    ON coding_judge_jobs(status, priority, created_at)
    WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_coding_judge_jobs_lease
    ON coding_judge_jobs(status, lease_expires_at)
    WHERE status = 'processing';

CREATE TABLE IF NOT EXISTS coding_private_evaluations (
    problem_id UUID NOT NULL REFERENCES coding_problems(id) ON DELETE CASCADE,
    problem_version INTEGER NOT NULL DEFAULT 1,
    reference_solutions JSONB NOT NULL DEFAULT '{}'::jsonb,
    private_cases JSONB NOT NULL DEFAULT '[]'::jsonb,
    generator_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    storage_source TEXT NOT NULL DEFAULT 'pg_private',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (problem_id, problem_version)
);
