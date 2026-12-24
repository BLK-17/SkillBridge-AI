-- =========================================================
-- 042_mock_interview_rubric_and_remediation.sql
-- Additive, idempotent migration for Module 2:
--   * Timed rubric interview session metadata (language, question count,
--     duration_minutes, server-authoritative expires_at, coding_problem_id,
--     assessment_verification_level distinguishing AI-assisted vs proctored)
--   * Question type / coding problem slug / topic tags on interview_questions
--   * Coding judge submission link & language on interview_responses
--   * Remediation task priority, rubric criterion, trigger score & dedupe index
--   * Seeded configurable rubric templates (v2) for DSA, System Design, Behavioral
-- =========================================================

-- 1. Extended interview_sessions metadata
ALTER TABLE interview_sessions
    ADD COLUMN IF NOT EXISTS preferred_language TEXT,
    ADD COLUMN IF NOT EXISTS target_question_count INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS coding_problem_id UUID REFERENCES coding_problems(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS assessment_verification_level TEXT NOT NULL DEFAULT 'ai_assisted',
    ADD COLUMN IF NOT EXISTS remediation_generated_at TIMESTAMPTZ;

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_target_question_count_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_target_question_count_check
    CHECK (target_question_count BETWEEN 1 AND 10);

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_duration_minutes_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_duration_minutes_check
    CHECK (duration_minutes BETWEEN 5 AND 120);

ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_verification_level_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_verification_level_check
    CHECK (assessment_verification_level IN ('ai_assisted', 'server_verified', 'proctored_verified'));

CREATE INDEX IF NOT EXISTS idx_interview_sessions_user_type_status
    ON interview_sessions(user_id, interview_type, status, created_at DESC);

-- 2. Extended interview_questions metadata
ALTER TABLE interview_questions
    ADD COLUMN IF NOT EXISTS question_type TEXT NOT NULL DEFAULT 'conceptual',
    ADD COLUMN IF NOT EXISTS coding_problem_slug TEXT,
    ADD COLUMN IF NOT EXISTS topic TEXT;

ALTER TABLE interview_questions DROP CONSTRAINT IF EXISTS interview_questions_question_type_check;
ALTER TABLE interview_questions ADD CONSTRAINT interview_questions_question_type_check
    CHECK (question_type IN ('conceptual', 'dsa_coding', 'system_design', 'behavioral', 'follow_up'));

-- 3. Extended interview_responses coding judge link
ALTER TABLE interview_responses
    ADD COLUMN IF NOT EXISTS coding_submission_id UUID REFERENCES coding_submissions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS code_language TEXT,
    ADD COLUMN IF NOT EXISTS follow_up_parent_id UUID REFERENCES interview_questions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_interview_responses_coding_submission
    ON interview_responses(coding_submission_id)
    WHERE coding_submission_id IS NOT NULL;

-- 4. Remediation task priority, rubric criterion linkage & active deduplication
ALTER TABLE remediation_tasks
    ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium',
    ADD COLUMN IF NOT EXISTS rubric_criterion TEXT,
    ADD COLUMN IF NOT EXISTS trigger_score NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

ALTER TABLE remediation_tasks DROP CONSTRAINT IF EXISTS remediation_tasks_priority_check;
ALTER TABLE remediation_tasks ADD CONSTRAINT remediation_tasks_priority_check
    CHECK (priority IN ('low', 'medium', 'high', 'critical'));

ALTER TABLE remediation_tasks DROP CONSTRAINT IF EXISTS remediation_tasks_trigger_score_check;
ALTER TABLE remediation_tasks ADD CONSTRAINT remediation_tasks_trigger_score_check
    CHECK (trigger_score IS NULL OR (trigger_score >= 0 AND trigger_score <= 100));

CREATE UNIQUE INDEX IF NOT EXISTS idx_remediation_tasks_student_dedupe
    ON remediation_tasks(student_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL AND status IN ('pending', 'in_progress');

-- 5. Seed configurable default rubric templates (version v2, weights sum to 100)
INSERT INTO interview_rubric_templates (interview_type, target_role, version, criteria, is_active)
VALUES
(
    'DSA',
    'default',
    'v2',
    '[
        {"key":"problem_understanding","label":"Problem Understanding","weight":10,"description":"Clarifies constraints, inputs, outputs, and core problem structure."},
        {"key":"correctness","label":"Correctness","weight":30,"description":"Produces accurate outputs across sample and hidden test cases."},
        {"key":"time_complexity","label":"Time Complexity","weight":20,"description":"Selects an efficient algorithm and accurately states Big-O runtime."},
        {"key":"space_complexity","label":"Space Complexity","weight":10,"description":"Minimizes auxiliary memory and analyzes space trade-offs."},
        {"key":"code_efficiency","label":"Code Efficiency","weight":20,"description":"Clean, modular, readable implementation with idiomatic constructs."},
        {"key":"edge_cases","label":"Edge Cases","weight":10,"description":"Handles empty inputs, boundaries, duplicates, overflow, and nulls."}
    ]'::jsonb,
    TRUE
),
(
    'System Design',
    'default',
    'v2',
    '[
        {"key":"requirement_understanding","label":"Requirement Understanding","weight":15,"description":"Clarifies functional, non-functional requirements, scale, and SLOs."},
        {"key":"architecture_design","label":"Architecture Design","weight":20,"description":"Coherent component boundaries, data flow, and failure isolation."},
        {"key":"scalability","label":"Scalability","weight":20,"description":"Horizontal scaling, partitioning, caching, queues, and load balancing."},
        {"key":"database_api_design","label":"Database & API Design","weight":15,"description":"Sound schema modeling, indexing, contracts, and pagination/idempotency."},
        {"key":"architectural_tradeoffs","label":"Architectural Tradeoffs","weight":20,"description":"Evaluates consistency vs availability, cost, latency, and operational complexity."},
        {"key":"communication","label":"Communication","weight":10,"description":"Clear structured walkthrough of diagrams, bottlenecks, and mitigations."}
    ]'::jsonb,
    TRUE
),
(
    'Behavioral',
    'default',
    'v2',
    '[
        {"key":"relevance","label":"Relevance","weight":20,"description":"Directly answers the prompt with a concrete personal example."},
        {"key":"communication_clarity","label":"Communication Clarity","weight":25,"description":"Concise, articulate explanation free of filler or ambiguity."},
        {"key":"structured_response","label":"Structured Response","weight":20,"description":"Follows STAR (Situation, Task, Action, Result) clearly."},
        {"key":"problem_solving","label":"Problem Solving & Ownership","weight":20,"description":"Demonstrates initiative, sound judgment, measurable outcome, and learning."},
        {"key":"professionalism","label":"Professionalism","weight":15,"description":"Shows empathy, accountability, adaptability, and constructive collaboration."}
    ]'::jsonb,
    TRUE
)
ON CONFLICT (interview_type, target_role, version) DO NOTHING;
