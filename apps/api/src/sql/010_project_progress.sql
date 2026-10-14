CREATE TABLE IF NOT EXISTS student_project_progress (
 student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL,
 tasks JSONB NOT NULL DEFAULT '{}'::jsonb,
 repository_url TEXT,
 submitted_at TIMESTAMPTZ,
 PRIMARY KEY(student_id, project_id)
);