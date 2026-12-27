ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invite_codes ADD COLUMN target_user_id TEXT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS idx_invite_codes_target_user ON invite_codes(target_user_id);
