-- =========================================================
-- LABOUR MARKET INTELLIGENCE
-- =========================================================

CREATE TABLE IF NOT EXISTS districts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    category TEXT,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_postings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    company_name TEXT NOT NULL,

    role_id UUID
        REFERENCES job_roles(id)
        ON DELETE SET NULL,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    description TEXT NOT NULL,

    openings INTEGER NOT NULL DEFAULT 1
        CHECK (openings > 0),

    source TEXT NOT NULL DEFAULT 'industry',

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            status IN ('active', 'closed', 'archived')
        ),

    posted_at TIMESTAMPTZ DEFAULT NOW(),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_posting_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    job_id UUID NOT NULL
        REFERENCES job_postings(id)
        ON DELETE CASCADE,

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    required_level NUMERIC(5,2) NOT NULL DEFAULT 70
        CHECK (
            required_level BETWEEN 0 AND 100
        ),

    importance NUMERIC(5,2) NOT NULL DEFAULT 50
        CHECK (
            importance BETWEEN 0 AND 100
        ),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(job_id, skill_id)
);

CREATE TABLE IF NOT EXISTS skill_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    alias TEXT NOT NULL,

    normalized_alias TEXT NOT NULL UNIQUE,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS skill_demand_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE CASCADE,

    job_frequency_score NUMERIC(5,2) DEFAULT 0,

    openings_score NUMERIC(5,2) DEFAULT 0,

    employer_score NUMERIC(5,2) DEFAULT 0,

    trend_score NUMERIC(5,2) DEFAULT 0,

    demand_score NUMERIC(5,2) DEFAULT 0,

    trend_direction TEXT DEFAULT 'stable'
        CHECK (
            trend_direction IN (
                'rising',
                'stable',
                'declining'
            )
        ),

    calculated_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(skill_id, district_id)
);

-- =========================================================
-- DISTRICT SEED DATA
-- =========================================================

INSERT INTO districts (name)
VALUES
    ('Pune'),
    ('Mumbai'),
    ('Thane'),
    ('Nashik'),
    ('Nagpur'),
    ('Kolhapur'),
    ('Satara'),
    ('Solapur'),
    ('Amravati'),
    ('Ahmednagar')
ON CONFLICT (name) DO NOTHING;

-- =========================================================
-- JOB ROLE SEED DATA
-- =========================================================

INSERT INTO job_roles (
    name,
    category,
    description
)
VALUES
    (
        'Backend Developer',
        'Software Development',
        'Develops server-side applications and APIs.'
    ),
    (
        'Frontend Developer',
        'Software Development',
        'Develops web interfaces and applications.'
    ),
    (
        'Full Stack Developer',
        'Software Development',
        'Develops frontend and backend applications.'
    ),
    (
        'Data Analyst',
        'Data',
        'Analyzes business and operational data.'
    ),
    (
        'Cloud Engineer',
        'Cloud Computing',
        'Designs and manages cloud infrastructure.'
    ),
    (
        'AI/ML Engineer',
        'Artificial Intelligence',
        'Develops machine learning and AI systems.'
    ),
    (
        'Cybersecurity Analyst',
        'Cybersecurity',
        'Protects systems, networks and applications.'
    ),
    (
        'DevOps Engineer',
        'Cloud/DevOps',
        'Automates deployment and infrastructure operations.'
    )
ON CONFLICT (name) DO NOTHING;