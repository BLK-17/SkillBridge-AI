-- =========================================================
-- 037_mock_interview_rubric_extensions.sql
-- Additive, idempotent migration:
--   * Adds DSA, efficiency, tradeoff, communication & system-design
--     rubric columns to interview_sessions
--   * Adds per-response rubric & complexity fields to interview_responses
--   * Adds interview_rubric_templates for role-specific evaluation criteria
-- =========================================================

ALTER TABLE interview_sessions
    ADD COLUMN IF NOT EXISTS rubric_version TEXT,
    ADD COLUMN IF NOT EXISTS rubric_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS code_efficiency_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS tradeoff_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS communication_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS dsa_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS system_design_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS is_proctored BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_code_efficiency_score_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_code_efficiency_score_check
    CHECK (code_efficiency_score IS NULL OR (code_efficiency_score >= 0 AND code_efficiency_score <= 100));

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_tradeoff_score_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_tradeoff_score_check
    CHECK (tradeoff_score IS NULL OR (tradeoff_score >= 0 AND tradeoff_score <= 100));

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_communication_score_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_communication_score_check
    CHECK (communication_score IS NULL OR (communication_score >= 0 AND communication_score <= 100));

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_dsa_score_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_dsa_score_check
    CHECK (dsa_score IS NULL OR (dsa_score >= 0 AND dsa_score <= 100));

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_system_design_score_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_system_design_score_check
    CHECK (system_design_score IS NULL OR (system_design_score >= 0 AND system_design_score <= 100));

ALTER TABLE interview_responses
    ADD COLUMN IF NOT EXISTS rubric_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS code_submission TEXT,
    ADD COLUMN IF NOT EXISTS time_complexity TEXT,
    ADD COLUMN IF NOT EXISTS space_complexity TEXT;

CREATE TABLE IF NOT EXISTS interview_rubric_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    interview_type TEXT NOT NULL,
    target_role TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT 'v1',
    criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (interview_type, target_role, version)
);

CREATE INDEX IF NOT EXISTS idx_interview_rubric_templates_active
    ON interview_rubric_templates(interview_type, target_role)
    WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS interview_rubric_templates_updated_at ON interview_rubric_templates;
CREATE TRIGGER interview_rubric_templates_updated_at
BEFORE UPDATE ON interview_rubric_templates
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
