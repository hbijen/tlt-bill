CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  expense_type TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  vendor_name TEXT,
  amount_paise INTEGER NOT NULL,
  expense_date TEXT NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'upi',
  reference TEXT,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
  quantity REAL,
  unit TEXT,
  notes TEXT,
  receipt_r2_key TEXT,
  receipt_content_type TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_type ON expenses(expense_type);
CREATE INDEX IF NOT EXISTS idx_expenses_invoice ON expenses(invoice_id);
CREATE INDEX IF NOT EXISTS idx_expenses_vendor ON expenses(vendor_name);
