-- AI Engine Telemetry & Token Usage Tracking
-- Idempotent migration for SkillBridge AI Engine usage, latency, and quality logs.

CREATE TABLE IF NOT EXISTS ai_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    task_type TEXT NOT NULL DEFAULT 'general',
    prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    total_tokens INTEGER NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
    latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    status TEXT NOT NULL DEFAULT 'success' CHECK (
        status IN ('success', 'failed', 'stream_success', 'stream_failed', 'aborted')
    ),
    error_category TEXT,
    quality_score INTEGER CHECK (
        quality_score IS NULL OR (quality_score >= 0 AND quality_score <= 100)
    ),
    streamed BOOLEAN NOT NULL DEFAULT FALSE,
    failover_used BOOLEAN NOT NULL DEFAULT FALSE,
    request_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_id
    ON ai_usage_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_provider
    ON ai_usage_logs(provider);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created_at
    ON ai_usage_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_task_type
    ON ai_usage_logs(task_type);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_created
    ON ai_usage_logs(user_id, created_at DESC);
