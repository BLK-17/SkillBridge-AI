-- =========================================================
-- 043_evidence_packets_shortlists_and_consent.sql
-- Additive, idempotent migration for Module 3:
--   * Hashed share tokens, integrity manifest/SHA-256 digest,
--     brute-force lockout & policy fields on evidence_packets
--   * Detailed attempt/passcode/expiry/revocation/integrity fields
--     on evidence_packet_access_logs
--   * Explicit resume sharing consent flag on resumes
--   * GitHub commit integrity telemetry metadata on github_connections
--   * Cross-organization scoped recruiter_shortlists & candidates
-- =========================================================

-- 1. Extended evidence_packets security & integrity columns
ALTER TABLE evidence_packets
    ADD COLUMN IF NOT EXISTS token_hash TEXT,
    ADD COLUMN IF NOT EXISTS token_prefix TEXT,
    ADD COLUMN IF NOT EXISTS recruiter_org_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS manifest_version TEXT NOT NULL DEFAULT 'v1',
    ADD COLUMN IF NOT EXISTS integrity_manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS integrity_digest TEXT,
    ADD COLUMN IF NOT EXISTS snapshot_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS access_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS consent_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failed_passcode_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS passcode_locked_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS renewed_at TIMESTAMPTZ;

ALTER TABLE evidence_packets DROP CONSTRAINT IF EXISTS evidence_packets_failed_attempts_check;
ALTER TABLE evidence_packets ADD CONSTRAINT evidence_packets_failed_attempts_check
    CHECK (failed_passcode_attempts >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_packets_token_hash
    ON evidence_packets(token_hash)
    WHERE token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_evidence_packets_creator_created
    ON evidence_packets(created_by, created_at DESC)
    WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_evidence_packets_org_created
    ON evidence_packets(recruiter_org_id, created_at DESC)
    WHERE recruiter_org_id IS NOT NULL;

-- 2. Extended evidence_packet_access_logs metadata
ALTER TABLE evidence_packet_access_logs
    ADD COLUMN IF NOT EXISTS attempt_type TEXT NOT NULL DEFAULT 'view',
    ADD COLUMN IF NOT EXISTS passcode_status TEXT,
    ADD COLUMN IF NOT EXISTS is_expired BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS integrity_valid BOOLEAN,
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE evidence_packet_access_logs DROP CONSTRAINT IF EXISTS evidence_packet_access_logs_status_check;
ALTER TABLE evidence_packet_access_logs ADD CONSTRAINT evidence_packet_access_logs_status_check
    CHECK (status IN ('granted', 'invalid_passcode', 'passcode_required', 'locked', 'expired', 'revoked', 'rate_limited', 'not_found'));

ALTER TABLE evidence_packet_access_logs DROP CONSTRAINT IF EXISTS evidence_packet_access_logs_attempt_type_check;
ALTER TABLE evidence_packet_access_logs ADD CONSTRAINT evidence_packet_access_logs_attempt_type_check
    CHECK (attempt_type IN ('view', 'verify_passcode', 'integrity_check', 'create', 'revoke', 'renew'));

-- 3. Explicit candidate resume sharing opt-in
ALTER TABLE resumes
    ADD COLUMN IF NOT EXISTS share_with_recruiters BOOLEAN NOT NULL DEFAULT FALSE;

-- 4. GitHub commit integrity telemetry metadata (never claims authorship beyond API facts)
ALTER TABLE github_connections
    ADD COLUMN IF NOT EXISTS oauth_authorized BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS commit_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS webhook_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS verification_source TEXT NOT NULL DEFAULT 'public_github_api';

-- 5. Organization-scoped recruiter shortlists
CREATE TABLE IF NOT EXISTS recruiter_shortlists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recruiter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_role TEXT,
    description TEXT,
    drive_id UUID REFERENCES placement_drives(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recruiter_shortlists_owner_created
    ON recruiter_shortlists(recruiter_user_id, created_at DESC);

DROP TRIGGER IF EXISTS recruiter_shortlists_updated_at ON recruiter_shortlists;
CREATE TRIGGER recruiter_shortlists_updated_at
BEFORE UPDATE ON recruiter_shortlists
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS recruiter_shortlist_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shortlist_id UUID NOT NULL REFERENCES recruiter_shortlists(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_role TEXT,
    review_status TEXT NOT NULL DEFAULT 'shortlisted' CHECK (
        review_status IN ('new', 'reviewing', 'shortlisted', 'interviewing', 'offered', 'rejected', 'on_hold')
    ),
    internal_notes TEXT,
    evidence_packet_id UUID REFERENCES evidence_packets(id) ON DELETE SET NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (shortlist_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_recruiter_shortlist_candidates_shortlist
    ON recruiter_shortlist_candidates(shortlist_id, updated_at DESC);

DROP TRIGGER IF EXISTS recruiter_shortlist_candidates_updated_at ON recruiter_shortlist_candidates;
CREATE TRIGGER recruiter_shortlist_candidates_updated_at
BEFORE UPDATE ON recruiter_shortlist_candidates
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
