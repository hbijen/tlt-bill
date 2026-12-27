import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Plus, Search } from 'lucide-react';
import { formatDateIN, formatINR } from '../../shared/format';
import { useQuotes } from '../hooks/useApi';
import { StatusBadge } from '../components/StatusBadge';

export function QuotesPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const { data, isLoading } = useQuotes('', 'all');

  const filteredQuotes = useMemo(() => {
    const list = data?.quotes ?? [];
    const term = q.trim().toLowerCase();
    return list.filter((qt) => {
      if (status !== 'all' && qt.status !== status) return false;
      if (!term) return true;
      return (
        qt.number.toLowerCase().includes(term) ||
        (qt.client_name ?? '').toLowerCase().includes(term) ||
        (qt.client_phone ?? '').toLowerCase().includes(term)
      );
    });
  }, [data?.quotes, q, status]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Quotes / Estimates
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            Share advance quotes and convert to bills in 1 tap
          </p>
        </div>
        <button
          onClick={() => navigate('/quotes/new')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Quote
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7C6A5C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search quote #, client, phone..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {['all', 'draft', 'sent', 'converted'].map((st) => (
            <button
              key={st}
              onClick={() => setStatus(st)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold capitalize border cursor-pointer ${
                status === st
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading quotes...
          </div>
        ) : !filteredQuotes.length ? (
          <div className="py-12 text-center text-sm text-[#7C6A5C]">No quotes found.</div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {filteredQuotes.map((qt) => (
              <Link
                key={qt.id}
                to={`/quotes/${qt.id}`}
                className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAF7F2]/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#3B2314]">Quote #{qt.number}</span>
                    <StatusBadge status={qt.status} kind="quote" />
                  </div>
                  <p className="text-xs text-[#7C6A5C] truncate mt-0.5">
                    {qt.client_name} · {formatDateIN(qt.issue_date)}
                    {qt.deposit_requested_paise > 0
                      ? ` · Advance ${formatINR(qt.deposit_requested_paise)}`
                      : ''}
                  </p>
                </div>
                <span className="text-sm font-bold text-[#2A1A10] tabular-nums shrink-0">
                  {formatINR(qt.total_paise)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
