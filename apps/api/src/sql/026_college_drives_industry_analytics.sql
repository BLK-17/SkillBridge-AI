-- =========================================================
-- 026_college_drives_industry_analytics.sql
-- Additive, idempotent migration for College Placement
-- Drives and Company Partner Management.
-- =========================================================

CREATE TABLE IF NOT EXISTS college_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company_name TEXT NOT NULL,
    industry_sector TEXT,
    contact_email TEXT,
    location TEXT,
    partnership_status TEXT NOT NULL DEFAULT 'active' CHECK (partnership_status IN ('active', 'pending', 'archived')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(college_user_id, company_name)
);

CREATE TABLE IF NOT EXISTS placement_drives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    college_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company_id UUID REFERENCES college_companies(id) ON DELETE SET NULL,
    company_name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    drive_date DATE,
    package_lpa NUMERIC(6,2),
    min_readiness NUMERIC(5,2) NOT NULL DEFAULT 50,
    required_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('planned', 'open', 'completed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_placement_drives_college_date
    ON placement_drives(college_user_id, drive_date ASC);

CREATE TABLE IF NOT EXISTS placement_drive_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    drive_id UUID NOT NULL REFERENCES placement_drives(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'shortlisted', 'selected', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(drive_id, student_id)
);
