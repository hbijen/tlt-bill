ALTER TABLE settings ADD COLUMN backup_retention_count INTEGER NOT NULL DEFAULT 5;
ALTER TABLE settings ADD COLUMN last_backup_hash TEXT;
ALTER TABLE settings ADD COLUMN last_backup_at TEXT;
ALTER TABLE settings ADD COLUMN last_backup_checked_at TEXT;
