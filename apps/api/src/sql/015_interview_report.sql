-- Persist feedback atomically with completion so a lost response can be recovered.
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS evaluation_report JSONB;
