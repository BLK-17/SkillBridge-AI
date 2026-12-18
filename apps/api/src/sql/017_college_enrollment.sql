CREATE TABLE IF NOT EXISTS college_verifications (
 college_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 verified_by TEXT NOT NULL,
 verification_reference TEXT NOT NULL,
 verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 revoked_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS college_enrollment_invitations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 college_id UUID NOT NULL REFERENCES college_verifications(college_id) ON DELETE CASCADE,
 invited_email TEXT NOT NULL CHECK(length(invited_email)<=254),
 token_hash TEXT UNIQUE NOT NULL CHECK(length(token_hash)=64),
 expires_at TIMESTAMPTZ NOT NULL,
 used_at TIMESTAMPTZ,
 revoked_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS enrollment_invite_college ON college_enrollment_invitations(college_id,created_at DESC);
CREATE TABLE IF NOT EXISTS college_enrollments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 college_id UUID NOT NULL REFERENCES college_verifications(college_id) ON DELETE CASCADE,
 invitation_id UUID UNIQUE NOT NULL REFERENCES college_enrollment_invitations(id),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','revoked')),
 sharing_consent BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS enrollment_one_active_college ON college_enrollments(student_id) WHERE status IN ('pending','approved');
CREATE INDEX IF NOT EXISTS enrollment_college_status ON college_enrollments(college_id,status);
CREATE TABLE IF NOT EXISTS enrollment_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 enrollment_id UUID REFERENCES college_enrollments(id) ON DELETE CASCADE,
 invitation_id UUID REFERENCES college_enrollment_invitations(id) ON DELETE CASCADE,
 actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 action TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
