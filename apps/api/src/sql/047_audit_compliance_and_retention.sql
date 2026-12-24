-- =========================================================
-- 047_audit_compliance_and_retention.sql
-- Additive, idempotent migration for Module 7:
--   * Extends audit_log (source_module, severity, target_user_id,
--     user_agent, legal_hold, idempotency_key + query indexes)
--   * Adds security_alerts (detect/acknowledge/resolve/reopen lifecycle)
--   * Adds data_retention_policies (explicit unconfigured default —
--     never invents legal retention periods)
--   * Adds retention_cleanup_runs (dry-run preview & approved execution ledger)
--   * Adds worker_heartbeats (BullMQ worker liveness monitoring)
-- =========================================================

-- 1. Extended audit_log
ALTER TABLE audit_log
    ADD COLUMN IF NOT EXISTS source_module TEXT NOT NULL DEFAULT 'core',
    ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info',
    ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS user_agent TEXT,
    ADD COLUMN IF NOT EXISTS legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_severity_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_severity_check
    CHECK (severity IN ('info', 'warning', 'high', 'critical'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_audit_log_idempotency_key
    ON audit_log(idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_log_created_desc
    ON audit_log(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_module_created
    ON audit_log(source_module, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_severity_created
    ON audit_log(severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_request_id
    ON audit_log(request_id)
    WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_log_target_user
    ON audit_log(target_user_id, created_at DESC)
    WHERE target_user_id IS NOT NULL;

-- Protect core audit event fields from tampering (allows FK ON DELETE SET NULL on user_id/target_user_id and explicit legal_hold toggles)
CREATE OR REPLACE FUNCTION protect_audit_log_immutable_fields()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.action IS DISTINCT FROM OLD.action
       OR NEW.entity_type IS DISTINCT FROM OLD.entity_type
       OR NEW.entity_id IS DISTINCT FROM OLD.entity_id
       OR NEW.details IS DISTINCT FROM OLD.details
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.severity IS DISTINCT FROM OLD.severity
       OR NEW.source_module IS DISTINCT FROM OLD.source_module
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'audit_log entries are immutable and cannot be modified.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON audit_log;
CREATE TRIGGER trg_audit_log_immutable
BEFORE UPDATE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION protect_audit_log_immutable_fields();

-- 2. Security alerts table
CREATE TABLE IF NOT EXISTS security_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high', 'critical')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'reopened')),
    title TEXT NOT NULL,
    reason TEXT NOT NULL,
    source_module TEXT NOT NULL DEFAULT 'security',
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    supporting_event_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    event_count INTEGER NOT NULL DEFAULT 1,
    dedupe_key TEXT,
    investigation_notes TEXT,
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_security_alerts_open_dedupe
    ON security_alerts(dedupe_key)
    WHERE dedupe_key IS NOT NULL AND status IN ('open', 'acknowledged', 'reopened');

CREATE INDEX IF NOT EXISTS idx_security_alerts_status_sev
    ON security_alerts(status, severity, created_at DESC);

DROP TRIGGER IF EXISTS security_alerts_updated_at ON security_alerts;
CREATE TRIGGER security_alerts_updated_at
BEFORE UPDATE ON security_alerts
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 3. Data retention policies (explicitly unconfigured by default — zero invented legal periods)
CREATE TABLE IF NOT EXISTS data_retention_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_key TEXT NOT NULL UNIQUE,
    policy_name TEXT NOT NULL,
    data_category TEXT NOT NULL,
    target_table TEXT NOT NULL,
    retention_days INTEGER CHECK (retention_days IS NULL OR (retention_days >= 30 AND retention_days <= 3650)),
    is_configured BOOLEAN NOT NULL DEFAULT FALSE,
    legal_hold_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('unconfigured', 'active', 'paused', 'error')),
    description TEXT,
    last_cleanup_at TIMESTAMPTZ,
    next_cleanup_at TIMESTAMPTZ,
    last_eligible_count INTEGER NOT NULL DEFAULT 0,
    last_retained_count INTEGER NOT NULL DEFAULT 0,
    last_failure_message TEXT,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS data_retention_policies_updated_at ON data_retention_policies;
CREATE TRIGGER data_retention_policies_updated_at
BEFORE UPDATE ON data_retention_policies
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Seed baseline policy rows with is_configured = FALSE and retention_days = NULL
INSERT INTO data_retention_policies (policy_key, policy_name, data_category, target_table, retention_days, is_configured, status, description)
VALUES
    ('audit_logs', 'Audit Log Retention', 'security_audit', 'audit_log', NULL, FALSE, 'unconfigured', 'Never deleted automatically. Requires explicit institutional retention policy and approval; legal-hold records are always protected.'),
    ('webhook_deliveries', 'Webhook Delivery Logs', 'integration_logs', 'webhook_deliveries', NULL, FALSE, 'unconfigured', 'Outbound webhook delivery history and retry metadata. Configure retention days before executing approved cleanup.'),
    ('evidence_access_logs', 'Evidence Packet Access Logs', 'compliance_access', 'evidence_packet_access_logs', NULL, FALSE, 'unconfigured', 'Recruiter and public evidence packet access telemetry.'),
    ('background_jobs_finished', 'Finished Background Jobs', 'operational_jobs', 'background_jobs', NULL, FALSE, 'unconfigured', 'Completed/cancelled BullMQ job projections retained for troubleshooting.')
ON CONFLICT (policy_key) DO NOTHING;

-- 4. Retention cleanup runs ledger (dry-run previews & approved executions)
CREATE TABLE IF NOT EXISTS retention_cleanup_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id UUID REFERENCES data_retention_policies(id) ON DELETE SET NULL,
    policy_key TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('preview', 'execute')),
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'completed', 'failed', 'rejected')),
    rows_eligible INTEGER NOT NULL DEFAULT 0,
    rows_deleted INTEGER NOT NULL DEFAULT 0,
    rows_protected_legal_hold INTEGER NOT NULL DEFAULT 0,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approval_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retention_cleanup_runs_created
    ON retention_cleanup_runs(created_at DESC);

-- 5. Worker heartbeats for operational health monitoring
CREATE TABLE IF NOT EXISTS worker_heartbeats (
    worker_id TEXT PRIMARY KEY,
    queues JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'degraded', 'offline')),
    last_job_at TIMESTAMPTZ,
    last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
