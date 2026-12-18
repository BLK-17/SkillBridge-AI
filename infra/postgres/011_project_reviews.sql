ALTER TABLE student_project_progress ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES users(id);
ALTER TABLE student_project_progress ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE student_project_progress ADD COLUMN IF NOT EXISTS pilot_consent BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS project_reviews (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 student_id UUID NOT NULL,
 project_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 reviewer_id UUID NOT NULL REFERENCES users(id),
 repository_url TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('approved','changes_requested')),
 rubric_version TEXT NOT NULL DEFAULT 'project-v1',
 rubric JSONB NOT NULL,
 feedback TEXT NOT NULL,
 reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(student_id,project_id,revision),
 FOREIGN KEY(student_id,project_id) REFERENCES student_project_progress(student_id,project_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS project_review_skills (
 review_id UUID NOT NULL REFERENCES project_reviews(id) ON DELETE CASCADE,
 skill_id UUID NOT NULL REFERENCES skills(id),
 score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
 PRIMARY KEY(review_id,skill_id)
);
CREATE INDEX IF NOT EXISTS project_reviewer_queue ON student_project_progress(reviewer_id);
