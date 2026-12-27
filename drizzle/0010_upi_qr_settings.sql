ALTER TABLE settings ADD COLUMN upi_id TEXT DEFAULT '';
ALTER TABLE settings ADD COLUMN upi_include_amount INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN qr_logo_r2_key TEXT;

DROP TRIGGER IF EXISTS trg_dv_settings_au;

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
  qr_logo_r2_key,
  upi_id,
  upi_include_amount,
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
