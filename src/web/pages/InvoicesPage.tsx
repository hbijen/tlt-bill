import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Loader2, Plus, Search } from 'lucide-react';
import { formatDateIN, formatINR } from '../../shared/format';
import { useInvoices } from '../hooks/useApi';
import { useDebouncedValue } from '../hooks/useDebounce';
import { StatusBadge } from '../components/StatusBadge';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'unpaid', label: 'Unpaid / Partial' },
  { id: 'paid', label: 'Paid' },
  { id: 'draft', label: 'Draft' },
];

export function InvoicesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') || 'all';
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 350);
  const [page, setPage] = useState(0);
  const limit = 30;

  const { data, isLoading } = useInvoices({ q: debouncedQ, status, limit, offset: page * limit });
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Invoices / Bills
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">{total.toLocaleString('en-IN')} matching</p>
        </div>
        <button
          onClick={() => navigate('/invoices/new')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Bill
        </button>
      </div>

      {/* Filters */}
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
            placeholder="Search bill #, client, phone, event, tag..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setSearchParams(t.id === 'all' ? {} : { status: t.id });
                setPage(0);
              }}
              className={`rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap border transition cursor-pointer ${
                status === t.id
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Cards */}
      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading bills...
          </div>
        ) : !data?.invoices.length ? (
          <div className="py-12 text-center text-sm text-[#7C6A5C]">No bills found.</div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {data.invoices.map((inv) => (
              <Link
                key={inv.id}
                to={`/invoices/${inv.id}`}
                className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAF7F2]/80 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="text-sm font-bold text-[#3B2314]">{inv.number}</span>
                    <StatusBadge status={inv.status} />
                    {inv.pdf_r2_key && (
                      <span
                        title="PDF stored in R2"
                        className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5"
                      >
                        <Check className="w-2.5 h-2.5" /> PDF
                      </span>
                    )}
                    {inv.event_name && (
                      <span className="text-[11px] bg-[#FAF7F2] border border-[#E6DDD0] text-[#5B3A26] rounded-full px-2 py-0.5">
                        {inv.event_name}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#7C6A5C] truncate mt-0.5">
                    {inv.client_name}
                    {inv.client_phone ? ` · ${inv.client_phone}` : ''} ·{' '}
                    {formatDateIN(inv.issue_date)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-[#2A1A10] tabular-nums">
                    {formatINR(inv.total_paise)}
                  </p>
                  {inv.balance_paise > 0 && inv.status !== 'draft' && (
                    <p className="text-[11px] font-semibold text-[#C65D3B] tabular-nums">
                      Due {formatINR(inv.balance_paise)}
                    </p>
                  )}
                </div>
              </Link>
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
    </div>
  );
}
