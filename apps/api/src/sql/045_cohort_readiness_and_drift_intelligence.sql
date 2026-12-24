-- =========================================================
-- 045_cohort_readiness_and_drift_intelligence.sql
-- Additive, idempotent migration for Module 5:
--   * Extends cohort_drift_alerts (role, cohort ID, evidence counts,
--     insufficient_data severity, window classification, lifecycle)
--   * Adds cohort_drift_alert_history (immutable alert transition trail)
--   * Extends curriculum_interventions (approval workflow, cohort/role,
--     priority, expected_hours, completion evidence)
--   * Adds cohort_audit_runs (weekly/manual audit tracking & deduplication)
-- =========================================================

-- 1. Extended cohort_drift_alerts
ALTER TABLE cohort_drift_alerts
    ADD COLUMN IF NOT EXISTS cohort_id TEXT,
    ADD COLUMN IF NOT EXISTS department TEXT,
    ADD COLUMN IF NOT EXISTS target_role TEXT,
    ADD COLUMN IF NOT EXISTS students_analyzed INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS verified_mastery_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS below_threshold_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS insufficient_evidence_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS avg_verified_confidence NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS alert_window_type TEXT NOT NULL DEFAULT 'monitoring',
    ADD COLUMN IF NOT EXISTS classification_reason TEXT,
    ADD COLUMN IF NOT EXISTS data_source_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open',
    ADD COLUMN IF NOT EXISTS acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS internal_notes TEXT;

ALTER TABLE cohort_drift_alerts DROP CONSTRAINT IF EXISTS cohort_drift_alerts_severity_check;
ALTER TABLE cohort_drift_alerts ADD CONSTRAINT cohort_drift_alerts_severity_check
    CHECK (severity IN ('insufficient_data', 'low', 'moderate', 'critical'));

ALTER TABLE cohort_drift_alerts DROP CONSTRAINT IF EXISTS cohort_drift_alerts_status_check;
ALTER TABLE cohort_drift_alerts ADD CONSTRAINT cohort_drift_alerts_status_check
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'reopened'));

ALTER TABLE cohort_drift_alerts DROP CONSTRAINT IF EXISTS cohort_drift_alerts_window_type_check;
ALTER TABLE cohort_drift_alerts ADD CONSTRAINT cohort_drift_alerts_window_type_check
    CHECK (alert_window_type IN ('monitoring', 'six_week_drive_window', 'emerging_skill', 'insufficient_data'));

-- Recreate unique index to scope snapshots per college + branch + year + target_role + skill + snapshot_week
DROP INDEX IF EXISTS idx_cohort_drift_alerts_unique_week;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cohort_drift_alerts_unique_week
    ON cohort_drift_alerts(
        college_user_id,
        cohort_branch,
        COALESCE(cohort_year, 0),
        COALESCE(target_role, ''),
        skill_id,
        snapshot_week
    );

CREATE INDEX IF NOT EXISTS idx_cohort_drift_alerts_college_status_sev
    ON cohort_drift_alerts(college_user_id, status, severity, snapshot_week DESC);

CREATE INDEX IF NOT EXISTS idx_cohort_drift_alerts_assigned_to
    ON cohort_drift_alerts(assigned_to, status)
    WHERE assigned_to IS NOT NULL;

-- 2. Immutable drift alert transition history
CREATE TABLE IF NOT EXISTS cohort_drift_alert_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_id UUID NOT NULL REFERENCES cohort_drift_alerts(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    previous_severity TEXT,
    new_severity TEXT,
    previous_status TEXT,
    new_status TEXT,
    note TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cohort_drift_alert_history_alert
    ON cohort_drift_alert_history(alert_id, created_at DESC);

-- 3. Extended curriculum_interventions
ALTER TABLE curriculum_interventions
    ADD COLUMN IF NOT EXISTS cohort_branch TEXT,
    ADD COLUMN IF NOT EXISTS cohort_year INTEGER,
    ADD COLUMN IF NOT EXISTS target_role TEXT,
    ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
    ADD COLUMN IF NOT EXISTS expected_hours NUMERIC(5,1) DEFAULT 6,
    ADD COLUMN IF NOT EXISTS observed_demand_pct NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completion_evidence TEXT,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS remediation_task_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE curriculum_interventions DROP CONSTRAINT IF EXISTS curriculum_interventions_priority_check;
ALTER TABLE curriculum_interventions ADD CONSTRAINT curriculum_interventions_priority_check
    CHECK (priority IN ('low', 'medium', 'high', 'critical'));

ALTER TABLE curriculum_interventions DROP CONSTRAINT IF EXISTS curriculum_interventions_approval_status_check;
ALTER TABLE curriculum_interventions ADD CONSTRAINT curriculum_interventions_approval_status_check
    CHECK (approval_status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_curriculum_interventions_owner_status
    ON curriculum_interventions(owner_id, status)
    WHERE owner_id IS NOT NULL;

-- 4. Cohort audit run ledger (manual + scheduled weekly BullMQ audits)
CREATE TABLE IF NOT EXISTS cohort_audit_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cohort_branch TEXT,
    cohort_year INTEGER,
    target_role TEXT,
    target_drive_id UUID REFERENCES placement_drives(id) ON DELETE SET NULL,
    trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('manual', 'scheduled_weekly')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    idempotency_key TEXT UNIQUE,
    background_job_id UUID,
    students_analyzed INTEGER NOT NULL DEFAULT 0,
    cohorts_analyzed INTEGER NOT NULL DEFAULT 0,
    alerts_created INTEGER NOT NULL DEFAULT 0,
    alerts_updated INTEGER NOT NULL DEFAULT 0,
    data_freshness JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cohort_audit_runs_college_created
    ON cohort_audit_runs(college_user_id, created_at DESC);

DROP TRIGGER IF EXISTS cohort_audit_runs_updated_at ON cohort_audit_runs;
CREATE TRIGGER cohort_audit_runs_updated_at
BEFORE UPDATE ON cohort_audit_runs
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
