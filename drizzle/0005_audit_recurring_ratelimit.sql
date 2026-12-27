CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_label TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS login_rate_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);

CREATE TABLE IF NOT EXISTS recurring_expenses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  expense_type TEXT NOT NULL DEFAULT 'operating',
  category TEXT NOT NULL,
  vendor_name TEXT,
  default_amount_paise INTEGER NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'upi',
  day_of_month INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE invoices ADD COLUMN created_by_id TEXT;
ALTER TABLE invoices ADD COLUMN created_by_label TEXT;

ALTER TABLE payments ADD COLUMN created_by_id TEXT;
ALTER TABLE payments ADD COLUMN created_by_label TEXT;

ALTER TABLE expenses ADD COLUMN created_by_id TEXT;
ALTER TABLE expenses ADD COLUMN created_by_label TEXT;
ALTER TABLE expenses ADD COLUMN recurring_id TEXT;

CREATE INDEX IF NOT EXISTS idx_expenses_recurring ON expenses(recurring_id, expense_date DESC);
