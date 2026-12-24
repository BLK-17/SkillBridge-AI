-- =========================================================
-- 034_audit_and_background_jobs_foundation.sql
-- Additive, idempotent migration:
--   * Extends audit_log with status, request_id, latency_ms, retention_expires_at
--   * Extends background_jobs as BullMQ durable projection & recovery ledger
--   * Adds system_maintenance_runs for retention & health telemetry
-- =========================================================

-- 1. Extended audit_log columns and compliance viewer indexes
ALTER TABLE audit_log
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'success',
    ADD COLUMN IF NOT EXISTS request_id TEXT,
    ADD COLUMN IF NOT EXISTS latency_ms INTEGER,
    ADD COLUMN IF NOT EXISTS retention_expires_at TIMESTAMPTZ;

ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_status_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_status_check
    CHECK (status IN ('success', 'failure', 'denied', 'warning'));

ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_latency_ms_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_latency_ms_check
    CHECK (latency_ms IS NULL OR latency_ms >= 0);

CREATE INDEX IF NOT EXISTS idx_audit_log_action_role_created
    ON audit_log(action, user_role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_status_created
    ON audit_log(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_request_id
    ON audit_log(request_id)
    WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_log_retention
    ON audit_log(retention_expires_at)
    WHERE retention_expires_at IS NOT NULL;

-- 2. Extended background_jobs projection (pairs with Redis + BullMQ workers)
ALTER TABLE background_jobs
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS queue_name TEXT NOT NULL DEFAULT 'default',
    ADD COLUMN IF NOT EXISTS external_job_id TEXT,
    ADD COLUMN IF NOT EXISTS entity_type TEXT,
    ADD COLUMN IF NOT EXISTS entity_id TEXT,
    ADD COLUMN IF NOT EXISTS progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS worker_id TEXT,
    ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS retry_of UUID REFERENCES background_jobs(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS last_error_stack TEXT;

ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_status_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_status_check
    CHECK (status IN ('queued', 'running', 'completed', 'failed', 'dead_letter', 'cancelled'));

ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_progress_pct_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_progress_pct_check
    CHECK (progress_pct >= 0 AND progress_pct <= 100);

CREATE INDEX IF NOT EXISTS idx_background_jobs_user_created
    ON background_jobs(user_id, created_at DESC)
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_background_jobs_queue_status
    ON background_jobs(queue_name, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_external_id
    ON background_jobs(external_job_id)
    WHERE external_job_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_background_jobs_running_lease
    ON background_jobs(status, lease_expires_at)
    WHERE status = 'running';

-- 3. System maintenance / retention cleanup execution history
CREATE TABLE IF NOT EXISTS system_maintenance_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'completed', 'failed')),
    rows_affected INTEGER NOT NULL DEFAULT 0 CHECK (rows_affected >= 0),
    duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_maintenance_runs_task_ran
    ON system_maintenance_runs(task_name, ran_at DESC);
