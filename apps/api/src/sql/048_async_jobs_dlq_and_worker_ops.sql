-- =========================================================
-- 048_async_jobs_dlq_and_worker_ops.sql
-- Additive, idempotent migration for Module 8:
--   * Extends background_jobs with failure classification, stage tracking,
--     retry/backoff/DLQ/abandonment metadata, idempotency, college scoping,
--     and result reference metadata.
--   * Extends worker_heartbeats with lifecycle and throughput counters.
--   * Preserves existing coding_judge_jobs queue completely untouched.
-- =========================================================

-- 1. Extended background_jobs columns
ALTER TABLE background_jobs
    ADD COLUMN IF NOT EXISTS failure_category TEXT,
    ADD COLUMN IF NOT EXISTS current_stage TEXT,
    ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS retry_reason TEXT,
    ADD COLUMN IF NOT EXISTS retried_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS abandoned_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS abandoned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS admin_notes TEXT,
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
    ADD COLUMN IF NOT EXISTS college_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS result_ref JSONB;

ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_status_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_status_check
    CHECK (status IN (
        'queued',
        'running',
        'retrying',
        'completed',
        'failed',
        'dead_letter',
        'cancelled',
        'abandoned'
    ));

ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_failure_category_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_failure_category_check
    CHECK (
        failure_category IS NULL OR failure_category IN (
            'transient',
            'permanent',
            'validation',
            'authorization',
            'dependency_unavailable',
            'timeout',
            'unknown'
        )
    );

CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_idempotency
    ON background_jobs(idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_background_jobs_status_updated
    ON background_jobs(status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_background_jobs_college_created
    ON background_jobs(college_user_id, created_at DESC)
    WHERE college_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_background_jobs_dlq_created
    ON background_jobs(created_at DESC)
    WHERE status IN ('dead_letter', 'failed', 'abandoned');

CREATE INDEX IF NOT EXISTS idx_background_jobs_retry_of
    ON background_jobs(retry_of)
    WHERE retry_of IS NOT NULL;

-- 2. Extended worker_heartbeats telemetry columns
ALTER TABLE worker_heartbeats
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS stopped_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS active_jobs_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS processed_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS failed_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS restart_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE worker_heartbeats DROP CONSTRAINT IF EXISTS worker_heartbeats_counters_check;
ALTER TABLE worker_heartbeats ADD CONSTRAINT worker_heartbeats_counters_check
    CHECK (
        active_jobs_count >= 0
        AND processed_count >= 0
        AND failed_count >= 0
        AND restart_count >= 0
    );

CREATE INDEX IF NOT EXISTS idx_worker_heartbeats_last_hb
    ON worker_heartbeats(last_heartbeat_at DESC);
