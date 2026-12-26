CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY,
  business_name TEXT NOT NULL DEFAULT 'TWINKLE LITTLE TART',
  address1 TEXT NOT NULL DEFAULT 'Lalambung Takhellambam Leikai',
  address2 TEXT DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Imphal',
  state TEXT NOT NULL DEFAULT 'Manipur',
  state_code TEXT NOT NULL DEFAULT '14',
  postal_code TEXT NOT NULL DEFAULT '795001',
  country TEXT NOT NULL DEFAULT 'India',
  phone TEXT NOT NULL DEFAULT '+918974824127',
  email TEXT DEFAULT '',
  website TEXT DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '14AMIPK7007K1Z1',
  gst_regime TEXT NOT NULL DEFAULT 'composition',
  composition_declaration TEXT NOT NULL DEFAULT 'Composition Taxable Person, not eligible to collect tax on supplies.',
  logo_r2_key TEXT,
  invoice_number_pattern TEXT NOT NULL DEFAULT 'TLT{$year}{$counter}{$date:d}',
  invoice_number_counter INTEGER NOT NULL DEFAULT 1,
  quote_number_pattern TEXT NOT NULL DEFAULT '{$counter:2}',
  quote_number_counter INTEGER NOT NULL DEFAULT 1,
  payment_number_pattern TEXT NOT NULL DEFAULT '{$counter:2}',
  payment_number_counter INTEGER NOT NULL DEFAULT 1,
  client_number_pattern TEXT NOT NULL DEFAULT '{$counter:4}',
  client_number_counter INTEGER NOT NULL DEFAULT 1,
  default_invoice_terms TEXT DEFAULT '',
  default_invoice_footer TEXT DEFAULT 'Thank you for ordering from Twinkle Little Tart!',
  default_quote_terms TEXT DEFAULT '',
  default_quote_footer TEXT DEFAULT 'Thank you for considering Twinkle Little Tart!',
  default_receipt_footer TEXT DEFAULT 'Payment received with thanks — Twinkle Little Tart.',
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (id, updated_at) VALUES (1, datetime('now'));

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  role TEXT NOT NULL,
  code_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  role TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT,
  used_at TEXT,
  used_by_session_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address1 TEXT,
  city TEXT,
  state TEXT,
  postal_code TEXT,
  gstin TEXT,
  private_notes TEXT,
  balance_paise INTEGER NOT NULL DEFAULT 0,
  paid_to_date_paise INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS client_contacts (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  first_name TEXT,
  last_name TEXT,
  phone TEXT,
  email TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  name TEXT NOT NULL,
  notes TEXT,
  price_paise INTEGER NOT NULL DEFAULT 0,
  default_qty REAL NOT NULL DEFAULT 1,
  tag TEXT,
  hsn_code TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id),
  converted_invoice_id TEXT,
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  valid_until TEXT,
  subtotal_paise INTEGER NOT NULL DEFAULT 0,
  discount_value REAL NOT NULL DEFAULT 0,
  is_amount_discount INTEGER NOT NULL DEFAULT 1,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  deposit_requested_paise INTEGER NOT NULL DEFAULT 0,
  public_notes TEXT,
  private_notes TEXT,
  terms TEXT,
  share_token TEXT NOT NULL UNIQUE,
  pdf_r2_key TEXT,
  pdf_generated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quote_items (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  product_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  notes TEXT,
  unit_price_paise INTEGER NOT NULL DEFAULT 0,
  quantity REAL NOT NULL DEFAULT 1,
  tag TEXT,
  line_total_paise INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id),
  quote_id TEXT REFERENCES quotes(id),
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  subtotal_paise INTEGER NOT NULL DEFAULT 0,
  discount_value REAL NOT NULL DEFAULT 0,
  is_amount_discount INTEGER NOT NULL DEFAULT 1,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  tax_mode TEXT NOT NULL DEFAULT 'composition',
  total_paise INTEGER NOT NULL DEFAULT 0,
  deposit_requested_paise INTEGER NOT NULL DEFAULT 0,
  paid_paise INTEGER NOT NULL DEFAULT 0,
  balance_paise INTEGER NOT NULL DEFAULT 0,
  tag TEXT,
  event_name TEXT,
  public_notes TEXT,
  private_notes TEXT,
  terms TEXT,
  share_token TEXT NOT NULL UNIQUE,
  pdf_r2_key TEXT,
  pdf_generated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  notes TEXT,
  unit_price_paise INTEGER NOT NULL DEFAULT 0,
  quantity REAL NOT NULL DEFAULT 1,
  tag TEXT,
  hsn_code TEXT,
  tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  line_total_paise INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id),
  number TEXT NOT NULL UNIQUE,
  amount_paise INTEGER NOT NULL,
  applied_paise INTEGER NOT NULL DEFAULT 0,
  payment_date TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'other',
  reference TEXT,
  notes TEXT,
  share_token TEXT NOT NULL UNIQUE,
  receipt_r2_key TEXT,
  receipt_generated_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL,
  deleted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  client_id TEXT NOT NULL REFERENCES clients(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  adjustment_paise INTEGER NOT NULL,
  balance_after_paise INTEGER NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(name);
CREATE INDEX IF NOT EXISTS idx_clients_phone ON clients(phone);
CREATE INDEX IF NOT EXISTS idx_client_contacts_client ON client_contacts(client_id);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_quotes_client ON quotes(client_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_quote ON quote_items(quote_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_issue_date ON invoices(issue_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_client ON payments(client_id);
CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_invoice ON payment_allocations(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_allocations_payment ON payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_client_created ON ledger_entries(client_id, created_at DESC);
