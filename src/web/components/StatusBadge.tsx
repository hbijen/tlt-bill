import React from 'react';
import { INVOICE_STATUS_LABELS, QUOTE_STATUS_LABELS } from '../../shared/format';

const COLOR_MAP: Record<string, string> = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partial: 'bg-amber-50 text-amber-800 border-amber-200',
  sent: 'bg-sky-50 text-sky-700 border-sky-200',
  draft: 'bg-stone-100 text-stone-600 border-stone-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function StatusBadge({
  status,
  kind = 'invoice',
}: {
  status: string;
  kind?: 'invoice' | 'quote';
}) {
  const labels = kind === 'quote' ? QUOTE_STATUS_LABELS : INVOICE_STATUS_LABELS;
  const cls = COLOR_MAP[status] ?? 'bg-stone-100 text-stone-600 border-stone-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls}`}
    >
      {labels[status] ?? status}
    </span>
  );
}
