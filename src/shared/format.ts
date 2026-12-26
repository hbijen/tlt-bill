export function formatINR(paise: number, showZeroDecimals = false): string {
  const rupees = paise / 100;
  const hasDecimals = Math.abs(paise % 100) !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals || showZeroDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function formatINRPlain(paise: number): string {
  const rupees = paise / 100;
  const hasDecimals = Math.abs(paise % 100) !== 0;
  return (
    'Rs. ' +
    new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(rupees)
  );
}

export function rupeesToPaise(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (!paise) return '0';
  const r = paise / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

export function formatDateIN(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const part = isoDate.slice(0, 10);
  const [y, m, d] = part.split('-');
  if (!y || !m || !d) return isoDate;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const monthIdx = Number(m) - 1;
  return `${d} ${months[monthIdx] ?? m} ${y}`;
}

export function todayISO(): string {
  const now = new Date();
  // Format in Asia/Kolkata (IST +05:30)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

export function normalizeIndianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 10) return digits;
  return null;
}

export function computeDiscountPaise(
  subtotalPaise: number,
  discountValue: number,
  isAmountDiscount: boolean
): number {
  if (!discountValue || discountValue <= 0) return 0;
  if (isAmountDiscount) {
    return Math.min(subtotalPaise, Math.round(discountValue * 100));
  }
  return Math.min(subtotalPaise, Math.round((subtotalPaise * discountValue) / 100));
}

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  upi: 'UPI',
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  card: 'Card',
  other: 'Other',
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  sent: 'Sent',
  partial: 'Partial',
  paid: 'Paid',
  cancelled: 'Cancelled',
};

export const QUOTE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  sent: 'Sent',
  approved: 'Approved',
  converted: 'Converted',
  cancelled: 'Cancelled',
};

export type ExpenseType = 'ingredient' | 'fulfillment' | 'operating' | 'capital';

export const EXPENSE_TYPE_LABELS: Record<ExpenseType, string> = {
  ingredient: 'Ingredient',
  fulfillment: 'Fulfillment',
  operating: 'Operating',
  capital: 'Capital',
};

export const EXPENSE_CATEGORIES: Record<ExpenseType, string[]> = {
  ingredient: [
    'Dairy & Cream',
    'Chocolate & Cocoa',
    'Flour & Dry Goods',
    'Eggs & Produce',
    'Fruit & Toppings',
    'Packaging & Boxes',
    'Savory / Meat / Fillings',
    'Flavourings & Spices',
  ],
  fulfillment: [
    'Delivery / Transport',
    'Custom Toppers / Boxes',
    'Ribbons & Gift Wrap',
    'Ice Packs / Cold Chain',
    'Order Packaging',
  ],
  operating: [
    'Electricity',
    'Gas / Fuel',
    'Rent',
    'Staff / Helper',
    'Internet & Phone',
    'Cleaning & Maintenance',
    'Marketing & Ads',
    'Software & Fees',
  ],
  capital: [
    'Oven & Appliances',
    'Bakeware & Moulds',
    'Refrigeration',
    'Mixer & Kitchen Tools',
    'Furniture & Setup',
    'Electronics / POS',
  ],
};

export const INGREDIENT_UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack', 'box', 'tray', 'dozen'];
