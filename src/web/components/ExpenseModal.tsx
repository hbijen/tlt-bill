import React, { useMemo, useState } from 'react';
import { Loader2, Paperclip, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_TYPE_LABELS,
  formatDateIN,
  formatINR,
  INGREDIENT_UNITS,
  paiseToRupeesInput,
  rupeesToPaise,
  todayISO,
  type ExpenseType,
} from '../../shared/format';
import {
  useCreateExpenseMutation,
  useExpenseMeta,
  useInvoices,
  useUpdateExpenseMutation,
  useUploadExpenseReceiptMutation,
} from '../hooks/useApi';
import type { Expense, IngredientSuggestion } from '../lib/types';

export interface ExpensePrefill {
  expense_type?: ExpenseType;
  category?: string;
  title?: string;
  vendor_name?: string | null;
  amount_paise?: number;
  payment_mode?: Expense['payment_mode'];
  quantity?: number | null;
  unit?: string | null;
  recurring_id?: string | null;
  notes?: string | null;
  isRepeat?: boolean;
  sourceDate?: string | null;
}

interface ExpenseModalProps {
  onClose: () => void;
  existing?: Expense | null;
  prefill?: ExpensePrefill | null;
  defaultType?: ExpenseType;
  defaultInvoiceId?: string | null;
  defaultInvoiceLabel?: string | null;
}

const EXPENSE_TYPES: ExpenseType[] = ['ingredient', 'fulfillment', 'operating', 'capital'];
const MODES: { id: Expense['payment_mode']; label: string }[] = [
  { id: 'upi', label: 'UPI' },
  { id: 'cash', label: 'Cash' },
  { id: 'bank_transfer', label: 'Bank' },
  { id: 'card', label: 'Card' },
  { id: 'other', label: 'Other' },
];

export function ExpenseModal({
  onClose,
  existing,
  prefill,
  defaultType = 'ingredient',
  defaultInvoiceId = null,
  defaultInvoiceLabel = null,
}: ExpenseModalProps) {
  const isEdit = Boolean(existing);
  const initialType: ExpenseType = existing?.expense_type ?? prefill?.expense_type ?? defaultType;
  const [expenseType, setExpenseType] = useState<ExpenseType>(initialType);
  const [category, setCategory] = useState<string>(
    existing?.category ?? prefill?.category ?? EXPENSE_CATEGORIES[initialType][0]
  );
  const [title, setTitle] = useState(existing?.title ?? prefill?.title ?? '');
  const [showIngSuggestions, setShowIngSuggestions] = useState(false);
  const [lastPickedHint, setLastPickedHint] = useState<string | null>(null);

  const [amountRupees, setAmountRupees] = useState(
    existing
      ? paiseToRupeesInput(existing.amount_paise)
      : prefill?.amount_paise
        ? paiseToRupeesInput(prefill.amount_paise)
        : ''
  );
  const [expenseDate, setExpenseDate] = useState(existing?.expense_date ?? todayISO());
  const [vendorName, setVendorName] = useState(existing?.vendor_name ?? prefill?.vendor_name ?? '');
  const [paymentMode, setPaymentMode] = useState<Expense['payment_mode']>(
    existing?.payment_mode ?? prefill?.payment_mode ?? 'upi'
  );
  const [reference, setReference] = useState(existing?.reference ?? '');
  const [invoiceId, setInvoiceId] = useState<string>(
    existing?.invoice_id ?? defaultInvoiceId ?? ''
  );
  const [quantity, setQuantity] = useState(
    existing?.quantity !== null && existing?.quantity !== undefined
      ? String(existing.quantity)
      : prefill?.quantity
        ? String(prefill.quantity)
        : ''
  );
  const [unit, setUnit] = useState(existing?.unit ?? prefill?.unit ?? 'kg');
  const [notes, setNotes] = useState(existing?.notes ?? prefill?.notes ?? '');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const { data: metaData } = useExpenseMeta();
  const { data: recentInvoices } = useInvoices(
    { limit: 40, status: 'all' },
    expenseType === 'fulfillment' || Boolean(invoiceId)
  );
  const createExpense = useCreateExpenseMutation();
  const updateExpense = useUpdateExpenseMutation();
  const uploadReceipt = useUploadExpenseReceiptMutation();

  const busy = createExpense.isPending || updateExpense.isPending || uploadReceipt.isPending;

  const matchingIngredients = useMemo(() => {
    const list = metaData?.ingredients ?? [];
    if (expenseType !== 'ingredient' || list.length === 0) return [];
    const q = title.trim().toLowerCase();
    if (!q) return list.slice(0, 6);
    return list
      .filter(
        (ing) =>
          ing.title.toLowerCase().includes(q) &&
          ing.title.toLowerCase() !== q
      )
      .slice(0, 6);
  }, [metaData?.ingredients, expenseType, title]);

  function applyIngredientSuggestion(ing: IngredientSuggestion) {
    setTitle(ing.title);
    if (ing.category) setCategory(ing.category);
    if (ing.unit) setUnit(ing.unit);
    if (ing.vendor_name) setVendorName(ing.vendor_name);
    setLastPickedHint(
      `Last paid ${formatINR(ing.last_amount_paise)}${
        ing.last_quantity ? ` for ${ing.last_quantity} ${ing.unit ?? ''}` : ''
      } on ${formatDateIN(ing.last_date)}`
    );
    setShowIngSuggestions(false);
  }

  function handleTypeSwitch(t: ExpenseType) {
    setExpenseType(t);
    setLastPickedHint(null);
    if (!EXPENSE_CATEGORIES[t].includes(category)) {
      setCategory(EXPENSE_CATEGORIES[t][0]);
    }
  }

  async function save(addAnother: boolean) {
    setError(null);
    setSavedToast(null);
    const amountPaise = rupeesToPaise(amountRupees);
    if (!title.trim()) {
      setError('Enter an expense description / item name.');
      return;
    }
    if (!category.trim()) {
      setError('Choose or enter a category.');
      return;
    }
    if (amountPaise <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }

    const qtyNum = quantity.trim() ? parseFloat(quantity) : null;
    const payload = {
      expense_type: expenseType,
      category: category.trim(),
      title: title.trim(),
      vendor_name: vendorName.trim() || null,
      amount_paise: amountPaise,
      expense_date: expenseDate,
      payment_mode: paymentMode,
      reference: reference.trim() || null,
      invoice_id: invoiceId || null,
      recurring_id: existing?.recurring_id ?? prefill?.recurring_id ?? null,
      quantity:
        expenseType === 'ingredient' && qtyNum && Number.isFinite(qtyNum) && qtyNum > 0
          ? qtyNum
          : null,
      unit: expenseType === 'ingredient' && qtyNum ? unit || null : null,
      notes: notes.trim() || null,
    };

    try {
      let savedId: string;
      if (isEdit && existing) {
        const res = await updateExpense.mutateAsync({ id: existing.id, ...payload });
        savedId = res.expense.id;
      } else {
        const res = await createExpense.mutateAsync(payload);
        savedId = res.expense.id;
      }

      if (receiptFile) {
        await uploadReceipt.mutateAsync({ id: savedId, file: receiptFile });
      }

      if (addAnother && !isEdit) {
        setTitle('');
        setAmountRupees('');
        setQuantity('');
        setReference('');
        setNotes('');
        setReceiptFile(null);
        setLastPickedHint(null);
        setSavedToast('Saved! Add the next item below.');
        setTimeout(() => setSavedToast(null), 2500);
      } else {
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save expense');
    }
  }

  const categoryChips = EXPENSE_CATEGORIES[expenseType];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-[1px]">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] border border-[#E6DDD0] shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-[#E6DDD0] bg-white rounded-t-3xl">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#3B2314]">
              {isEdit
                ? 'Edit Expense'
                : prefill?.recurring_id
                  ? 'Log Fixed Monthly Bill'
                  : prefill?.isRepeat
                    ? 'Repeat Expense'
                    : 'Log Expense'}
            </h3>
            <p className="text-xs text-[#7C6A5C]">
              {defaultInvoiceLabel
                ? `Linked to ${defaultInvoiceLabel}`
                : prefill?.isRepeat
                  ? prefill.sourceDate
                    ? `Copied from ${formatDateIN(prefill.sourceDate)} · date set to today (editable)`
                    : 'Copied from past expense · date set to today (editable)'
                  : 'Ingredients, fulfillment, operating & capital costs'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#7C6A5C] hover:bg-[#F1ECE3] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
          className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
        >
          {/* Type Tabs */}
          <div className="grid grid-cols-4 gap-1.5">
            {EXPENSE_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeSwitch(t)}
                className={`rounded-xl py-2 text-xs font-semibold border transition cursor-pointer ${
                  expenseType === t
                    ? 'bg-[#3B2314] text-white border-[#3B2314]'
                    : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
                }`}
              >
                {EXPENSE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          {/* Item / Title with Ingredient Autocomplete */}
          <div className="relative">
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              {expenseType === 'ingredient' ? 'Ingredient Name *' : 'Item / Description *'}
            </label>
            <input
              type="text"
              value={title}
              onFocus={() => setShowIngSuggestions(true)}
              onBlur={() => setTimeout(() => setShowIngSuggestions(false), 160)}
              onChange={(e) => {
                setTitle(e.target.value);
                setLastPickedHint(null);
                setShowIngSuggestions(true);
              }}
              placeholder={
                expenseType === 'ingredient'
                  ? 'Type new or pick past ingredient...'
                  : expenseType === 'operating'
                    ? 'e.g. Monthly Electricity Bill'
                    : expenseType === 'capital'
                      ? 'e.g. Deck Oven / Stand Mixer'
                      : 'e.g. Delivery rider / Custom cake topper'
              }
              className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm"
              required
            />
            {lastPickedHint && (
              <p className="text-[11px] font-medium text-emerald-700 mt-1">{lastPickedHint}</p>
            )}
            {showIngSuggestions && matchingIngredients.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-xl border border-[#E6DDD0] bg-white shadow-lg divide-y divide-[#F1ECE3] max-h-48 overflow-y-auto">
                {matchingIngredients.map((ing) => (
                  <button
                    key={ing.title}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyIngredientSuggestion(ing);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#FAF7F2] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#2A1A10] truncate">{ing.title}</p>
                      <p className="text-[10px] text-[#7C6A5C] truncate">
                        {ing.category}
                        {ing.vendor_name ? ` · ${ing.vendor_name}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#3B2314] tabular-nums shrink-0">
                      {formatINR(ing.last_amount_paise)}
                      {ing.last_quantity ? ` / ${ing.last_quantity}${ing.unit ?? ''}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Category chips + custom */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#5B3A26]">Category</label>
            <div className="flex flex-wrap gap-1.5">
              {categoryChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setCategory(chip)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition cursor-pointer ${
                    category === chip
                      ? 'bg-[#C65D3B] text-white border-[#C65D3B]'
                      : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Or type custom category"
              className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
            />
          </div>

          {/* Amount & Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm font-semibold tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm"
                required
              />
            </div>
          </div>

          {/* Ingredient Quantity & Unit */}
          {expenseType === 'ingredient' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Quantity (for price trend)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="e.g. 500 or 2.5"
                  className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Unit</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
                >
                  {INGREDIENT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Vendor / Shop */}
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              Vendor / Shop (optional)
            </label>
            <input
              list="tlt-expense-vendors"
              type="text"
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="e.g. Wholesale Market / Utility"
              className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
            />
            <datalist id="tlt-expense-vendors">
              {(metaData?.vendors ?? []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>

          {/* Optional Order/Invoice Link */}
          {(expenseType === 'fulfillment' || invoiceId) && (
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Link to Order / Bill (optional)
              </label>
              <select
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
              >
                <option value="">— Not linked to a specific bill —</option>
                {defaultInvoiceId && defaultInvoiceLabel && (
                  <option value={defaultInvoiceId}>{defaultInvoiceLabel}</option>
                )}
                {(recentInvoices?.invoices ?? [])
                  .filter((inv) => inv.id !== defaultInvoiceId)
                  .map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.number} · {inv.client_name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Payment Mode */}
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1.5">
              Payment Mode
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMode(m.id)}
                  className={`rounded-xl py-2 text-xs font-semibold border transition cursor-pointer ${
                    paymentMode === m.id
                      ? 'bg-[#3B2314] text-white border-[#3B2314]'
                      : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Reference & Receipt */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Ref / Bill # (optional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="UTR or vendor bill #"
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Vendor Bill Photo / PDF
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-dashed border-[#D6CBB9] bg-white px-3 py-2 text-xs text-[#5B3A26] hover:bg-[#F1ECE3] cursor-pointer truncate">
                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {receiptFile
                    ? receiptFile.name
                    : existing?.receipt_r2_key
                      ? 'Replace saved bill'
                      : 'Attach image or PDF'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
            />
          </div>

          {savedToast && (
            <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {savedToast}
            </p>
          )}
          {error && <p className="text-xs text-rose-600">{error}</p>}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {!isEdit && !prefill?.recurring_id && !prefill?.isRepeat && (
              <button
                type="button"
                disabled={busy}
                onClick={() => save(true)}
                className="flex-1 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] py-2.5 px-3 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Save &amp; Add Another
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white py-2.5 px-4 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEdit ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
