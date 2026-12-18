-- Seed data for College Courses and Course Skill Mappings
DO $seed$
DECLARE
    college_id UUID;
    course_cs101_id UUID;
    course_cs201_id UUID;
    course_cs301_id UUID;
    course_cs401_id UUID;
BEGIN
    SELECT id INTO college_id FROM users WHERE email = 'collegedemo@skillbridge.com' LIMIT 1;
    IF college_id IS NULL THEN
        RETURN;
    END IF;

    -- Insert courses
    INSERT INTO college_courses (college_user_id, name, description)
    VALUES (college_id, 'CS101: Data Structures & Algorithms with Python', 'Core algorithmic techniques, complexity analysis, and Python implementation.')
    ON CONFLICT (college_user_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO course_cs101_id;

    INSERT INTO college_courses (college_user_id, name, description)
    VALUES (college_id, 'CS201: Full Stack Web Architecture', 'Modern web engineering with React, Node.js, RESTful microservices, and databases.')
    ON CONFLICT (college_user_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO course_cs201_id;

    INSERT INTO college_courses (college_user_id, name, description)
    VALUES (college_id, 'CS301: Cloud Computing & DevOps', 'Containerization, Kubernetes clustering, CI/CD pipelines, and cloud deployment.')
    ON CONFLICT (college_user_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO course_cs301_id;

    INSERT INTO college_courses (college_user_id, name, description)
    VALUES (college_id, 'CS401: Applied Data Science & Machine Learning', 'Statistical inference, exploratory data analysis, Pandas, NumPy, and predictive modeling.')
    ON CONFLICT (college_user_id, name) DO UPDATE SET description = EXCLUDED.description
    RETURNING id INTO course_cs401_id;

    -- Insert skill mappings for CS101
    INSERT INTO course_skill_mappings (course_id, skill_id, coverage_weight, source)
    SELECT course_cs101_id, id, 0.90, 'curriculum_audit'
    FROM skills WHERE name IN ('Python', 'Problem Solving', 'SQL')
    ON CONFLICT (course_id, skill_id) DO UPDATE SET coverage_weight = EXCLUDED.coverage_weight;

    -- Insert skill mappings for CS201
    INSERT INTO course_skill_mappings (course_id, skill_id, coverage_weight, source)
    SELECT course_cs201_id, id, 0.85, 'curriculum_audit'
    FROM skills WHERE name IN ('JavaScript', 'TypeScript', 'React', 'Node.js', 'REST API', 'HTML', 'CSS', 'PostgreSQL')
    ON CONFLICT (course_id, skill_id) DO UPDATE SET coverage_weight = EXCLUDED.coverage_weight;

    -- Insert skill mappings for CS301
    INSERT INTO course_skill_mappings (course_id, skill_id, coverage_weight, source)
    SELECT course_cs301_id, id, 0.85, 'curriculum_audit'
    FROM skills WHERE name IN ('Docker', 'Kubernetes', 'CI/CD', 'AWS', 'Linux')
    ON CONFLICT (course_id, skill_id) DO UPDATE SET coverage_weight = EXCLUDED.coverage_weight;

    -- Insert skill mappings for CS401
    INSERT INTO course_skill_mappings (course_id, skill_id, coverage_weight, source)
    SELECT course_cs401_id, id, 0.85, 'curriculum_audit'
    FROM skills WHERE name IN ('Python', 'Pandas', 'NumPy', 'Data Analysis', 'Machine Learning')
    ON CONFLICT (course_id, skill_id) DO UPDATE SET coverage_weight = EXCLUDED.coverage_weight;

END $seed$;
