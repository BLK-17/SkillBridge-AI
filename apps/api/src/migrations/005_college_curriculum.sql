CREATE TABLE IF NOT EXISTS college_courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    college_user_id UUID NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (college_user_id, name)
);


CREATE TABLE IF NOT EXISTS course_skill_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    course_id UUID NOT NULL
        REFERENCES college_courses(id)
        ON DELETE CASCADE,

    skill_id UUID NOT NULL
        REFERENCES skills(id)
        ON DELETE CASCADE,

    coverage_weight NUMERIC(5,2) NOT NULL DEFAULT 1.0,

    source TEXT NOT NULL DEFAULT 'ai_extracted',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (course_id, skill_id)
);


CREATE INDEX IF NOT EXISTS idx_college_courses_user
    ON college_courses(college_user_id);


CREATE INDEX IF NOT EXISTS idx_course_skill_course
    ON course_skill_mappings(course_id);


CREATE INDEX IF NOT EXISTS idx_course_skill_skill
    ON course_skill_mappings(skill_id);