CREATE TABLE IF NOT EXISTS revoked_access_tokens (
 token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
 expires_at TIMESTAMPTZ NOT NULL,
 revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS revoked_access_expiry ON revoked_access_tokens(expires_at);
CREATE TABLE IF NOT EXISTS security_rate_windows (
 bucket TEXT PRIMARY KEY,
 hits INTEGER NOT NULL CHECK(hits>0),
 expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS security_rate_expiry ON security_rate_windows(expires_at);
CREATE TABLE IF NOT EXISTS ai_generation_leases (
 request_hash TEXT PRIMARY KEY CHECK(length(request_hash)=64),
 owner_id UUID NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','completed')),
 encrypted_result TEXT,
 expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_generation_expiry ON ai_generation_leases(expires_at);
