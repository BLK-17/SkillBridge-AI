-- =========================================================
-- 035_remediation_tasks.sql
-- Additive, idempotent migration:
--   * Shared remediation action queue bridging Mock Interviews,
--     Faculty Reviews, and Cohort Drift Alerts
-- =========================================================

CREATE TABLE IF NOT EXISTS remediation_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('mock_interview', 'faculty_review', 'drift_alert', 'manual')),
    source_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    faculty_feedback TEXT,
    skill_id UUID REFERENCES skills(id) ON DELETE SET NULL,
    roadmap_node_id UUID REFERENCES roadmap_nodes(id) ON DELETE SET NULL,
    estimated_minutes INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes > 0),
    due_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'dismissed')),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_remediation_tasks_student_status_due
    ON remediation_tasks(student_id, status, due_at ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_remediation_tasks_creator_status
    ON remediation_tasks(created_by_id, status)
    WHERE created_by_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_remediation_tasks_source
    ON remediation_tasks(source_type, source_id)
    WHERE source_id IS NOT NULL;

DROP TRIGGER IF EXISTS remediation_tasks_updated_at ON remediation_tasks;
CREATE TRIGGER remediation_tasks_updated_at
BEFORE UPDATE ON remediation_tasks
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
