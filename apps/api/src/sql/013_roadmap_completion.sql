-- Retain completion timestamps without modifying existing progress or statuses.
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
