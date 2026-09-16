-- =========================================================
-- SKILLBRIDGE AI — LMI FOUNDATION
-- Safe additive migration.
-- Does NOT modify or delete existing tables/data.
-- =========================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================
-- DISTRICTS
-- =========================================================

CREATE TABLE IF NOT EXISTS districts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL DEFAULT 'Maharashtra',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_districts_state
    ON districts(state);


-- =========================================================
-- STANDARDIZED JOB ROLES
-- =========================================================

CREATE TABLE IF NOT EXISTS job_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    category TEXT,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_roles_category
    ON job_roles(category);


-- =========================================================
-- JOB POSTINGS / INDUSTRY DEMAND
-- =========================================================

CREATE TABLE IF NOT EXISTS job_postings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    industry_user_id UUID
        REFERENCES users(id)
        ON DELETE SET NULL,

    job_role_id UUID
        REFERENCES job_roles(id)
        ON DELETE SET NULL,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    company_name TEXT,

    employment_type TEXT,

    experience_min INTEGER,

    experience_max INTEGER,

    openings INTEGER NOT NULL DEFAULT 1
        CHECK (openings >= 0),

    source TEXT NOT NULL DEFAULT 'industry',

    source_url TEXT,

    posted_at TIMESTAMPTZ,

    observed_at TIMESTAMPTZ DEFAULT NOW(),

    metadata JSONB DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_postings_role
    ON job_postings(job_role_id);

CREATE INDEX IF NOT EXISTS idx_job_postings_district
    ON job_postings(district_id);

CREATE INDEX IF NOT EXISTS idx_job_postings_observed
    ON job_postings(observed_at);

CREATE INDEX IF NOT EXISTS idx_job_postings_industry
    ON job_postings(industry_user_id);


-- =========================================================
-- JOB POSTING ↔ SKILLS
-- =========================================================

CREATE TABLE IF NOT EXISTS job_posting_skills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    job_posting_id UUID NOT NULL
        REFERENCES job_postings(id)
        ON DELETE CASCADE,

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    required_level NUMERIC(5,2) DEFAULT 50
        CHECK (
            required_level >= 0
            AND required_level <= 100
        ),

    importance NUMERIC(5,2) DEFAULT 50
        CHECK (
            importance >= 0
            AND importance <= 100
        ),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(job_posting_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_job_posting_skills_skill
    ON job_posting_skills(skill_id);

CREATE INDEX IF NOT EXISTS idx_job_posting_skills_job
    ON job_posting_skills(job_posting_id);


-- =========================================================
-- SKILL ALIASES
-- Enables normalization:
-- "JS" → "JavaScript"
-- "Postgres" → "PostgreSQL"
-- etc.
-- =========================================================

CREATE TABLE IF NOT EXISTS skill_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    alias TEXT NOT NULL,

    normalized_alias TEXT NOT NULL,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(normalized_alias)
);

CREATE INDEX IF NOT EXISTS idx_skill_aliases_skill
    ON skill_aliases(skill_id);


-- =========================================================
-- SKILL RELATIONSHIPS
-- =========================================================

CREATE TABLE IF NOT EXISTS skill_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    source_skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    target_skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    relationship_type TEXT NOT NULL
        CHECK (
            relationship_type IN (
                'prerequisite',
                'related',
                'alternative',
                'specialization'
            )
        ),

    strength NUMERIC(5,2) DEFAULT 50
        CHECK (
            strength >= 0
            AND strength <= 100
        ),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(
        source_skill_id,
        target_skill_id,
        relationship_type
    )
);


-- =========================================================
-- EMPLOYER VALIDATION / SURVEYS
-- =========================================================

CREATE TABLE IF NOT EXISTS employer_surveys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    industry_user_id UUID
        REFERENCES users(id)
        ON DELETE SET NULL,

    job_role_id UUID
        REFERENCES job_roles(id)
        ON DELETE SET NULL,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE SET NULL,

    skill_id UUID
        REFERENCES skills(id)
        ON DELETE SET NULL,

    demand_level NUMERIC(5,2)
        CHECK (
            demand_level >= 0
            AND demand_level <= 100
        ),

    shortage_level NUMERIC(5,2)
        CHECK (
            shortage_level >= 0
            AND shortage_level <= 100
        ),

    future_relevance NUMERIC(5,2)
        CHECK (
            future_relevance >= 0
            AND future_relevance <= 100
        ),

    response TEXT,

    observed_at TIMESTAMPTZ DEFAULT NOW(),

    metadata JSONB DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employer_surveys_skill
    ON employer_surveys(skill_id);

CREATE INDEX IF NOT EXISTS idx_employer_surveys_role
    ON employer_surveys(job_role_id);

CREATE INDEX IF NOT EXISTS idx_employer_surveys_district
    ON employer_surveys(district_id);


-- =========================================================
-- PLACEMENT OUTCOMES
-- =========================================================

CREATE TABLE IF NOT EXISTS placement_outcomes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    student_user_id UUID
        REFERENCES users(id)
        ON DELETE SET NULL,

    industry_user_id UUID
        REFERENCES users(id)
        ON DELETE SET NULL,

    job_role_id UUID
        REFERENCES job_roles(id)
        ON DELETE SET NULL,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE SET NULL,

    institution_user_id UUID
        REFERENCES users(id)
        ON DELETE SET NULL,

    placement_status TEXT NOT NULL DEFAULT 'placed'
        CHECK (
            placement_status IN (
                'placed',
                'internship',
                'offer',
                'rejected',
                'withdrawn'
            )
        ),

    salary NUMERIC(12,2),

    placement_date DATE,

    feedback_score NUMERIC(5,2)
        CHECK (
            feedback_score >= 0
            AND feedback_score <= 100
        ),

    metadata JSONB DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_placement_student
    ON placement_outcomes(student_user_id);

CREATE INDEX IF NOT EXISTS idx_placement_role
    ON placement_outcomes(job_role_id);

CREATE INDEX IF NOT EXISTS idx_placement_institution
    ON placement_outcomes(institution_user_id);


-- =========================================================
-- AGGREGATED SKILL DEMAND
-- =========================================================

CREATE TABLE IF NOT EXISTS skill_demand_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    job_role_id UUID
        REFERENCES job_roles(id)
        ON DELETE CASCADE,

    district_id UUID
        REFERENCES districts(id)
        ON DELETE CASCADE,

    demand_score NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (
            demand_score >= 0
            AND demand_score <= 100
        ),

    growth_score NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (
            growth_score >= 0
            AND growth_score <= 100
        ),

    shortage_score NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (
            shortage_score >= 0
            AND shortage_score <= 100
        ),

    employer_validation_score NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (
            employer_validation_score >= 0
            AND employer_validation_score <= 100
        ),

    demand_count INTEGER NOT NULL DEFAULT 0
        CHECK (demand_count >= 0),

    calculated_at TIMESTAMPTZ DEFAULT NOW(),

    metadata JSONB DEFAULT '{}'::jsonb,

    UNIQUE(skill_id, job_role_id, district_id)
);

CREATE INDEX IF NOT EXISTS idx_skill_demand_scores_skill
    ON skill_demand_scores(skill_id);

CREATE INDEX IF NOT EXISTS idx_skill_demand_scores_role
    ON skill_demand_scores(job_role_id);

CREATE INDEX IF NOT EXISTS idx_skill_demand_scores_district
    ON skill_demand_scores(district_id);

CREATE INDEX IF NOT EXISTS idx_skill_demand_scores_demand
    ON skill_demand_scores(demand_score DESC);


-- =========================================================
-- SEED MAHARASHTRA DISTRICTS
-- =========================================================

INSERT INTO districts (name, state)
VALUES
    ('Mumbai City', 'Maharashtra'),
    ('Mumbai Suburban', 'Maharashtra'),
    ('Pune', 'Maharashtra'),
    ('Nagpur', 'Maharashtra'),
    ('Nashik', 'Maharashtra'),
    ('Aurangabad', 'Maharashtra'),
    ('Thane', 'Maharashtra'),
    ('Navi Mumbai', 'Maharashtra'),
    ('Kolhapur', 'Maharashtra'),
    ('Sangli', 'Maharashtra'),
    ('Satara', 'Maharashtra'),
    ('Solapur', 'Maharashtra'),
    ('Amravati', 'Maharashtra'),
    ('Jalgaon', 'Maharashtra'),
    ('Ahmednagar', 'Maharashtra'),
    ('Nanded', 'Maharashtra'),
    ('Latur', 'Maharashtra'),
    ('Akola', 'Maharashtra'),
    ('Ratnagiri', 'Maharashtra'),
    ('Chandrapur', 'Maharashtra')
ON CONFLICT (name) DO NOTHING;


-- =========================================================
-- SEED STANDARD JOB ROLES
-- =========================================================

INSERT INTO job_roles (name, category, description)
VALUES
    ('Software Developer', 'Software Engineering',
        'Develops and maintains software applications.'),

    ('Full Stack Developer', 'Software Engineering',
        'Builds frontend and backend web applications.'),

    ('Backend Developer', 'Software Engineering',
        'Develops server-side applications and APIs.'),

    ('Frontend Developer', 'Software Engineering',
        'Develops web user interfaces.'),

    ('Data Analyst', 'Data',
        'Analyzes data and produces business insights.'),

    ('Data Scientist', 'Data',
        'Uses statistics and machine learning to solve problems.'),

    ('Machine Learning Engineer', 'Artificial Intelligence',
        'Develops and deploys machine learning systems.'),

    ('AI Engineer', 'Artificial Intelligence',
        'Builds artificial intelligence applications.'),

    ('Cloud Engineer', 'Cloud Computing',
        'Designs and manages cloud infrastructure.'),

    ('DevOps Engineer', 'Cloud & DevOps',
        'Automates software delivery and infrastructure operations.'),

    ('Cybersecurity Analyst', 'Cybersecurity',
        'Monitors and protects information systems.'),

    ('UI/UX Designer', 'Design',
        'Designs user interfaces and user experiences.'),

    ('Product Manager', 'Product',
        'Defines product strategy and coordinates product development.'),

    ('Business Analyst', 'Business',
        'Analyzes business requirements and processes.')

ON CONFLICT (name) DO NOTHING;