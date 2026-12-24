-- =========================================================
-- 038_evidence_packets_and_github_telemetry.sql
-- Additive, idempotent migration:
--   * Adds GitHub commit integrity telemetry fields to github_connections
--   * Adds provenance columns to digital_certificates
--   * Safely adds FK on job_applications.resume_id -> resumes(id)
--   * Creates evidence_packets and evidence_packet_access_logs
-- =========================================================

-- 1. GitHub commit integrity telemetry
ALTER TABLE github_connections
    ADD COLUMN IF NOT EXISTS commit_telemetry JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS commits_90d INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS active_weeks_90d INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS integrity_score NUMERIC(5,2);

ALTER TABLE github_connections DROP CONSTRAINT IF EXISTS github_connections_commits_90d_check;
ALTER TABLE github_connections ADD CONSTRAINT github_connections_commits_90d_check
    CHECK (commits_90d >= 0);

ALTER TABLE github_connections DROP CONSTRAINT IF EXISTS github_connections_active_weeks_90d_check;
ALTER TABLE github_connections ADD CONSTRAINT github_connections_active_weeks_90d_check
    CHECK (active_weeks_90d >= 0);

ALTER TABLE github_connections DROP CONSTRAINT IF EXISTS github_connections_integrity_score_check;
ALTER TABLE github_connections ADD CONSTRAINT github_connections_integrity_score_check
    CHECK (integrity_score IS NULL OR (integrity_score >= 0 AND integrity_score <= 100));

-- 2. Certificate provenance columns (server-verified tiers only)
ALTER TABLE digital_certificates
    ADD COLUMN IF NOT EXISTS evidence_source TEXT,
    ADD COLUMN IF NOT EXISTS source_record_id TEXT,
    ADD COLUMN IF NOT EXISTS verification_level TEXT NOT NULL DEFAULT 'server_verified';

ALTER TABLE digital_certificates DROP CONSTRAINT IF EXISTS digital_certificates_verification_level_check;
ALTER TABLE digital_certificates ADD CONSTRAINT digital_certificates_verification_level_check
    CHECK (verification_level IN ('server_verified', 'proctored_verified'));

-- 3. Safely link job_applications.resume_id -> resumes(id) without deleting existing rows
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_job_applications_resume_id'
          AND conrelid = 'job_applications'::regclass
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM job_applications ja
            LEFT JOIN resumes r ON r.id = ja.resume_id
            WHERE ja.resume_id IS NOT NULL AND r.id IS NULL
        ) THEN
            ALTER TABLE job_applications
                ADD CONSTRAINT fk_job_applications_resume_id
                FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL;
        ELSE
            ALTER TABLE job_applications
                ADD CONSTRAINT fk_job_applications_resume_id
                FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL NOT VALID;
        END IF;
    END IF;
END $$;

-- 4. Recruiter evidence packets (expiring links, optional passcode hash, revocation)
CREATE TABLE IF NOT EXISTS evidence_packets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT 'Verified Candidate Evidence Packet',
    target_role TEXT,
    verification_token TEXT NOT NULL UNIQUE,
    passcode_hash TEXT,
    evidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    included_sections JSONB NOT NULL DEFAULT '["skills","projects","coding","certificates","resume"]'::jsonb,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    last_viewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_packets_active_token
    ON evidence_packets(verification_token)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_evidence_packets_student_created
    ON evidence_packets(student_id, created_at DESC);

DROP TRIGGER IF EXISTS evidence_packets_updated_at ON evidence_packets;
CREATE TRIGGER evidence_packets_updated_at
BEFORE UPDATE ON evidence_packets
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- 5. Recruiter evidence packet access audit trail
CREATE TABLE IF NOT EXISTS evidence_packet_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    packet_id UUID NOT NULL REFERENCES evidence_packets(id) ON DELETE CASCADE,
    viewer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    viewer_email TEXT,
    ip_address TEXT,
    user_agent TEXT,
    status TEXT NOT NULL CHECK (status IN ('granted', 'invalid_passcode', 'expired', 'revoked', 'rate_limited')),
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_packet_access_packet_time
    ON evidence_packet_access_logs(packet_id, accessed_at DESC);
