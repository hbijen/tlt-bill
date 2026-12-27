import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  business_name: text('business_name').notNull().default('My Business'),
  app_name: text('app_name').notNull().default('Billing'),
  tagline: text('tagline').default('GST Billing & Expenses'),
  address1: text('address1').notNull().default(''),
  address2: text('address2').default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  state_code: text('state_code').notNull().default(''),
  postal_code: text('postal_code').notNull().default(''),
  country: text('country').notNull().default('India'),
  phone: text('phone').notNull().default(''),
  email: text('email').default(''),
  website: text('website').default(''),
  gstin: text('gstin').notNull().default(''),
  gst_regime: text('gst_regime').notNull().default('composition'),
  composition_declaration: text('composition_declaration')
    .notNull()
    .default('Composition Taxable Person, not eligible to collect tax on supplies.'),
  logo_r2_key: text('logo_r2_key'),
  qr_logo_r2_key: text('qr_logo_r2_key'),
  upi_id: text('upi_id').default(''),
  upi_include_amount: integer('upi_include_amount').notNull().default(1),
  invoice_number_pattern: text('invoice_number_pattern')
    .notNull()
    .default('INV{$year}{$counter}{$date:d}'),
  invoice_number_counter: integer('invoice_number_counter').notNull().default(1),
  quote_number_pattern: text('quote_number_pattern').notNull().default('{$counter:2}'),
  quote_number_counter: integer('quote_number_counter').notNull().default(1),
  payment_number_pattern: text('payment_number_pattern').notNull().default('{$counter:2}'),
  payment_number_counter: integer('payment_number_counter').notNull().default(1),
  client_number_pattern: text('client_number_pattern').notNull().default('{$counter:4}'),
  client_number_counter: integer('client_number_counter').notNull().default(1),
  default_invoice_terms: text('default_invoice_terms').default(''),
  default_invoice_footer: text('default_invoice_footer').default('Thank you for your business!'),
  default_quote_terms: text('default_quote_terms').default(''),
  default_quote_footer: text('default_quote_footer').default('Thank you for considering us!'),
  default_receipt_footer: text('default_receipt_footer').default('Payment received with thanks.'),
  backup_retention_count: integer('backup_retention_count').notNull().default(5),
  last_backup_hash: text('last_backup_hash'),
  last_backup_at: text('last_backup_at'),
  last_backup_checked_at: text('last_backup_checked_at'),
  data_version: integer('data_version').notNull().default(1),
  last_backup_version: integer('last_backup_version').notNull().default(0),
  audit_retention_months: integer('audit_retention_months').notNull().default(6),
  updated_at: text('updated_at').notNull(),
});

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  role: text('role').notNull(), // 'superadmin' | 'admin' | 'staff'
  code_hash: text('code_hash'),
  pin_hash: text('pin_hash'),
  pin_failed_attempts: integer('pin_failed_attempts').notNull().default(0),
  pin_locked_until: text('pin_locked_until'),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').notNull(),
});

export const inviteCodes = sqliteTable('invite_codes', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  role: text('role').notNull(), // 'admin' | 'staff'
  code_hash: text('code_hash').notNull().unique(),
  code_hint: text('code_hint').notNull(),
  created_by: text('created_by')
    .notNull()
    .references(() => users.id),
  target_user_id: text('target_user_id').references(() => users.id),
  expires_at: text('expires_at'),
  used_at: text('used_at'),
  used_by_session_id: text('used_by_session_id'),
  created_at: text('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  user_id: text('user_id')
    .notNull()
    .references(() => users.id),
  token_hash: text('token_hash').notNull().unique(),
  pin_unlock_hash: text('pin_unlock_hash'),
  label: text('label').notNull(),
  user_agent: text('user_agent'),
  created_at: text('created_at').notNull(),
  last_used_at: text('last_used_at').notNull(),
  revoked_at: text('revoked_at'),
});

export const clients = sqliteTable(
  'clients',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    number: text('number').notNull(),
    name: text('name').notNull(),
    phone: text('phone'),
    email: text('email'),
    address1: text('address1'),
    city: text('city'),
    state: text('state'),
    postal_code: text('postal_code'),
    gstin: text('gstin'),
    private_notes: text('private_notes'),
    balance_paise: integer('balance_paise').notNull().default(0),
    paid_to_date_paise: integer('paid_to_date_paise').notNull().default(0),
    invoice_count: integer('invoice_count').notNull().default(0),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    nameIdx: index('idx_clients_name').on(table.name),
    phoneIdx: index('idx_clients_phone').on(table.phone),
  })
);

export const clientContacts = sqliteTable(
  'client_contacts',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    client_id: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    first_name: text('first_name'),
    last_name: text('last_name'),
    phone: text('phone'),
    email: text('email'),
    is_primary: integer('is_primary').notNull().default(0),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    clientIdx: index('idx_client_contacts_client').on(table.client_id),
  })
);

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    name: text('name').notNull(),
    notes: text('notes'),
    price_paise: integer('price_paise').notNull().default(0),
    default_qty: real('default_qty').notNull().default(1),
    tag: text('tag'),
    hsn_code: text('hsn_code'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    nameIdx: index('idx_products_name').on(table.name),
  })
);

export const quotes = sqliteTable(
  'quotes',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    client_id: text('client_id')
      .notNull()
      .references(() => clients.id),
    converted_invoice_id: text('converted_invoice_id'),
    number: text('number').notNull().unique(),
    status: text('status').notNull(), // 'draft' | 'sent' | 'approved' | 'converted' | 'cancelled'
    issue_date: text('issue_date').notNull(),
    valid_until: text('valid_until'),
    subtotal_paise: integer('subtotal_paise').notNull().default(0),
    discount_value: real('discount_value').notNull().default(0),
    is_amount_discount: integer('is_amount_discount').notNull().default(1),
    discount_paise: integer('discount_paise').notNull().default(0),
    total_paise: integer('total_paise').notNull().default(0),
    deposit_requested_paise: integer('deposit_requested_paise').notNull().default(0),
    public_notes: text('public_notes'),
    private_notes: text('private_notes'),
    terms: text('terms'),
    share_token: text('share_token').notNull().unique(),
    pdf_r2_key: text('pdf_r2_key'),
    pdf_generated_at: text('pdf_generated_at'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    clientIdx: index('idx_quotes_client').on(table.client_id),
  })
);

export const quoteItems = sqliteTable(
  'quote_items',
  {
    id: text('id').primaryKey(),
    quote_id: text('quote_id')
      .notNull()
      .references(() => quotes.id, { onDelete: 'cascade' }),
    product_id: text('product_id'),
    sort_order: integer('sort_order').notNull().default(0),
    name: text('name').notNull(),
    notes: text('notes'),
    unit_price_paise: integer('unit_price_paise').notNull().default(0),
    quantity: real('quantity').notNull().default(1),
    tag: text('tag'),
    line_total_paise: integer('line_total_paise').notNull().default(0),
  },
  (table) => ({
    quoteIdx: index('idx_quote_items_quote').on(table.quote_id),
  })
);

export const invoices = sqliteTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    client_id: text('client_id')
      .notNull()
      .references(() => clients.id),
    quote_id: text('quote_id').references(() => quotes.id),
    number: text('number').notNull().unique(),
    status: text('status').notNull(), // 'draft' | 'sent' | 'partial' | 'paid' | 'cancelled'
    issue_date: text('issue_date').notNull(),
    due_date: text('due_date'),
    subtotal_paise: integer('subtotal_paise').notNull().default(0),
    discount_value: real('discount_value').notNull().default(0),
    is_amount_discount: integer('is_amount_discount').notNull().default(1),
    discount_paise: integer('discount_paise').notNull().default(0),
    tax_mode: text('tax_mode').notNull().default('composition'),
    total_paise: integer('total_paise').notNull().default(0),
    deposit_requested_paise: integer('deposit_requested_paise').notNull().default(0),
    paid_paise: integer('paid_paise').notNull().default(0),
    balance_paise: integer('balance_paise').notNull().default(0),
    tag: text('tag'),
    event_name: text('event_name'),
    public_notes: text('public_notes'),
    private_notes: text('private_notes'),
    terms: text('terms'),
    share_token: text('share_token').notNull().unique(),
    pdf_r2_key: text('pdf_r2_key'),
    pdf_generated_at: text('pdf_generated_at'),
    created_by_id: text('created_by_id'),
    created_by_label: text('created_by_label'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    clientIdx: index('idx_invoices_client').on(table.client_id),
    statusIdx: index('idx_invoices_status').on(table.status),
    issueDateIdx: index('idx_invoices_issue_date').on(table.issue_date),
  })
);

export const invoiceItems = sqliteTable(
  'invoice_items',
  {
    id: text('id').primaryKey(),
    invoice_id: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    product_id: text('product_id'),
    sort_order: integer('sort_order').notNull().default(0),
    name: text('name').notNull(),
    notes: text('notes'),
    unit_price_paise: integer('unit_price_paise').notNull().default(0),
    quantity: real('quantity').notNull().default(1),
    tag: text('tag'),
    hsn_code: text('hsn_code'),
    tax_rate_bps: integer('tax_rate_bps').notNull().default(0),
    line_total_paise: integer('line_total_paise').notNull().default(0),
  },
  (table) => ({
    invoiceIdx: index('idx_invoice_items_invoice').on(table.invoice_id),
  })
);

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    client_id: text('client_id')
      .notNull()
      .references(() => clients.id),
    number: text('number').notNull().unique(),
    amount_paise: integer('amount_paise').notNull(),
    applied_paise: integer('applied_paise').notNull().default(0),
    payment_date: text('payment_date').notNull(),
    mode: text('mode').notNull().default('other'), // 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other'
    reference: text('reference'),
    notes: text('notes'),
    share_token: text('share_token').notNull().unique(),
    receipt_r2_key: text('receipt_r2_key'),
    receipt_generated_at: text('receipt_generated_at'),
    created_by_id: text('created_by_id'),
    created_by_label: text('created_by_label'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    clientIdx: index('idx_payments_client').on(table.client_id),
    dateIdx: index('idx_payments_date').on(table.payment_date),
  })
);

export const paymentAllocations = sqliteTable(
  'payment_allocations',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    payment_id: text('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    invoice_id: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    amount_paise: integer('amount_paise').notNull(),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
  },
  (table) => ({
    invoiceIdx: index('idx_payment_allocations_invoice').on(table.invoice_id),
    paymentIdx: index('idx_payment_allocations_payment').on(table.payment_id),
  })
);

export const ledgerEntries = sqliteTable(
  'ledger_entries',
  {
    id: text('id').primaryKey(),
    legacy_id: integer('legacy_id').unique(),
    client_id: text('client_id')
      .notNull()
      .references(() => clients.id),
    entity_type: text('entity_type').notNull(),
    entity_id: text('entity_id').notNull(),
    adjustment_paise: integer('adjustment_paise').notNull(),
    balance_after_paise: integer('balance_after_paise').notNull(),
    notes: text('notes'),
    created_at: text('created_at').notNull(),
  },
  (table) => ({
    clientCreatedIdx: index('idx_ledger_entries_client_created').on(
      table.client_id,
      table.created_at
    ),
  })
);

export const expenses = sqliteTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    expense_type: text('expense_type').notNull(), // 'ingredient' | 'fulfillment' | 'operating' | 'capital'
    category: text('category').notNull(),
    title: text('title').notNull(),
    vendor_name: text('vendor_name'),
    amount_paise: integer('amount_paise').notNull(),
    expense_date: text('expense_date').notNull(),
    payment_mode: text('payment_mode').notNull().default('upi'), // 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other'
    reference: text('reference'),
    invoice_id: text('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    quantity: real('quantity'),
    unit: text('unit'),
    notes: text('notes'),
    receipt_r2_key: text('receipt_r2_key'),
    receipt_content_type: text('receipt_content_type'),
    recurring_id: text('recurring_id'),
    created_by_id: text('created_by_id'),
    created_by_label: text('created_by_label'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => ({
    dateIdx: index('idx_expenses_date').on(table.expense_date),
    typeIdx: index('idx_expenses_type').on(table.expense_type),
    invoiceIdx: index('idx_expenses_invoice').on(table.invoice_id),
    vendorIdx: index('idx_expenses_vendor').on(table.vendor_name),
    recurringIdx: index('idx_expenses_recurring').on(table.recurring_id, table.expense_date),
  })
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actor_user_id: text('actor_user_id'),
    actor_label: text('actor_label').notNull(),
    actor_role: text('actor_role').notNull(),
    action: text('action').notNull(),
    entity_type: text('entity_type').notNull(),
    entity_id: text('entity_id'),
    summary: text('summary').notNull(),
    created_at: text('created_at').notNull(),
  },
  (table) => ({
    createdIdx: index('idx_audit_logs_created').on(table.created_at),
    entityIdx: index('idx_audit_logs_entity').on(table.entity_type, table.entity_id),
  })
);

export const loginRateLimits = sqliteTable('login_rate_limits', {
  key: text('key').primaryKey(),
  attempts: integer('attempts').notNull().default(0),
  window_start: text('window_start').notNull(),
  locked_until: text('locked_until'),
});

export const recurringExpenses = sqliteTable('recurring_expenses', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  expense_type: text('expense_type').notNull().default('operating'),
  category: text('category').notNull(),
  vendor_name: text('vendor_name'),
  default_amount_paise: integer('default_amount_paise').notNull(),
  payment_mode: text('payment_mode').notNull().default('upi'),
  day_of_month: integer('day_of_month').notNull().default(1),
  notes: text('notes'),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});
