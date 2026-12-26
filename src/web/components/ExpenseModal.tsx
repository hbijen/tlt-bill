import React, { useState } from 'react';
import { Loader2, Paperclip, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_TYPE_LABELS,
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
import type { Expense } from '../lib/types';

interface ExpenseModalProps {
  onClose: () => void;
  existing?: Expense | null;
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
  defaultType = 'ingredient',
  defaultInvoiceId = null,
  defaultInvoiceLabel = null,
}: ExpenseModalProps) {
  const isEdit = Boolean(existing);
  const [expenseType, setExpenseType] = useState<ExpenseType>(
    existing?.expense_type ?? defaultType
  );
  const [category, setCategory] = useState<string>(
    existing?.category ?? EXPENSE_CATEGORIES[existing?.expense_type ?? defaultType][0]
  );
  const [title, setTitle] = useState(existing?.title ?? '');
  const [amountRupees, setAmountRupees] = useState(
    existing ? paiseToRupeesInput(existing.amount_paise) : ''
  );
  const [expenseDate, setExpenseDate] = useState(existing?.expense_date ?? todayISO());
  const [vendorName, setVendorName] = useState(existing?.vendor_name ?? '');
  const [paymentMode, setPaymentMode] = useState<Expense['payment_mode']>(
    existing?.payment_mode ?? 'upi'
  );
  const [reference, setReference] = useState(existing?.reference ?? '');
  const [invoiceId, setInvoiceId] = useState<string>(
    existing?.invoice_id ?? defaultInvoiceId ?? ''
  );
  const [quantity, setQuantity] = useState(
    existing?.quantity !== null && existing?.quantity !== undefined
      ? String(existing.quantity)
      : ''
  );
  const [unit, setUnit] = useState(existing?.unit ?? 'kg');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const { data: metaData } = useExpenseMeta();
  const { data: recentInvoices } = useInvoices({ limit: 40, status: 'all' });
  const createExpense = useCreateExpenseMutation();
  const updateExpense = useUpdateExpenseMutation();
  const uploadReceipt = useUploadExpenseReceiptMutation();

  const busy = createExpense.isPending || updateExpense.isPending || uploadReceipt.isPending;

  function handleTypeSwitch(t: ExpenseType) {
    setExpenseType(t);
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
        // Keep date, vendor, type, payment mode for fast market-bill entry
        setTitle('');
        setAmountRupees('');
        setQuantity('');
        setReference('');
        setNotes('');
        setReceiptFile(null);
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
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] border border-[#E6DDD0] shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-[#E6DDD0] bg-white rounded-t-3xl">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#3B2314]">
              {isEdit ? 'Edit Expense' : 'Log Expense'}
            </h3>
            <p className="text-xs text-[#7C6A5C]">
              {defaultInvoiceLabel
                ? `Linked to ${defaultInvoiceLabel}`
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
          className="p-5 space-y-4"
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

          {/* Item / Title */}
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              Item / Description *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                expenseType === 'ingredient'
                  ? 'e.g. Amul Butter / Dark Couverture'
                  : expenseType === 'operating'
                    ? 'e.g. MSPDCL Electricity Bill (Dec)'
                    : expenseType === 'capital'
                      ? 'e.g. Deck Oven / Stand Mixer'
                      : 'e.g. Delivery rider / Custom cake topper'
              }
              className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm"
              required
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
                  Quantity (optional)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="e.g. 2.5"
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
              placeholder="e.g. Classic Wholesale / MSPDCL"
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
            {!isEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={() => save(true)}
                className="flex-1 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] py-2.5 px-3 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Save & Add Another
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
