CREATE TABLE IF NOT EXISTS college_verification_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 college_id UUID NOT NULL REFERENCES college_verifications(college_id) ON DELETE CASCADE,
 operator_name TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('verified','revoked')),
 reference TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
