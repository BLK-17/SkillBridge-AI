-- Separate student activity from market/evidence metadata refreshes.
ALTER TABLE roadmap_nodes ADD COLUMN IF NOT EXISTS activity_at TIMESTAMPTZ;
