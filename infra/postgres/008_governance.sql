-- =========================================================
-- 008_governance.sql — Audit Trail & Alignment History
-- Cross-project intelligence transfer from QuizHub AI
-- =========================================================

-- Audit Log: Track all important platform actions
-- Pattern: QuizHub AuditLog entity adapted for SkillBridge
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email TEXT,
    user_role TEXT,
    action TEXT NOT NULL,        -- 'CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'AI_GENERATE', 'BULK_IMPORT'
    entity_type TEXT NOT NULL,   -- 'course', 'skill', 'job_posting', 'roadmap', 'profile', 'feedback', 'session'
    entity_id TEXT,
    details JSONB,               -- { before: {...}, after: {...}, reason: "..." }
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity_type);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at DESC);


-- Alignment Snapshots: Track curriculum alignment trajectory over time
-- Pattern: QuizHub McqVersion versioning adapted for college alignment history
CREATE TABLE IF NOT EXISTS alignment_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    alignment_pct NUMERIC(5,2) NOT NULL,
    covered_skills INTEGER NOT NULL DEFAULT 0,
    total_demand_skills INTEGER NOT NULL DEFAULT 0,
    course_count INTEGER NOT NULL DEFAULT 0,
    top_gaps JSONB,              -- [{ skill_name, demand_score }]
    trigger_action TEXT,          -- 'course_added', 'course_deleted', 'simulation', 'manual_snapshot', 'bulk_import'
    trigger_details JSONB,        -- { course_name: "...", skill_id: "...", etc. }
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_align_snap_college ON alignment_snapshots(college_user_id, created_at DESC);
