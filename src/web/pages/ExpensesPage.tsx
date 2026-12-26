import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  EXPENSE_TYPE_LABELS,
  formatDateIN,
  formatINR,
  PAYMENT_MODE_LABELS,
  todayISO,
} from '../../shared/format';
import { useDeleteExpenseMutation, useExpenses } from '../hooks/useApi';
import { ExpenseModal } from '../components/ExpenseModal';
import type { Expense } from '../lib/types';

type PeriodKey = 'this_month' | 'last_month' | 'fy' | 'all' | 'custom';

function getPeriodDates(period: PeriodKey): { from: string; to: string } {
  const today = todayISO();
  const [y, m] = today.split('-').map(Number);
  if (period === 'this_month') {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (period === 'last_month') {
    const prevDate = new Date(Date.UTC(y, m - 2, 1));
    const py = prevDate.getUTCFullYear();
    const pm = prevDate.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const mm = String(pm).padStart(2, '0');
    return { from: `${py}-${mm}-01`, to: `${py}-${mm}-${String(lastDay).padStart(2, '0')}` };
  }
  if (period === 'fy') {
    const startYear = m >= 4 ? y : y - 1;
    return { from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` };
  }
  return { from: '', to: '' };
}

const TYPE_BADGE: Record<Expense['expense_type'], string> = {
  ingredient: 'bg-amber-50 text-amber-800 border-amber-200',
  fulfillment: 'bg-sky-50 text-sky-700 border-sky-200',
  operating: 'bg-purple-50 text-purple-700 border-purple-200',
  capital: 'bg-stone-100 text-stone-700 border-stone-300',
};

export function ExpensesPage() {
  const [period, setPeriod] = useState<PeriodKey>('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);

  const range = useMemo(() => {
    if (period === 'custom') return { from: customFrom, to: customTo };
    return getPeriodDates(period);
  }, [period, customFrom, customTo]);

  const { data, isLoading } = useExpenses({
    q,
    type: typeFilter,
    from: range.from,
    to: range.to,
    limit: 120,
  });
  const deleteExpense = useDeleteExpenseMutation();

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Expenses & Costs
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            Ingredients, order fulfillment, utilities & capital purchases
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Log Expense
        </button>
      </div>

      {/* Period Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['this_month', 'This Month'],
            ['last_month', 'Last Month'],
            ['fy', 'Current FY'],
            ['all', 'All Time'],
            ['custom', 'Custom'],
          ] as [PeriodKey, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setPeriod(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
              period === k
                ? 'bg-[#3B2314] text-white border-[#3B2314]'
                : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
            }`}
          >
            {label}
          </button>
        ))}
        {period === 'custom' && (
          <div className="flex items-center gap-1.5 ml-1">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-lg border border-[#E6DDD0] bg-white px-2 py-1 text-xs"
            />
            <span className="text-xs text-[#7C6A5C]">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-lg border border-[#E6DDD0] bg-white px-2 py-1 text-xs"
            />
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            Ingredients
          </p>
          <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
            {formatINR(summary?.ingredientPaise ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
            Fulfillment
          </p>
          <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
            {formatINR(summary?.fulfillmentPaise ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
            Operating
          </p>
          <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
            {formatINR(summary?.operatingPaise ?? 0)}
          </p>
          {(summary?.electricityPaise ?? 0) > 0 && (
            <p className="text-[11px] text-purple-700 mt-0.5 flex items-center gap-0.5 tabular-nums">
              <Zap className="w-3 h-3" /> Electricity: {formatINR(summary!.electricityPaise)}
            </p>
          )}
        </div>
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
            Capital (CapEx)
          </p>
          <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
            {formatINR(summary?.capitalPaise ?? 0)}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#3B2314] text-[#FAF7F2] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E6D5C3]">
            Total Spend
          </p>
          <p className="font-display text-xl font-bold mt-1 tabular-nums">
            {formatINR(summary?.totalPaise ?? 0)}
          </p>
        </div>
      </div>

      {/* Search & Type Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7C6A5C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search item, vendor, category, ref..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {['all', 'ingredient', 'fulfillment', 'operating', 'capital'].map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                typeFilter === t
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
              }`}
            >
              {t === 'all' ? 'All' : EXPENSE_TYPE_LABELS[t as Expense['expense_type']]}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading expenses...
          </div>
        ) : !data?.expenses.length ? (
          <div className="py-12 text-center text-sm text-[#7C6A5C]">
            No expenses logged for this filter yet.
          </div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {data.expenses.map((exp) => (
              <div
                key={exp.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FAF7F2]/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="text-sm font-bold text-[#2A1A10]">{exp.title}</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        TYPE_BADGE[exp.expense_type]
                      }`}
                    >
                      {EXPENSE_TYPE_LABELS[exp.expense_type]}
                    </span>
                    <span className="text-[11px] bg-[#FAF7F2] border border-[#E6DDD0] text-[#5B3A26] rounded-full px-2 py-0.5">
                      {exp.category}
                    </span>
                  </div>
                  <p className="text-xs text-[#7C6A5C] mt-0.5">
                    {formatDateIN(exp.expense_date)}
                    {exp.quantity ? ` · ${exp.quantity} ${exp.unit ?? ''}` : ''}
                    {exp.vendor_name ? ` · ${exp.vendor_name}` : ''}
                    {' · '}
                    {PAYMENT_MODE_LABELS[exp.payment_mode] ?? exp.payment_mode}
                    {exp.invoice_id && exp.invoice_number && (
                      <>
                        {' · '}
                        <Link
                          to={`/invoices/${exp.invoice_id}`}
                          className="text-[#C65D3B] font-semibold hover:underline"
                        >
                          {exp.invoice_number}
                        </Link>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <span className="text-sm font-bold text-[#3B2314] tabular-nums mr-1">
                    {formatINR(exp.amount_paise)}
                  </span>
                  {exp.receipt_r2_key && (
                    <a
                      href={`/api/expenses/${exp.id}/receipt`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2 py-1 text-[11px] font-semibold text-[#3B2314] hover:bg-[#F1ECE3]"
                      title="View vendor bill"
                    >
                      <ExternalLink className="w-3 h-3" /> Bill
                    </a>
                  )}
                  <button
                    onClick={() => {
                      setEditing(exp);
                      setModalOpen(true);
                    }}
                    className="p-1.5 rounded-lg hover:bg-[#F1ECE3] text-[#5B3A26] cursor-pointer"
                    title="Edit"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete expense "${exp.title}"?`)) {
                        deleteExpense.mutate(exp.id);
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <ExpenseModal
          existing={editing}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
