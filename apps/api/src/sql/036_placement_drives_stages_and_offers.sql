-- =========================================================
-- 036_placement_drives_stages_and_offers.sql
-- Additive, idempotent migration:
--   * Adds academic & skill-confidence eligibility fields to placement_drives
--   * Expands placement_drive_registrations stages & eligibility snapshot
--   * Creates immutable placement_drive_stage_events table
--   * Creates placement_offers with PPO tracking & Tier-1 conflict index
-- =========================================================

-- 1. Placement drive eligibility criteria
ALTER TABLE placement_drives
    ADD COLUMN IF NOT EXISTS min_cgpa NUMERIC(4,2),
    ADD COLUMN IF NOT EXISTS max_active_backlogs INTEGER,
    ADD COLUMN IF NOT EXISTS eligible_branches JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS drive_tier TEXT NOT NULL DEFAULT 'standard',
    ADD COLUMN IF NOT EXISTS is_ppo_eligible BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS min_skill_confidence NUMERIC(5,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS application_deadline TIMESTAMPTZ;

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_min_cgpa_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_min_cgpa_check
    CHECK (min_cgpa IS NULL OR (min_cgpa >= 0 AND min_cgpa <= 10));

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_max_active_backlogs_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_max_active_backlogs_check
    CHECK (max_active_backlogs IS NULL OR max_active_backlogs >= 0);

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_drive_tier_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_drive_tier_check
    CHECK (drive_tier IN ('standard', 'tier_2', 'tier_1', 'dream', 'ppo'));

ALTER TABLE placement_drives DROP CONSTRAINT IF EXISTS placement_drives_min_skill_confidence_check;
ALTER TABLE placement_drives ADD CONSTRAINT placement_drives_min_skill_confidence_check
    CHECK (min_skill_confidence >= 0 AND min_skill_confidence <= 100);

-- 2. Expanded registration stages & eligibility snapshot
ALTER TABLE placement_drive_registrations
    ADD COLUMN IF NOT EXISTS current_stage TEXT NOT NULL DEFAULT 'registered',
    ADD COLUMN IF NOT EXISTS eligibility_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE placement_drive_registrations DROP CONSTRAINT IF EXISTS placement_drive_registrations_status_check;
ALTER TABLE placement_drive_registrations ADD CONSTRAINT placement_drive_registrations_status_check
    CHECK (status IN (
        'registered', 'applied', 'shortlisted', 'oa', 'technical', 'hr',
        'offer_extended', 'ppo_accepted', 'selected', 'rejected', 'withdrawn'
    ));

CREATE INDEX IF NOT EXISTS idx_placement_drive_regs_drive_status
    ON placement_drive_registrations(drive_id, status);

CREATE INDEX IF NOT EXISTS idx_placement_drive_regs_student
    ON placement_drive_registrations(student_id, updated_at DESC);

DROP TRIGGER IF EXISTS placement_drive_registrations_updated_at ON placement_drive_registrations;
CREATE TRIGGER placement_drive_registrations_updated_at
BEFORE UPDATE ON placement_drive_registrations
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 3. Immutable stage transition history
CREATE TABLE IF NOT EXISTS placement_drive_stage_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES placement_drive_registrations(id) ON DELETE CASCADE,
    drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_stage TEXT,
    to_stage TEXT NOT NULL,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drive_stage_events_registration
    ON placement_drive_stage_events(registration_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_drive_stage_events_drive
    ON placement_drive_stage_events(drive_id, created_at DESC);

-- 4. Placement offers & PPO tracking with DB-level Tier-1/Dream conflict lock
CREATE TABLE IF NOT EXISTS placement_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id UUID NOT NULL REFERENCES placement_drive_registrations(id) ON DELETE CASCADE,
    drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    offer_type TEXT NOT NULL DEFAULT 'full_time' CHECK (offer_type IN ('full_time', 'ppo', 'internship')),
    ctc_lpa NUMERIC(6,2) CHECK (ctc_lpa IS NULL OR ctc_lpa >= 0),
    tier TEXT NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard', 'tier_2', 'tier_1', 'dream')),
    status TEXT NOT NULL DEFAULT 'extended' CHECK (status IN ('extended', 'accepted', 'declined', 'revoked', 'superseded')),
    is_ppo BOOLEAN NOT NULL DEFAULT FALSE,
    conflict_blocked_after TIMESTAMPTZ,
    conflict_override_reason TEXT,
    offered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ,
    lmi_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (drive_id, student_id)
);

-- Enforce at most one accepted Tier-1/Dream offer per student at database level
CREATE UNIQUE INDEX IF NOT EXISTS idx_placement_offers_one_accepted_tier1
    ON placement_offers(student_id)
    WHERE status = 'accepted' AND tier IN ('tier_1', 'dream');

CREATE INDEX IF NOT EXISTS idx_placement_offers_college_status
    ON placement_offers(college_user_id, status, offered_at DESC);

CREATE INDEX IF NOT EXISTS idx_placement_offers_student
    ON placement_offers(student_id, offered_at DESC);

DROP TRIGGER IF EXISTS placement_offers_updated_at ON placement_offers;
CREATE TRIGGER placement_offers_updated_at
BEFORE UPDATE ON placement_offers
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
