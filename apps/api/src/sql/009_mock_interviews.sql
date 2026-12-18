-- MOCK INTERVIEW SESSIONS

CREATE TABLE IF NOT EXISTS interview_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_role TEXT NOT NULL,
    interview_type TEXT NOT NULL,
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    duration TEXT NOT NULL DEFAULT '30 min',
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'terminated')),
    tab_switch_count INTEGER NOT NULL DEFAULT 0,
    overall_score NUMERIC(5,2),
    feedback_summary TEXT,
    weak_skills JSONB DEFAULT '[]'::jsonb,
    exit_warning_count INTEGER NOT NULL DEFAULT 0,
    termination_reason TEXT,
    ended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_interview_sessions_user ON interview_sessions(user_id);

ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'Medium';
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS duration TEXT NOT NULL DEFAULT '30 min';
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS tab_switch_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS exit_warning_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS termination_reason TEXT;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;
ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_status_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_status_check CHECK (status IN ('in_progress', 'completed', 'terminated'));

CREATE TABLE IF NOT EXISTS interview_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    category TEXT,
    order_index INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_interview_questions_session ON interview_questions(session_id, order_index);

CREATE TABLE IF NOT EXISTS interview_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES interview_questions(id) ON DELETE CASCADE,
    response_text TEXT NOT NULL,
    feedback TEXT,
    score NUMERIC(5,2),
    weak_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE interview_responses ADD COLUMN IF NOT EXISTS weak_skills JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_interview_responses_session ON interview_responses(session_id, created_at);

DROP TRIGGER IF EXISTS interview_sessions_updated_at ON interview_sessions;
CREATE TRIGGER interview_sessions_updated_at
BEFORE UPDATE ON interview_sessions
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
