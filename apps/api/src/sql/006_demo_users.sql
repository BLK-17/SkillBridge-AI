-- SkillBridge demo users
-- Safe to run multiple times.
-- Existing users are not overwritten.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO users (
    email,
    password_hash,
    name,
    role
)
VALUES
(
    'studentdemo@skillbridge.com',
    crypt('Student@123', gen_salt('bf')),
    'Student Demo',
    'student'
),
(
    'collegedemo@skillbridge.com',
    crypt('College@123', gen_salt('bf')),
    'College Demo',
    'college'
),
(
    'industrydemo@skillbridge.com',
    crypt('Industry@123', gen_salt('bf')),
    'Industry Demo',
    'industry'
)
ON CONFLICT (email) DO NOTHING;