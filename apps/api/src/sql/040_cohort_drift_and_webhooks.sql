-- =========================================================
-- 040_cohort_drift_and_webhooks.sql
-- Additive, idempotent migration:
--   * cohort_drift_alerts & curriculum_interventions (Module 5)
--   * webhook_endpoints, webhook_deliveries, calendar_feed_tokens (Module 6)
--
-- Note: pgvector extension is NOT created here because the current
-- local stock postgres:18.6-alpine image does not ship pgvector.
-- Relational skill tables remain the canonical source of truth.
-- =========================================================

-- 1. Weekly cohort readiness & drift alerts
CREATE TABLE IF NOT EXISTS cohort_drift_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cohort_branch TEXT NOT NULL,
    cohort_year INTEGER CHECK (cohort_year IS NULL OR (cohort_year BETWEEN 2000 AND 2100)),
    target_drive_id UUID REFERENCES placement_drives(id) ON DELETE SET NULL,
    skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    batch_proficiency_pct NUMERIC(5,2) CHECK (batch_proficiency_pct IS NULL OR (batch_proficiency_pct >= 0 AND batch_proficiency_pct <= 100)),
    market_demand_pct NUMERIC(5,2) CHECK (market_demand_pct IS NULL OR (market_demand_pct >= 0 AND market_demand_pct <= 100)),
    missing_cohort_pct NUMERIC(5,2) CHECK (missing_cohort_pct IS NULL OR (missing_cohort_pct >= 0 AND missing_cohort_pct <= 100)),
    weeks_to_drive INTEGER CHECK (weeks_to_drive IS NULL OR weeks_to_drive >= 0),
    severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'critical')),
    recommended_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
    snapshot_week DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cohort_drift_alerts_unique_week
    ON cohort_drift_alerts(college_user_id, cohort_branch, COALESCE(cohort_year, 0), skill_id, snapshot_week);

CREATE INDEX IF NOT EXISTS idx_cohort_drift_alerts_college_sev_week
    ON cohort_drift_alerts(college_user_id, severity, snapshot_week DESC);

DROP TRIGGER IF EXISTS cohort_drift_alerts_updated_at ON cohort_drift_alerts;
CREATE TRIGGER cohort_drift_alerts_updated_at
BEFORE UPDATE ON cohort_drift_alerts
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 2. Persisted faculty/college curriculum interventions
CREATE TABLE IF NOT EXISTS curriculum_interventions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    drift_alert_id UUID REFERENCES cohort_drift_alerts(id) ON DELETE SET NULL,
    skill_id UUID REFERENCES skills(id) ON DELETE SET NULL,
    action_key TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'completed', 'dismissed')),
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_curriculum_interventions_college_status
    ON curriculum_interventions(college_user_id, status, updated_at DESC);

DROP TRIGGER IF EXISTS curriculum_interventions_updated_at ON curriculum_interventions;
CREATE TRIGGER curriculum_interventions_updated_at
BEFORE UPDATE ON curriculum_interventions
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 3. Outbound webhook endpoints
CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    secret_hash TEXT NOT NULL,
    events TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_triggered_at TIMESTAMPTZ,
    failure_count INTEGER NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_owner_active
    ON webhook_endpoints(owner_user_id, is_active);

DROP TRIGGER IF EXISTS webhook_endpoints_updated_at ON webhook_endpoints;
CREATE TRIGGER webhook_endpoints_updated_at
BEFORE UPDATE ON webhook_endpoints
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 4. Webhook delivery attempts & exponential retry queue ledger
CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    http_status INTEGER,
    response_excerpt TEXT,
    next_retry_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed', 'dead_letter')),
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending_retry
    ON webhook_deliveries(status, next_retry_at ASC NULLS FIRST)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint_created
    ON webhook_deliveries(endpoint_id, created_at DESC);

DROP TRIGGER IF EXISTS webhook_deliveries_updated_at ON webhook_deliveries;
CREATE TRIGGER webhook_deliveries_updated_at
BEFORE UPDATE ON webhook_deliveries
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 5. Hashed iCal calendar feed tokens
CREATE TABLE IF NOT EXISTS calendar_feed_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
    scope TEXT NOT NULL CHECK (scope IN ('student', 'college', 'faculty')),
    label TEXT,
    revoked_at TIMESTAMPTZ,
    last_accessed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calendar_feed_tokens_user_active
    ON calendar_feed_tokens(user_id)
    WHERE revoked_at IS NULL;
