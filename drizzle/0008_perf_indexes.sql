CREATE INDEX IF NOT EXISTS idx_invoices_unpaid
  ON invoices(issue_date DESC)
  WHERE deleted_at IS NULL AND status IN ('sent', 'partial') AND balance_paise > 0;

CREATE INDEX IF NOT EXISTS idx_invoices_active_date
  ON invoices(issue_date DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_invoices_client_active
  ON invoices(client_id, status, balance_paise)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_active_date
  ON payments(payment_date DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_client_active
  ON payments(client_id, amount_paise)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_active_date
  ON expenses(expense_date DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_ingredient_date
  ON expenses(expense_date DESC, created_at DESC)
  WHERE deleted_at IS NULL AND expense_type = 'ingredient';

CREATE INDEX IF NOT EXISTS idx_quotes_active_status
  ON quotes(status, issue_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_clients_active_updated
  ON clients(updated_at DESC, name ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_active_name
  ON products(name ASC)
  WHERE deleted_at IS NULL;
