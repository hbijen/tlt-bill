import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2, Search } from 'lucide-react';
import { formatDateIN, formatINR, PAYMENT_MODE_LABELS } from '../../shared/format';
import { usePayments } from '../hooks/useApi';
import { useDebouncedValue } from '../hooks/useDebounce';

export function PaymentsPage() {
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 350);
  const [mode, setMode] = useState('all');
  const [page, setPage] = useState(0);
  const limit = 30;

  const { data, isLoading } = usePayments(debouncedQ, mode, limit, page * limit);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
          Payments & Receipts
        </h1>
        <p className="text-xs text-[#7C6A5C] mt-0.5">{total.toLocaleString('en-IN')} receipts</p>
      </div>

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
            placeholder="Search receipt #, client, phone, UTR..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {['all', 'upi', 'cash', 'bank_transfer', 'card', 'other'].map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setPage(0);
              }}
              className={`rounded-xl px-3 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                mode === m
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              {m === 'all' ? 'All' : PAYMENT_MODE_LABELS[m]}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading receipts...
          </div>
        ) : !data?.payments.length ? (
          <div className="py-12 text-center text-sm text-[#7C6A5C]">No receipts found.</div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {data.payments.map((pay) => (
              <Link
                key={pay.id}
                to={`/payments/${pay.id}`}
                className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAF7F2]/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#3B2314]">RCP-{pay.number}</span>
                    <span className="text-[11px] font-medium bg-[#FAF7F2] border border-[#E6DDD0] text-[#5B3A26] rounded-full px-2 py-0.5">
                      {PAYMENT_MODE_LABELS[pay.mode] ?? pay.mode}
                    </span>
                    {pay.receipt_r2_key && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">
                        <Check className="w-2.5 h-2.5" /> PDF
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#7C6A5C] truncate mt-0.5">
                    {pay.client_name} · {formatDateIN(pay.payment_date)}
                    {pay.invoice_numbers ? ` · ${pay.invoice_numbers}` : ''}
                  </p>
                </div>
                <span className="text-sm font-bold text-[#2D6A4F] tabular-nums shrink-0">
                  {formatINR(pay.amount_paise)}
                </span>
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
