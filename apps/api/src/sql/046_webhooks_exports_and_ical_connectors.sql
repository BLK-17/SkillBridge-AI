-- =========================================================
-- 046_webhooks_exports_and_ical_connectors.sql
-- Additive, idempotent migration for Module 6:
--   * Extends webhook_endpoints (AES-256-GCM encrypted signing secret,
--     rotation metadata, retry/timeout policy, delivery counters)
--   * Extends webhook_deliveries (stable event_id, version, duration,
--     sanitized error_message, request_timestamp, retrying status)
--   * Extends calendar_feed_tokens (token_prefix, expires_at,
--     access_count, rotated_at, updated_at)
-- =========================================================

-- 1. Extended webhook_endpoints
ALTER TABLE webhook_endpoints
    ADD COLUMN IF NOT EXISTS secret_encrypted TEXT,
    ADD COLUMN IF NOT EXISTS secret_prefix TEXT,
    ADD COLUMN IF NOT EXISTS secret_rotated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS max_retries INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 10000,
    ADD COLUMN IF NOT EXISTS last_status TEXT NOT NULL DEFAULT 'never',
    ADD COLUMN IF NOT EXISTS last_error TEXT,
    ADD COLUMN IF NOT EXISTS success_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE webhook_endpoints DROP CONSTRAINT IF EXISTS webhook_endpoints_max_retries_check;
ALTER TABLE webhook_endpoints ADD CONSTRAINT webhook_endpoints_max_retries_check
    CHECK (max_retries BETWEEN 1 AND 10);

ALTER TABLE webhook_endpoints DROP CONSTRAINT IF EXISTS webhook_endpoints_timeout_ms_check;
ALTER TABLE webhook_endpoints ADD CONSTRAINT webhook_endpoints_timeout_ms_check
    CHECK (timeout_ms BETWEEN 1000 AND 30000);

ALTER TABLE webhook_endpoints DROP CONSTRAINT IF EXISTS webhook_endpoints_last_status_check;
ALTER TABLE webhook_endpoints ADD CONSTRAINT webhook_endpoints_last_status_check
    CHECK (last_status IN ('never', 'success', 'failed', 'paused'));

-- 2. Extended webhook_deliveries
ALTER TABLE webhook_deliveries
    ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS event_id TEXT,
    ADD COLUMN IF NOT EXISTS event_version TEXT NOT NULL DEFAULT '1.0',
    ADD COLUMN IF NOT EXISTS request_timestamp BIGINT,
    ADD COLUMN IF NOT EXISTS duration_ms INTEGER,
    ADD COLUMN IF NOT EXISTS error_message TEXT,
    ADD COLUMN IF NOT EXISTS background_job_id UUID,
    ADD COLUMN IF NOT EXISTS manual_retry_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE webhook_deliveries DROP CONSTRAINT IF EXISTS webhook_deliveries_status_check;
ALTER TABLE webhook_deliveries ADD CONSTRAINT webhook_deliveries_status_check
    CHECK (status IN ('pending', 'retrying', 'delivered', 'failed', 'dead_letter', 'cancelled'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint_event
    ON webhook_deliveries(endpoint_id, event_id)
    WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_owner_created
    ON webhook_deliveries(owner_user_id, created_at DESC)
    WHERE owner_user_id IS NOT NULL;

-- 3. Extended calendar_feed_tokens
ALTER TABLE calendar_feed_tokens
    ADD COLUMN IF NOT EXISTS token_prefix TEXT,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS access_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP TRIGGER IF EXISTS calendar_feed_tokens_updated_at ON calendar_feed_tokens;
CREATE TRIGGER calendar_feed_tokens_updated_at
BEFORE UPDATE ON calendar_feed_tokens
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
