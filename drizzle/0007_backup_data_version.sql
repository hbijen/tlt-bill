ALTER TABLE settings ADD COLUMN data_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN last_backup_version INTEGER NOT NULL DEFAULT 0;

-- settings: only business/GST/numbering/template columns (ignores backup metadata, retention count, updated_at)
CREATE TRIGGER IF NOT EXISTS trg_dv_settings_au
AFTER UPDATE OF
  business_name,
  address1,
  address2,
  city,
  state,
  state_code,
  postal_code,
  country,
  phone,
  email,
  website,
  gstin,
  gst_regime,
  composition_declaration,
  logo_r2_key,
  invoice_number_pattern,
  invoice_number_counter,
  quote_number_pattern,
  quote_number_counter,
  payment_number_pattern,
  payment_number_counter,
  client_number_pattern,
  client_number_counter,
  default_invoice_terms,
  default_invoice_footer,
  default_quote_terms,
  default_quote_footer,
  default_receipt_footer
ON settings
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

-- users: ignores pin_failed_attempts and pin_locked_until
CREATE TRIGGER IF NOT EXISTS trg_dv_users_ai AFTER INSERT ON users
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_users_au AFTER UPDATE OF label, role, code_hash, pin_hash, is_active ON users
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_users_ad AFTER DELETE ON users
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

-- invoices: ignores pdf_r2_key, pdf_generated_at, updated_at
CREATE TRIGGER IF NOT EXISTS trg_dv_invoices_ai AFTER INSERT ON invoices
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_invoices_au AFTER UPDATE OF
  client_id,
  quote_id,
  number,
  status,
  issue_date,
  due_date,
  subtotal_paise,
  discount_value,
  is_amount_discount,
  discount_paise,
  tax_mode,
  total_paise,
  deposit_requested_paise,
  paid_paise,
  balance_paise,
  tag,
  event_name,
  public_notes,
  private_notes,
  terms,
  share_token,
  deleted_at
ON invoices
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_invoices_ad AFTER DELETE ON invoices
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

-- quotes: ignores pdf_r2_key, pdf_generated_at, updated_at
CREATE TRIGGER IF NOT EXISTS trg_dv_quotes_ai AFTER INSERT ON quotes
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_quotes_au AFTER UPDATE OF
  client_id,
  converted_invoice_id,
  number,
  status,
  issue_date,
  valid_until,
  subtotal_paise,
  discount_value,
  is_amount_discount,
  discount_paise,
  total_paise,
  deposit_requested_paise,
  public_notes,
  private_notes,
  terms,
  share_token,
  deleted_at
ON quotes
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_quotes_ad AFTER DELETE ON quotes
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

-- payments: ignores receipt_r2_key, receipt_generated_at, updated_at
CREATE TRIGGER IF NOT EXISTS trg_dv_payments_ai AFTER INSERT ON payments
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_payments_au AFTER UPDATE OF
  client_id,
  number,
  amount_paise,
  applied_paise,
  payment_date,
  mode,
  reference,
  notes,
  share_token,
  deleted_at
ON payments
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_payments_ad AFTER DELETE ON payments
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

-- Full triggers on core business tables (no triggers on sessions, login_rate_limits, invite_codes, audit_logs)
CREATE TRIGGER IF NOT EXISTS trg_dv_clients_ai AFTER INSERT ON clients
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_clients_au AFTER UPDATE ON clients
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_clients_ad AFTER DELETE ON clients
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_client_contacts_ai AFTER INSERT ON client_contacts
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_client_contacts_au AFTER UPDATE ON client_contacts
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_client_contacts_ad AFTER DELETE ON client_contacts
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_products_ai AFTER INSERT ON products
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_products_au AFTER UPDATE ON products
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_products_ad AFTER DELETE ON products
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_quote_items_ai AFTER INSERT ON quote_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_quote_items_au AFTER UPDATE ON quote_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_quote_items_ad AFTER DELETE ON quote_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_invoice_items_ai AFTER INSERT ON invoice_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_invoice_items_au AFTER UPDATE ON invoice_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_invoice_items_ad AFTER DELETE ON invoice_items
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_payment_allocations_ai AFTER INSERT ON payment_allocations
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_payment_allocations_au AFTER UPDATE ON payment_allocations
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_payment_allocations_ad AFTER DELETE ON payment_allocations
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_ledger_entries_ai AFTER INSERT ON ledger_entries
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_ledger_entries_au AFTER UPDATE ON ledger_entries
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_ledger_entries_ad AFTER DELETE ON ledger_entries
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_expenses_ai AFTER INSERT ON expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_expenses_au AFTER UPDATE ON expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_expenses_ad AFTER DELETE ON expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_dv_recurring_expenses_ai AFTER INSERT ON recurring_expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_recurring_expenses_au AFTER UPDATE ON recurring_expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS trg_dv_recurring_expenses_ad AFTER DELETE ON recurring_expenses
BEGIN
  UPDATE settings SET data_version = data_version + 1 WHERE id = 1;
END;
