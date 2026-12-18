-- Backward-compatible: retain existing text feedback and completed reports.
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS experience_level TEXT NOT NULL DEFAULT 'Student';
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS experience_context TEXT NOT NULL DEFAULT '';
ALTER TABLE interview_questions ADD COLUMN IF NOT EXISTS generation_source TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE interview_responses ADD COLUMN IF NOT EXISTS evaluation JSONB;
ALTER TABLE interview_responses ADD COLUMN IF NOT EXISTS generation_source TEXT NOT NULL DEFAULT 'legacy';
