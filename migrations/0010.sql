-- Existing rows remain NULL. Never backfill trust from content or timestamps.
ALTER TABLE tasks ADD COLUMN input_policy TEXT CHECK(input_policy IN ('live-v1','lab'));
