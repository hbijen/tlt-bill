ALTER TABLE settings ADD COLUMN audit_retention_months INTEGER NOT NULL DEFAULT 6;
ALTER TABLE clients ADD COLUMN invoice_count INTEGER NOT NULL DEFAULT 0;

UPDATE clients
SET invoice_count = (
  SELECT COUNT(*) FROM invoices i WHERE i.client_id = clients.id AND i.deleted_at IS NULL
);
