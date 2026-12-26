import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, TrendingUp, Zap } from 'lucide-react';
import {
  EXPENSE_TYPE_LABELS,
  formatINR,
  PAYMENT_MODE_LABELS,
  todayISO,
} from '../../shared/format';
import { useReports } from '../hooks/useApi';

type PeriodKey =
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'fy'
  | 'last_fy'
  | 'all'
  | 'custom';

function getPeriodRange(period: PeriodKey): { from: string; to: string } {
  const today = todayISO();
  const [y, m] = today.split('-').map(Number);

  if (period === 'this_month') {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (period === 'last_month') {
    const prev = new Date(Date.UTC(y, m - 2, 1));
    const py = prev.getUTCFullYear();
    const pm = prev.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const mm = String(pm).padStart(2, '0');
    return { from: `${py}-${mm}-01`, to: `${py}-${mm}-${String(lastDay).padStart(2, '0')}` };
  }
  if (period === 'this_quarter') {
    const qStartMonth = m >= 4 && m <= 6 ? 4 : m >= 7 && m <= 9 ? 7 : m >= 10 ? 10 : 1;
    const qEndMonth = qStartMonth + 2;
    const lastDay = new Date(Date.UTC(y, qEndMonth, 0)).getUTCDate();
    return {
      from: `${y}-${String(qStartMonth).padStart(2, '0')}-01`,
      to: `${y}-${String(qEndMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  if (period === 'fy') {
    const startYear = m >= 4 ? y : y - 1;
    return { from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` };
  }
  if (period === 'last_fy') {
    const startYear = (m >= 4 ? y : y - 1) - 1;
    return { from: `${startYear}-04-01`, to: `${startYear + 1}-03-31` };
  }
  return { from: '', to: '' };
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[Number(m) - 1] ?? m} ${y}`;
}

export function ReportsPage() {
  const [period, setPeriod] = useState<PeriodKey>('fy');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const range = useMemo(() => {
    if (period === 'custom') return { from: customFrom, to: customTo };
    return getPeriodRange(period);
  }, [period, customFrom, customTo]);

  const { data, isLoading } = useReports(range);

  const exportUrl = (kind: 'invoices' | 'payments' | 'expenses') => {
    const sp = new URLSearchParams({ kind });
    if (range.from) sp.set('from', range.from);
    if (range.to) sp.set('to', range.to);
    return `/api/reports/export?${sp.toString()}`;
  };

  const s = data?.summary;
  const maxMonthVal = useMemo(() => {
    if (!data?.monthly.length) return 1;
    return Math.max(
      1,
      ...data.monthly.map((m) => Math.max(m.collectedPaise, m.billedPaise, m.operatingCostTotalPaise))
    );
  }, [data]);

  const maxCatVal = useMemo(() => {
    if (!data?.expensesByCategory.length) return 1;
    return Math.max(1, ...data.expensesByCategory.map((c) => c.totalPaise));
  }, [data]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Reports &amp; P&amp;L
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            Profitability, GST Composition turnover, expenses &amp; CSV exports
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['invoices', 'payments', 'expenses'] as const).map((kind) => (
            <a
              key={kind}
              href={exportUrl(kind)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-3 py-2 text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              {kind === 'invoices' ? 'Bills CSV' : kind === 'payments' ? 'Receipts CSV' : 'Expenses CSV'}
            </a>
          ))}
        </div>
      </div>

      {/* Period Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['this_month', 'This Month'],
            ['last_month', 'Last Month'],
            ['this_quarter', 'This Quarter'],
            ['fy', 'Current FY'],
            ['last_fy', 'Last FY'],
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

      {isLoading || !s || !data ? (
        <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading reports...
        </div>
      ) : (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
                Collected Revenue
              </p>
              <p className="font-display text-xl font-bold text-[#2D6A4F] mt-1 tabular-nums">
                {formatINR(s.collectedPaise)}
              </p>
              <p className="text-[11px] text-[#7C6A5C] mt-0.5">{s.paymentCount} receipts</p>
            </div>

            <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
                Total Billed
              </p>
              <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
                {formatINR(s.billedPaise)}
              </p>
              <p className="text-[11px] text-[#7C6A5C] mt-0.5">
                {s.invoiceCount} bills
                {s.discountPaise > 0 ? ` · Disc ${formatINR(s.discountPaise)}` : ''}
              </p>
            </div>

            <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                Operating Costs
              </p>
              <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
                {formatINR(s.operatingTotalPaise)}
              </p>
              <p className="text-[11px] text-amber-900 mt-0.5 flex items-center gap-1 tabular-nums">
                Ing {formatINR(s.ingredientPaise)}
                {s.electricityPaise > 0 && (
                  <span className="inline-flex items-center text-purple-700">
                    · <Zap className="w-2.5 h-2.5" />
                    {formatINR(s.electricityPaise)}
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-2xl bg-[#3B2314] text-[#FAF7F2] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E6D5C3] flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Operating Profit
              </p>
              <p
                className={`font-display text-xl font-bold mt-1 tabular-nums ${
                  s.operatingProfitPaise >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {formatINR(s.operatingProfitPaise)}
              </p>
              <p className="text-[11px] text-[#E6D5C3] mt-0.5 tabular-nums">
                Margin: {s.operatingMarginPct}%
              </p>
            </div>

            <div className="col-span-2 lg:col-span-1 rounded-2xl bg-white border border-[#E6DDD0] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
                Capital (CapEx)
              </p>
              <p className="font-display text-xl font-bold text-[#3B2314] mt-1 tabular-nums">
                {formatINR(s.capitalPaise)}
              </p>
              <p className="text-[11px] text-[#7C6A5C] mt-0.5 tabular-nums">
                Net Cash: {formatINR(s.netCashFlowPaise)}
              </p>
            </div>
          </div>

          {/* Monthly Revenue vs Operating Costs */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6DDD0]">
              <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                Monthly Breakdown
              </h2>
              <p className="text-xs text-[#7C6A5C]">
                Green bar = Collected revenue · Terracotta bar = Operating costs (excl. CapEx)
              </p>
            </div>
            {data.monthly.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#7C6A5C]">No records in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wider text-[#7C6A5C] border-b border-[#E6DDD0] bg-[#FAF7F2]/60">
                      <th className="text-left py-2.5 px-4">Month</th>
                      <th className="text-right py-2.5 px-2">Collected</th>
                      <th className="text-right py-2.5 px-2">Op. Costs</th>
                      <th className="text-right py-2.5 px-2 hidden sm:table-cell">CapEx</th>
                      <th className="text-right py-2.5 px-4">Op. Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1ECE3]">
                    {data.monthly.slice(0, 24).map((m) => (
                      <tr key={m.month} className="hover:bg-[#FAF7F2]/50">
                        <td className="py-2.5 px-4 min-w-[150px]">
                          <p className="font-semibold text-[#2A1A10]">{formatMonthLabel(m.month)}</p>
                          <div className="mt-1 space-y-1 max-w-[180px]">
                            <div className="h-1.5 rounded-full bg-[#F1ECE3] overflow-hidden">
                              <div
                                className="h-full bg-[#2D6A4F] rounded-full"
                                style={{
                                  width: `${Math.round((m.collectedPaise / maxMonthVal) * 100)}%`,
                                }}
                              />
                            </div>
                            {m.operatingCostTotalPaise > 0 && (
                              <div className="h-1.5 rounded-full bg-[#F1ECE3] overflow-hidden">
                                <div
                                  className="h-full bg-[#C65D3B] rounded-full"
                                  style={{
                                    width: `${Math.round(
                                      (m.operatingCostTotalPaise / maxMonthVal) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="text-right py-2.5 px-2 font-semibold text-[#2D6A4F] tabular-nums">
                          {formatINR(m.collectedPaise)}
                        </td>
                        <td className="text-right py-2.5 px-2 text-[#5B3A26] tabular-nums">
                          {formatINR(m.operatingCostTotalPaise)}
                        </td>
                        <td className="text-right py-2.5 px-2 text-[#7C6A5C] tabular-nums hidden sm:table-cell">
                          {formatINR(m.capitalPaise)}
                        </td>
                        <td
                          className={`text-right py-2.5 px-4 font-bold tabular-nums ${
                            m.operatingProfitPaise >= 0 ? 'text-[#3B2314]' : 'text-rose-600'
                          }`}
                        >
                          {formatINR(m.operatingProfitPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* GST Composition Quarterly Turnover + Payment Modes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6DDD0]">
                <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                  Quarterly Turnover (CMP-08)
                </h2>
                <p className="text-xs text-[#7C6A5C]">
                  Billed totals grouped by Indian FY quarter
                </p>
              </div>
              {data.quarterlyTurnover.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#7C6A5C]">No bills in this period.</p>
              ) : (
                <div className="divide-y divide-[#F1ECE3]">
                  {data.quarterlyTurnover.slice(0, 12).map((q) => (
                    <div key={q.label} className="px-5 py-3 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-semibold text-[#2A1A10]">{q.label}</p>
                        <p className="text-xs text-[#7C6A5C]">{q.invoiceCount} bills</p>
                      </div>
                      <span className="font-bold text-[#3B2314] tabular-nums">
                        {formatINR(q.turnoverPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6DDD0]">
                <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                  Expense Categories
                </h2>
                <p className="text-xs text-[#7C6A5C]">Top spending categories in this period</p>
              </div>
              {data.expensesByCategory.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#7C6A5C]">
                  No expenses logged in this period yet.
                </p>
              ) : (
                <div className="divide-y divide-[#F1ECE3]">
                  {data.expensesByCategory.map((c, idx) => (
                    <div key={`${c.expense_type}-${c.category}-${idx}`} className="px-5 py-2.5 space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-[#2A1A10] truncate">{c.category}</span>
                          <span className="text-[10px] uppercase font-semibold text-[#7C6A5C]">
                            {EXPENSE_TYPE_LABELS[c.expense_type]}
                          </span>
                        </div>
                        <span className="font-bold text-[#3B2314] tabular-nums shrink-0">
                          {formatINR(c.totalPaise)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#F1ECE3] overflow-hidden">
                        <div
                          className="h-full bg-[#C65D3B] rounded-full"
                          style={{ width: `${Math.round((c.totalPaise / maxCatVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Payment Modes */}
          {data.paymentModes.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#3B2314]">Payment Modes</h2>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {data.paymentModes.map((pm) => (
                  <div
                    key={pm.mode}
                    className="rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3"
                  >
                    <p className="text-xs font-semibold text-[#5B3A26]">
                      {PAYMENT_MODE_LABELS[pm.mode] ?? pm.mode}
                    </p>
                    <p className="font-bold text-[#2D6A4F] tabular-nums mt-0.5">
                      {formatINR(pm.totalPaise)}
                    </p>
                    <p className="text-[11px] text-[#7C6A5C]">{pm.count} receipts</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Top Items & Top Clients */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6DDD0]">
                <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                  Top Selling Items
                </h2>
              </div>
              {data.topItems.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#7C6A5C]">No items sold in period.</p>
              ) : (
                <div className="divide-y divide-[#F1ECE3]">
                  {data.topItems.map((it, idx) => (
                    <div key={idx} className="px-5 py-2.5 flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#2A1A10] truncate">{it.name}</p>
                        <p className="text-xs text-[#7C6A5C]">
                          {it.totalQty} sold · {it.orderCount} orders
                        </p>
                      </div>
                      <span className="font-bold text-[#3B2314] tabular-nums shrink-0">
                        {formatINR(it.totalPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6DDD0]">
                <h2 className="font-display text-lg font-semibold text-[#3B2314]">Top Clients</h2>
              </div>
              {data.topClients.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#7C6A5C]">No client sales in period.</p>
              ) : (
                <div className="divide-y divide-[#F1ECE3]">
                  {data.topClients.map((cl) => (
                    <Link
                      key={cl.client_id}
                      to={`/clients/${cl.client_id}`}
                      className="px-5 py-2.5 flex items-center justify-between gap-2 text-sm hover:bg-[#FAF7F2]/70"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#3B2314] truncate">{cl.client_name}</p>
                        <p className="text-xs text-[#7C6A5C]">
                          {cl.invoiceCount} bills
                          {cl.client_phone ? ` · ${cl.client_phone}` : ''}
                        </p>
                      </div>
                      <span className="font-bold text-[#2D6A4F] tabular-nums shrink-0">
                        {formatINR(cl.totalPaise)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
