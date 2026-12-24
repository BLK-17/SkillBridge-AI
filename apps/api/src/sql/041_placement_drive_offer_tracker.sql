-- =========================================================
-- 041_placement_drive_offer_tracker.sql
-- Additive, idempotent migration for Module 1:
--   * Full Placement Drive metadata (description, location, employment_type,
--     vacancies, selection_process, published_at, draft/closed statuses)
--   * Placement offer dates & remarks (issue_date, expiry_date, joining_date, remarks)
--   * Configurable per-institution placement policies (Tier-1/Dream/PPO rules)
-- =========================================================

-- 1. Extended placement_drives fields
ALTER TABLE placement_drives
    ADD COLUMN IF NOT EXISTS job_description TEXT,
    ADD COLUMN IF NOT EXISTS location TEXT,
    ADD COLUMN IF NOT EXISTS employment_type TEXT NOT NULL DEFAULT 'full_time',
    ADD COLUMN IF NOT EXISTS vacancies INTEGER,
    ADD COLUMN IF NOT EXISTS selection_process JSONB NOT NULL DEFAULT '["applied","shortlisted","oa","technical","hr","offer_extended"]'::jsonb,
    ADD COLUMN IF NOT EXISTS allow_withdrawal_until_stage TEXT NOT NULL DEFAULT 'oa',
    ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_employment_type_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_employment_type_check
    CHECK (employment_type IN ('full_time', 'internship', 'ppo', 'contract'));

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_vacancies_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_vacancies_check
    CHECK (vacancies IS NULL OR vacancies > 0);

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_status_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_status_check
    CHECK (status IN ('draft', 'planned', 'open', 'closed', 'completed', 'cancelled'));

CREATE INDEX IF NOT EXISTS idx_placement_drives_status_deadline
    ON placement_drives(status, application_deadline ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_placement_drives_tier
    ON placement_drives(college_user_id, drive_tier);

-- 2. Extended placement_offers lifecycle columns
ALTER TABLE placement_offers
    ADD COLUMN IF NOT EXISTS issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS expiry_date DATE,
    ADD COLUMN IF NOT EXISTS joining_date DATE,
    ADD COLUMN IF NOT EXISTS remarks TEXT;

ALTER TABLE placement_offers DROP CONSTRAINT IF EXISTS placement_offers_expiry_after_issue_check;
ALTER TABLE placement_offers ADD CONSTRAINT placement_offers_expiry_after_issue_check
    CHECK (expiry_date IS NULL OR expiry_date >= issue_date);

-- 3. Configurable per-college placement policy (avoids hardcoding rules)
CREATE TABLE IF NOT EXISTS college_placement_policies (
    college_user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    block_on_tier1_accept BOOLEAN NOT NULL DEFAULT TRUE,
    block_on_dream_accept BOOLEAN NOT NULL DEFAULT TRUE,
    allow_dream_upgrade_after_tier1 BOOLEAN NOT NULL DEFAULT FALSE,
    allow_ppo_block BOOLEAN NOT NULL DEFAULT TRUE,
    withdrawal_cutoff_stage TEXT NOT NULL DEFAULT 'oa' CHECK (
        withdrawal_cutoff_stage IN ('applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended')
    ),
    min_ctc_upgrade_lpa NUMERIC(6,2) CHECK (min_ctc_upgrade_lpa IS NULL OR min_ctc_upgrade_lpa >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS college_placement_policies_updated_at ON college_placement_policies;
CREATE TRIGGER college_placement_policies_updated_at
BEFORE UPDATE ON college_placement_policies
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
