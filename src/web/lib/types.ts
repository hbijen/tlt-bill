export interface AuthUser {
  id: string;
  label: string;
  role: 'superadmin' | 'admin' | 'staff';
}

export interface PublicBranding {
  business_name: string;
  app_name: string;
  tagline: string | null;
  logo_r2_key: string | null;
}

export interface Settings {
  id: number;
  business_name: string;
  app_name?: string;
  tagline?: string | null;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  state_code: string;
  postal_code: string;
  country: string;
  phone: string;
  email: string | null;
  website: string | null;
  gstin: string;
  gst_regime: 'composition' | 'regular' | 'non_gst';
  composition_declaration: string;
  logo_r2_key: string | null;
  qr_logo_r2_key?: string | null;
  upi_id?: string | null;
  upi_include_amount?: number;
  invoice_number_pattern: string;
  invoice_number_counter: number;
  quote_number_pattern: string;
  quote_number_counter: number;
  payment_number_pattern: string;
  payment_number_counter: number;
  client_number_pattern: string;
  client_number_counter: number;
  default_invoice_terms: string | null;
  default_invoice_footer: string | null;
  default_quote_terms: string | null;
  default_quote_footer: string | null;
  default_receipt_footer: string | null;
  backup_retention_count: number;
  last_backup_at: string | null;
  last_backup_checked_at: string | null;
  data_version?: number;
  last_backup_version?: number;
  audit_retention_months?: number;
  updated_at: string;
}

export interface Client {
  id: string;
  legacy_id: number | null;
  number: string;
  name: string;
  phone: string | null;
  email: string | null;
  address1: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  gstin: string | null;
  private_notes: string | null;
  balance_paise: number;
  paid_to_date_paise: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  invoice_count?: number;
}

export interface ClientContact {
  id: string;
  client_id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  is_primary: number;
}

export interface Product {
  id: string;
  legacy_id: number | null;
  name: string;
  notes: string | null;
  price_paise: number;
  default_qty: number;
  tag: string | null;
  hsn_code: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LineItem {
  id?: string;
  product_id?: string | null;
  sort_order?: number;
  name: string;
  notes?: string | null;
  unit_price_paise: number;
  quantity: number;
  tag?: string | null;
  hsn_code?: string | null;
  tax_rate_bps?: number;
  line_total_paise?: number;
}

export interface Invoice {
  id: string;
  legacy_id: number | null;
  client_id: string;
  quote_id: string | null;
  number: string;
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'cancelled';
  issue_date: string;
  due_date: string | null;
  subtotal_paise: number;
  discount_value: number;
  is_amount_discount: number;
  discount_paise: number;
  tax_mode: string;
  total_paise: number;
  deposit_requested_paise: number;
  paid_paise: number;
  balance_paise: number;
  tag: string | null;
  event_name: string | null;
  public_notes: string | null;
  private_notes: string | null;
  terms: string | null;
  share_token: string;
  pdf_r2_key: string | null;
  pdf_generated_at: string | null;
  created_by_label?: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  client_name?: string;
  client_phone?: string | null;
}

export interface Quote {
  id: string;
  legacy_id: number | null;
  client_id: string;
  converted_invoice_id: string | null;
  number: string;
  status: 'draft' | 'sent' | 'approved' | 'converted' | 'cancelled';
  issue_date: string;
  valid_until: string | null;
  subtotal_paise: number;
  discount_value: number;
  is_amount_discount: number;
  discount_paise: number;
  total_paise: number;
  deposit_requested_paise: number;
  public_notes: string | null;
  private_notes: string | null;
  terms: string | null;
  share_token: string;
  pdf_r2_key: string | null;
  pdf_generated_at: string | null;
  created_by_label?: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  client_name?: string;
  client_phone?: string | null;
}

export interface Payment {
  id: string;
  legacy_id: number | null;
  client_id: string;
  number: string;
  amount_paise: number;
  applied_paise: number;
  payment_date: string;
  mode: 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other';
  reference: string | null;
  notes: string | null;
  share_token: string;
  receipt_r2_key: string | null;
  receipt_generated_at: string | null;
  created_by_label?: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  allocated_paise?: number;
  client_name?: string;
  client_phone?: string | null;
  invoice_numbers?: string | null;
}

export interface LedgerEntry {
  id: string;
  client_id: string;
  entity_type: string;
  entity_id: string;
  adjustment_paise: number;
  balance_after_paise: number;
  notes: string | null;
  created_at: string;
}

export interface InviteCode {
  id: string;
  label: string;
  role: 'admin' | 'staff';
  code_hint: string;
  expires_at: string | null;
  used_at: string | null;
  used_by_session_id: string | null;
  created_at: string;
}

export interface SessionRecord {
  id: string;
  label: string;
  user_agent: string | null;
  created_at: string;
  last_used_at: string;
  revoked_at: string | null;
  user_label: string;
  user_role: string;
  has_pin?: number;
}

export interface ManagedUser {
  id: string;
  label: string;
  role: 'admin' | 'staff';
  is_active: number;
  has_pin: number;
  active_sessions: number;
  last_active_at: string | null;
  pending_code_hint: string | null;
  created_at: string;
}

export interface Expense {
  id: string;
  expense_type: 'ingredient' | 'fulfillment' | 'operating' | 'capital';
  category: string;
  title: string;
  vendor_name: string | null;
  amount_paise: number;
  expense_date: string;
  payment_mode: 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other';
  reference: string | null;
  invoice_id: string | null;
  quantity: number | null;
  unit: string | null;
  notes: string | null;
  receipt_r2_key: string | null;
  receipt_content_type: string | null;
  recurring_id?: string | null;
  created_by_label?: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  invoice_number?: string | null;
  client_name?: string | null;
}

export interface ExpenseSummary {
  ingredientPaise: number;
  fulfillmentPaise: number;
  operatingPaise: number;
  capitalPaise: number;
  electricityPaise: number;
  operatingTotalPaise: number;
  totalPaise: number;
}

export interface ReportData {
  range: { from: string | null; to: string | null };
  summary: {
    invoiceCount: number;
    billedPaise: number;
    discountPaise: number;
    outstandingPaise: number;
    paymentCount: number;
    collectedPaise: number;
    ingredientPaise: number;
    fulfillmentPaise: number;
    operatingPaise: number;
    electricityPaise: number;
    capitalPaise: number;
    operatingTotalPaise: number;
    totalExpensesPaise: number;
    operatingProfitPaise: number;
    netCashFlowPaise: number;
    operatingMarginPct: number;
  };
  monthly: {
    month: string;
    invoiceCount: number;
    billedPaise: number;
    collectedPaise: number;
    ingredientPaise: number;
    fulfillmentPaise: number;
    operatingPaise: number;
    capitalPaise: number;
    operatingCostTotalPaise: number;
    operatingProfitPaise: number;
  }[];
  quarterlyTurnover: {
    label: string;
    invoiceCount: number;
    turnoverPaise: number;
  }[];
  expensesByCategory: {
    expense_type: Expense['expense_type'];
    category: string;
    count: number;
    totalPaise: number;
  }[];
  paymentModes: {
    mode: string;
    count: number;
    totalPaise: number;
  }[];
  topItems: {
    name: string;
    totalQty: number;
    totalPaise: number;
    orderCount: number;
  }[];
  topClients: {
    client_id: string;
    client_name: string;
    client_phone: string | null;
    invoiceCount: number;
    totalPaise: number;
    balancePaise: number;
  }[];
}

export interface IngredientSuggestion {
  title: string;
  category: string;
  unit: string | null;
  vendor_name: string | null;
  last_amount_paise: number;
  last_quantity: number | null;
  last_date: string;
  purchase_count: number;
}

export interface IngredientTrend {
  name: string;
  category: string;
  displayUnit: string | null;
  purchaseCount: number;
  totalSpentPaise: number;
  latestDate: string;
  lastVendor: string | null;
  lastUnit: string | null;
  lastQty: number | null;
  lastAmountPaise: number;
  latestUnitPricePaise: number | null;
  previousUnitPricePaise: number | null;
  minUnitPricePaise: number | null;
  maxUnitPricePaise: number | null;
  changePct: number | null;
  history: {
    id: string;
    date: string;
    vendor_name: string | null;
    amount_paise: number;
    quantity: number | null;
    unit: string | null;
    unitPricePaise: number | null;
    displayUnit: string | null;
  }[];
}

export interface RecurringExpense {
  id: string;
  title: string;
  expense_type: Expense['expense_type'];
  category: string;
  vendor_name: string | null;
  default_amount_paise: number;
  payment_mode: Expense['payment_mode'];
  day_of_month: number;
  notes: string | null;
  is_active: number;
  loggedThisMonth: boolean;
  thisMonthExpenseId: string | null;
  thisMonthAmountPaise: number | null;
  thisMonthDate: string | null;
}

export interface AuditLogEntry {
  id: string;
  actor_user_id: string | null;
  actor_label: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface BackupEntry {
  key: string;
  size: number;
  uploaded: string;
  trigger: string;
  totalRows: number;
}
