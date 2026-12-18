-- =========================================================
-- SKILLBRIDGE AI — LMI DEMAND DATA
-- Demo labour-market demand dataset
--
-- Flow:
-- Job Roles
--     ↓
-- Job Postings
--     ↓
-- Required Skills
--     ↓
-- Skill Demand Scores
-- =========================================================


-- =========================================================
-- 1. SOFTWARE / FULL STACK DEMAND
-- =========================================================

INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Full Stack Developer',
    'Tech Solutions Pvt Ltd',
    'Full-time',
    0,
    3,
    12,
    'industry_demo',
    NOW() - INTERVAL '5 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'Full Stack Developer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Software Developer',
    'Digital Systems India',
    'Full-time',
    0,
    2,
    10,
    'industry_demo',
    NOW() - INTERVAL '7 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Mumbai Suburban'
WHERE jr.name = 'Software Developer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Backend Developer',
    'CloudStack Technologies',
    'Full-time',
    1,
    4,
    8,
    'industry_demo',
    NOW() - INTERVAL '3 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Navi Mumbai'
WHERE jr.name = 'Backend Developer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Frontend Developer',
    'WebWorks India',
    'Full-time',
    0,
    3,
    7,
    'industry_demo',
    NOW() - INTERVAL '4 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'Frontend Developer';


-- =========================================================
-- 2. AI / ML DEMAND
-- =========================================================

INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'AI Engineer',
    'AI Innovation Labs',
    'Full-time',
    0,
    3,
    10,
    'industry_demo',
    NOW() - INTERVAL '2 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'AI Engineer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Machine Learning Engineer',
    'IntelliTech Systems',
    'Full-time',
    1,
    4,
    8,
    'industry_demo',
    NOW() - INTERVAL '6 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Mumbai City'
WHERE jr.name = 'Machine Learning Engineer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Data Scientist',
    'Analytics Hub',
    'Full-time',
    0,
    4,
    6,
    'industry_demo',
    NOW() - INTERVAL '8 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'Data Scientist';


-- =========================================================
-- 3. DATA ANALYTICS DEMAND
-- =========================================================

INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Data Analyst',
    'Business Analytics Pvt Ltd',
    'Full-time',
    0,
    3,
    14,
    'industry_demo',
    NOW() - INTERVAL '3 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'Data Analyst';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Data Analyst',
    'Enterprise Analytics',
    'Full-time',
    1,
    3,
    9,
    'industry_demo',
    NOW() - INTERVAL '10 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Mumbai City'
WHERE jr.name = 'Data Analyst';


-- =========================================================
-- 4. CLOUD / DEVOPS DEMAND
-- =========================================================

INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Cloud Engineer',
    'Cloud Infrastructure India',
    'Full-time',
    1,
    4,
    8,
    'industry_demo',
    NOW() - INTERVAL '4 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Mumbai Suburban'
WHERE jr.name = 'Cloud Engineer';


INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'DevOps Engineer',
    'Platform Engineering Ltd',
    'Full-time',
    1,
    5,
    7,
    'industry_demo',
    NOW() - INTERVAL '5 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
WHERE jr.name = 'DevOps Engineer';


-- =========================================================
-- 5. CYBERSECURITY DEMAND
-- =========================================================

INSERT INTO job_postings (
    job_role_id,
    district_id,
    title,
    company_name,
    employment_type,
    experience_min,
    experience_max,
    openings,
    source,
    posted_at
)
SELECT
    jr.id,
    d.id,
    'Cybersecurity Analyst',
    'SecureNet Technologies',
    'Full-time',
    0,
    3,
    6,
    'industry_demo',
    NOW() - INTERVAL '9 days'
FROM job_roles jr
JOIN districts d ON d.name = 'Nagpur'
WHERE jr.name = 'Cybersecurity Analyst';


-- =========================================================
-- 6. SKILLS REQUIRED BY SOFTWARE ROLES
-- =========================================================

-- Full Stack Developer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 95
FROM job_postings jp
JOIN skills s ON s.name IN (
    'JavaScript',
    'React',
    'Node.js',
    'SQL',
    'REST API',
    'Git'
)
WHERE jp.title = 'Full Stack Developer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Software Developer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 75, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Java',
    'SQL',
    'Git',
    'Problem Solving'
)
WHERE jp.title = 'Software Developer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Backend Developer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Node.js',
    'REST API',
    'PostgreSQL',
    'Docker',
    'Git'
)
WHERE jp.title = 'Backend Developer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Frontend Developer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'JavaScript',
    'TypeScript',
    'React',
    'HTML',
    'CSS',
    'Git'
)
WHERE jp.title = 'Frontend Developer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- =========================================================
-- 7. SKILLS REQUIRED BY AI / DATA ROLES
-- =========================================================

-- AI Engineer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 85, 95
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Python',
    'Machine Learning',
    'Generative AI',
    'Natural Language Processing',
    'Git'
)
WHERE jp.title = 'AI Engineer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Machine Learning Engineer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 85, 95
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Python',
    'Machine Learning',
    'Deep Learning',
    'NumPy',
    'Pandas',
    'Git'
)
WHERE jp.title = 'Machine Learning Engineer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Data Scientist
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Python',
    'Machine Learning',
    'Pandas',
    'NumPy',
    'SQL',
    'Data Analysis'
)
WHERE jp.title = 'Data Scientist'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- Data Analyst
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 75, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'SQL',
    'Python',
    'Pandas',
    'Data Analysis',
    'Power BI'
)
WHERE jp.title = 'Data Analyst'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- =========================================================
-- 8. CLOUD / DEVOPS SKILLS
-- =========================================================

-- Cloud Engineer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'AWS',
    'Docker',
    'Kubernetes',
    'CI/CD',
    'Linux'
)
WHERE jp.title = 'Cloud Engineer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- DevOps Engineer
INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 85, 95
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Docker',
    'Kubernetes',
    'AWS',
    'CI/CD',
    'Git'
)
WHERE jp.title = 'DevOps Engineer'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- =========================================================
-- 9. CYBERSECURITY SKILLS
-- =========================================================

INSERT INTO job_posting_skills (
    job_posting_id,
    skill_id,
    required_level,
    importance
)
SELECT jp.id, s.id, 80, 90
FROM job_postings jp
JOIN skills s ON s.name IN (
    'Cybersecurity',
    'Network Security',
    'Ethical Hacking',
    'Problem Solving'
)
WHERE jp.title = 'Cybersecurity Analyst'
ON CONFLICT (job_posting_id, skill_id) DO NOTHING;


-- =========================================================
-- 10. EMPLOYER VALIDATION SIGNALS
-- =========================================================

INSERT INTO employer_surveys (
    job_role_id,
    district_id,
    skill_id,
    demand_level,
    shortage_level,
    future_relevance,
    response
)
SELECT
    jr.id,
    d.id,
    s.id,
    92,
    84,
    96,
    'Strong industry demand and increasing future relevance.'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
JOIN skills s ON s.name = 'Generative AI'
WHERE jr.name = 'AI Engineer';


INSERT INTO employer_surveys (
    job_role_id,
    district_id,
    skill_id,
    demand_level,
    shortage_level,
    future_relevance,
    response
)
SELECT
    jr.id,
    d.id,
    s.id,
    90,
    78,
    92,
    'Strong demand for machine learning capabilities.'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
JOIN skills s ON s.name = 'Machine Learning'
WHERE jr.name = 'Machine Learning Engineer';


INSERT INTO employer_surveys (
    job_role_id,
    district_id,
    skill_id,
    demand_level,
    shortage_level,
    future_relevance,
    response
)
SELECT
    jr.id,
    d.id,
    s.id,
    88,
    72,
    90,
    'Cloud and DevOps skills increasingly required.'
FROM job_roles jr
JOIN districts d ON d.name = 'Pune'
JOIN skills s ON s.name = 'Docker'
WHERE jr.name = 'DevOps Engineer';


-- =========================================================
-- 11. CALCULATE AGGREGATED SKILL DEMAND
-- =========================================================

INSERT INTO skill_demand_scores (
    skill_id,
    job_role_id,
    district_id,
    demand_score,
    growth_score,
    shortage_score,
    employer_validation_score,
    demand_count
)
SELECT
    jps.skill_id,
    jp.job_role_id,
    jp.district_id,

    LEAST(
        100,
        (
            SUM(jp.openings * jps.importance)
            / NULLIF(SUM(jp.openings), 0)
        )
    ) AS demand_score,

    LEAST(
        100,
        (
            COUNT(*) * 8
        )
    ) AS growth_score,

    COALESCE(
        AVG(es.shortage_level),
        50
    ) AS shortage_score,

    COALESCE(
        AVG(es.demand_level),
        50
    ) AS employer_validation_score,

    COUNT(*) AS demand_count

FROM job_postings jp

JOIN job_posting_skills jps
    ON jps.job_posting_id = jp.id

LEFT JOIN employer_surveys es
    ON es.skill_id = jps.skill_id
    AND (
        es.job_role_id = jp.job_role_id
        OR es.job_role_id IS NULL
    )

GROUP BY
    jps.skill_id,
    jp.job_role_id,
    jp.district_id

ON CONFLICT (skill_id, job_role_id, district_id)
DO UPDATE SET
    demand_score = EXCLUDED.demand_score,
    growth_score = EXCLUDED.growth_score,
    shortage_score = EXCLUDED.shortage_score,
    employer_validation_score = EXCLUDED.employer_validation_score,
    demand_count = EXCLUDED.demand_count,
    calculated_at = NOW();


-- =========================================================
-- END
-- =========================================================