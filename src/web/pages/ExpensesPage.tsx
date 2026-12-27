import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Loader2,
  Plus,
  Repeat,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_TYPE_LABELS,
  formatDateIN,
  formatINR,
  PAYMENT_MODE_LABELS,
  rupeesToPaise,
  todayISO,
} from '../../shared/format';
import {
  useCreateRecurringExpenseMutation,
  useDeleteExpenseMutation,
  useDeleteRecurringExpenseMutation,
  useExpenses,
  useIngredientTrends,
  useRecurringExpenses,
} from '../hooks/useApi';
import { useDebouncedValue } from '../hooks/useDebounce';
import { ExpenseModal, type ExpensePrefill } from '../components/ExpenseModal';
import type { AuthUser, Expense } from '../lib/types';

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

const FIXED_BILL_CATEGORIES = EXPENSE_CATEGORIES.operating.filter((c) => c !== 'Electricity');
const DEFAULT_FIXED_BILL_CATEGORY = FIXED_BILL_CATEGORIES.includes('Rent')
  ? 'Rent'
  : (FIXED_BILL_CATEGORIES[0] ?? 'Rent');

export function ExpensesPage({ user }: { user: AuthUser }) {
  const canDelete = user.role === 'superadmin' || user.role === 'admin';
  const [view, setView] = useState<'list' | 'trends'>('list');
  const [period, setPeriod] = useState<PeriodKey>('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const [trendQ, setTrendQ] = useState('');
  const [expandedTrend, setExpandedTrend] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [prefill, setPrefill] = useState<ExpensePrefill | null>(null);

  const [showAddRecurring, setShowAddRecurring] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recCategory, setRecCategory] = useState(DEFAULT_FIXED_BILL_CATEGORY);
  const [recVendor, setRecVendor] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recDay, setRecDay] = useState('1');

  const range = useMemo(() => {
    if (period === 'custom') return { from: customFrom, to: customTo };
    return getPeriodDates(period);
  }, [period, customFrom, customTo]);

  const debouncedQ = useDebouncedValue(q, 350);

  const { data, isLoading } = useExpenses({
    q: debouncedQ,
    type: typeFilter,
    from: range.from,
    to: range.to,
    limit: pageSize,
    offset: page * pageSize,
  });
  const totalExpenses = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalExpenses / pageSize));
  const { data: recurringData } = useRecurringExpenses();
  const { data: trendsData, isLoading: loadingTrends } = useIngredientTrends('', view === 'trends');

  const filteredTrends = useMemo(() => {
    const list = trendsData?.trends ?? [];
    const term = trendQ.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(term) ||
        t.category.toLowerCase().includes(term) ||
        (t.lastVendor ?? '').toLowerCase().includes(term)
    );
  }, [trendsData?.trends, trendQ]);

  const deleteExpense = useDeleteExpenseMutation();
  const createRecurring = useCreateRecurringExpenseMutation();
  const deleteRecurring = useDeleteRecurringExpenseMutation();

  const summary = data?.summary;
  const recurringList = recurringData?.recurring ?? [];

  async function handleSaveRecurring(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(recAmount);
    if (!recTitle.trim() || paise <= 0) return;
    await createRecurring.mutateAsync({
      title: recTitle.trim(),
      expense_type: 'operating',
      category: recCategory.trim() || DEFAULT_FIXED_BILL_CATEGORY,
      vendor_name: recVendor.trim() || null,
      default_amount_paise: paise,
      payment_mode: 'upi',
      day_of_month: Math.min(28, Math.max(1, Number(recDay) || 1)),
    });
    setShowAddRecurring(false);
    setRecTitle('');
    setRecCategory(DEFAULT_FIXED_BILL_CATEGORY);
    setRecVendor('');
    setRecAmount('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Expenses &amp; Costs
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            Ingredients, price trends, fixed monthly bills &amp; fulfillment
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setPrefill(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Log Expense
        </button>
      </div>

      {/* View Switcher */}
      <div className="flex gap-1.5">
        <button
          onClick={() => setView('list')}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            view === 'list'
              ? 'bg-[#3B2314] text-white border-[#3B2314]'
              : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
          }`}
        >
          All Expenses
        </button>
        <button
          onClick={() => setView('trends')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
            view === 'trends'
              ? 'bg-[#3B2314] text-white border-[#3B2314]'
              : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" /> Ingredient Price Trends
        </button>
      </div>

      {view === 'list' ? (
        <>
          {/* Recurring Monthly Fixed Bills Shortcut Card */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Repeat className="w-4 h-4 text-[#C65D3B]" />
                <h2 className="text-sm font-bold text-[#3B2314]">
                  Monthly Fixed Bills ({recurringData?.month ?? todayISO().slice(0, 7)})
                </h2>
              </div>
              {canDelete && (
                <button
                  onClick={() => setShowAddRecurring(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1 text-xs font-semibold text-[#3B2314] hover:bg-[#F1ECE3] cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Fixed Bill
                </button>
              )}
            </div>

            {recurringList.length === 0 ? (
              <p className="text-xs text-[#7C6A5C]">
                Add fixed monthly overheads like <strong>Rent</strong>,{' '}
                <strong>Internet &amp; Phone</strong>, or <strong>Staff / Helper</strong> for 1-tap
                logging. For variable bills like Electricity, use <strong>Repeat</strong> on a past
                expense.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {recurringList.map((r) => (
                  <div
                    key={r.id}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                      r.loggedThisMonth
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                        : 'bg-[#FAF7F2] border-[#E6DDD0] text-[#2A1A10]'
                    }`}
                  >
                    <div>
                      <p className="font-bold leading-tight">{r.title}</p>
                      <p className="text-[10px] opacity-80 tabular-nums">
                        {r.loggedThisMonth
                          ? `Logged ${formatINR(r.thisMonthAmountPaise ?? r.default_amount_paise)}`
                          : `Due day ${r.day_of_month} · ~${formatINR(r.default_amount_paise)}`}
                      </p>
                    </div>
                    {r.loggedThisMonth ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <button
                        onClick={() => {
                          setEditing(null);
                          setPrefill({
                            expense_type: r.expense_type,
                            category: r.category,
                            title: r.title,
                            vendor_name: r.vendor_name,
                            amount_paise: r.default_amount_paise,
                            payment_mode: r.payment_mode,
                            recurring_id: r.id,
                            notes: r.notes,
                          });
                          setModalOpen(true);
                        }}
                        className="rounded-lg bg-[#3B2314] hover:bg-[#5B3A26] text-white px-2 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        Log
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => {
                          if (confirm(`Remove fixed bill shortcut "${r.title}"?`)) {
                            deleteRecurring.mutate(r.id);
                          }
                        }}
                        className="text-stone-400 hover:text-rose-500 cursor-pointer"
                        title="Remove shortcut"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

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
                onClick={() => {
                  setPeriod(k);
                  setPage(0);
                }}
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
                  onChange={(e) => {
                    setCustomFrom(e.target.value);
                    setPage(0);
                  }}
                  className="rounded-lg border border-[#E6DDD0] bg-white px-2 py-1 text-xs"
                />
                <span className="text-xs text-[#7C6A5C]">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => {
                    setCustomTo(e.target.value);
                    setPage(0);
                  }}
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
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(0);
                }}
                placeholder="Search item, vendor, category, ref..."
                className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {['all', 'ingredient', 'fulfillment', 'operating', 'capital'].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setTypeFilter(t);
                    setPage(0);
                  }}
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
                        {exp.created_by_label ? ` · by ${exp.created_by_label}` : ''}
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
                        >
                          <ExternalLink className="w-3 h-3" /> Bill
                        </a>
                      )}
                      <button
                        onClick={() => {
                          setEditing(null);
                          setPrefill({
                            expense_type: exp.expense_type,
                            category: exp.category,
                            title: exp.title,
                            vendor_name: exp.vendor_name,
                            amount_paise: exp.amount_paise,
                            payment_mode: exp.payment_mode,
                            quantity: exp.quantity,
                            unit: exp.unit,
                            notes: exp.notes,
                            isRepeat: true,
                            sourceDate: exp.expense_date,
                          });
                          setModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2 py-1 text-[11px] font-semibold text-[#3B2314] hover:bg-[#F1ECE3] cursor-pointer"
                        title="Repeat expense with today's date"
                      >
                        <Repeat className="w-3 h-3" /> Repeat
                      </button>
                      <button
                        onClick={() => {
                          setEditing(exp);
                          setPrefill(null);
                          setModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg hover:bg-[#F1ECE3] text-[#5B3A26] cursor-pointer"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {canDelete && (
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
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[#7C6A5C]">
              <button
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-[#E6DDD0] bg-white px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {totalPages}
              </span>
              <button
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#E6DDD0] bg-white px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        /* Ingredient Price Trends View */
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7C6A5C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={trendQ}
              onChange={(e) => setTrendQ(e.target.value)}
              placeholder="Search ingredient, category, or vendor..."
              className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
            />
          </div>

          {loadingTrends ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading price trends...
            </div>
          ) : !filteredTrends.length ? (
            <div className="rounded-2xl bg-white border border-[#E6DDD0] p-10 text-center text-sm text-[#7C6A5C]">
              Log ingredient purchases with <strong>Quantity &amp; Unit</strong> to see normalized
              ₹/kg or ₹/L price trends here.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTrends.map((t) => {
                const isOpen = expandedTrend === t.name;
                return (
                  <div
                    key={t.name}
                    className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden"
                  >
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-bold text-[#3B2314]">{t.name}</span>
                          <span className="text-[10px] font-semibold bg-[#FAF7F2] border border-[#E6DDD0] text-[#5B3A26] rounded-full px-2 py-0.5">
                            {t.category}
                          </span>
                          {t.changePct !== null && t.changePct !== 0 && (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                t.changePct > 0
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {t.changePct > 0 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : (
                                <TrendingDown className="w-3 h-3" />
                              )}
                              {t.changePct > 0 ? '+' : ''}
                              {t.changePct}%
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#7C6A5C] mt-0.5">
                          {t.purchaseCount} purchase{t.purchaseCount === 1 ? '' : 's'} · Total{' '}
                          {formatINR(t.totalSpentPaise)}
                          {t.lastVendor ? ` · Last: ${t.lastVendor}` : ''} ·{' '}
                          {formatDateIN(t.latestDate)}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                        <div className="text-right">
                          {t.latestUnitPricePaise !== null && t.displayUnit ? (
                            <>
                              <p className="text-base font-bold text-[#3B2314] tabular-nums">
                                {formatINR(t.latestUnitPricePaise)} / {t.displayUnit}
                              </p>
                              {t.minUnitPricePaise !== null &&
                                t.maxUnitPricePaise !== null &&
                                t.minUnitPricePaise !== t.maxUnitPricePaise && (
                                  <p className="text-[10px] text-[#7C6A5C] tabular-nums">
                                    Range {formatINR(t.minUnitPricePaise)}–
                                    {formatINR(t.maxUnitPricePaise)}
                                  </p>
                                )}
                            </>
                          ) : (
                            <p className="text-sm font-bold text-[#3B2314] tabular-nums">
                              Last {formatINR(t.lastAmountPaise)}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => {
                            setEditing(null);
                            setPrefill({
                              expense_type: 'ingredient',
                              title: t.name,
                              category: t.category,
                              vendor_name: t.lastVendor,
                              unit: t.lastUnit ?? t.displayUnit ?? 'kg',
                            });
                            setModalOpen(true);
                          }}
                          className="rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          Buy Again
                        </button>
                        <button
                          onClick={() => setExpandedTrend(isOpen ? null : t.name)}
                          className="p-1.5 rounded-lg border border-[#E6DDD0] text-[#5B3A26] cursor-pointer"
                        >
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="border-t border-[#F1ECE3] bg-[#FAF7F2]/60 px-4 py-2 divide-y divide-[#E6DDD0]">
                        {t.history.map((h) => (
                          <div
                            key={h.id}
                            className="py-2 flex items-center justify-between text-xs gap-2"
                          >
                            <span className="text-[#5B3A26]">
                              {formatDateIN(h.date)}
                              {h.vendor_name ? ` · ${h.vendor_name}` : ''}
                              {h.quantity ? ` · ${h.quantity} ${h.unit ?? ''}` : ''}
                            </span>
                            <span className="font-semibold text-[#3B2314] tabular-nums">
                              {formatINR(h.amount_paise)}
                              {h.unitPricePaise !== null && h.displayUnit
                                ? ` (${formatINR(h.unitPricePaise)}/${h.displayUnit})`
                                : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {modalOpen && (
        <ExpenseModal
          existing={editing}
          prefill={prefill}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
            setPrefill(null);
          }}
        />
      )}

      {showAddRecurring && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSaveRecurring}
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-white border border-[#E6DDD0] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E6DDD0] flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-[#3B2314]">
                Add Monthly Fixed Bill
              </h3>
              <button
                type="button"
                onClick={() => setShowAddRecurring(false)}
                className="cursor-pointer"
              >
                <X className="w-5 h-5 text-[#7C6A5C]" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <input
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="Name (e.g. Shop Rent, Wi-Fi / Internet)"
                required
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
              <select
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              >
                {FIXED_BILL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                value={recVendor}
                onChange={(e) => setRecVendor(e.target.value)}
                placeholder="Vendor (e.g. Landlord, ISP)"
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  placeholder="Typical ₹"
                  required
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums"
                />
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={recDay}
                  onChange={(e) => setRecDay(e.target.value)}
                  placeholder="Due day"
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={createRecurring.isPending}
                className="w-full rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white py-2.5 text-sm font-semibold cursor-pointer"
              >
                Save Fixed Bill
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
