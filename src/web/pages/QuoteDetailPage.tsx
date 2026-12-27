import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, Edit3, Loader2, Trash2 } from 'lucide-react';
import { formatDateIN, formatINR, formatINRPlain } from '../../shared/format';
import {
  useConvertQuoteMutation,
  useDeleteQuoteMutation,
  useQuote,
  useSettings,
} from '../hooks/useApi';
import { renderAndUploadQuotePdf } from '../pdf/pdfService';
import { StatusBadge } from '../components/StatusBadge';
import { ShareDocumentBar } from '../components/ShareDocumentBar';
import type { AuthUser } from '../lib/types';

export function QuoteDetailPage({ user }: { user: AuthUser }) {
  const canDelete = user.role === 'superadmin' || user.role === 'admin';
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = useQuote(id);
  const { data: settingsData } = useSettings();
  const convert = useConvertQuoteMutation();
  const del = useDeleteQuoteMutation();

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading quote...
      </div>
    );
  }

  const { quote, items, client, convertedInvoice } = data;

  async function handleConvert() {
    const res = await convert.mutateAsync(quote.id);
    navigate(`/invoices/${res.invoiceId}`);
  }

  async function handleDelete() {
    if (!confirm(`Delete Quote #${quote.number}?`)) return;
    await del.mutateAsync(quote.id);
    navigate('/quotes');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/quotes')}
            className="rounded-xl border border-[#E6DDD0] bg-white p-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-semibold text-[#3B2314]">
                Quote #{quote.number}
              </h1>
              <StatusBadge status={quote.status} kind="quote" />
            </div>
            <p className="text-xs text-[#7C6A5C]">
              Issued {formatDateIN(quote.issue_date)}
              {convertedInvoice && (
                <>
                  {' '}
                  · Converted to{' '}
                  <Link
                    to={`/invoices/${convertedInvoice.id}`}
                    className="underline text-[#C65D3B]"
                  >
                    {convertedInvoice.number}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!convertedInvoice && (
            <button
              onClick={handleConvert}
              disabled={convert.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" /> Convert to Bill
            </button>
          )}
          <Link
            to={`/quotes/${quote.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm font-semibold"
          >
            <Edit3 className="w-4 h-4" /> Edit
          </Link>
          {canDelete && (
            <button
              onClick={handleDelete}
              className="rounded-xl border border-rose-200 bg-white p-2.5 text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <ShareDocumentBar
        kind="quote"
        docNumber={`Q-${quote.number}`}
        shareToken={quote.share_token}
        clientId={client.id}
        clientName={client.name}
        clientPhone={client.phone}
        hasPdfInR2={Boolean(quote.pdf_r2_key)}
        pdfGeneratedAt={quote.pdf_generated_at}
        filename={`Q-${quote.number}.pdf`}
        messageText={`Hi ${client.name}, here is your quote (#${quote.number}) from ${settingsData?.settings?.business_name || 'us'} for ${formatINRPlain(quote.total_paise)}${quote.deposit_requested_paise > 0 ? ` (Advance requested: ${formatINRPlain(quote.deposit_requested_paise)})` : ''}.`}
        onEnsurePdf={async () => {
          if (!settingsData?.settings) throw new Error('Settings not loaded');
          const res = await renderAndUploadQuotePdf({
            quote,
            items,
            client,
            settings: settingsData.settings,
          });
          return { blob: res.blob, pdfUrl: res.pdfUrl };
        }}
      />

      <div className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
        <div className="flex justify-between items-start border-b border-[#F1ECE3] pb-3">
          <div>
            <p className="text-[11px] uppercase font-semibold text-[#7C6A5C]">Client</p>
            <Link to={`/clients/${client.id}`} className="font-bold text-[#3B2314]">
              {client.name}
            </Link>
            {client.phone && <p className="text-xs text-[#7C6A5C]">{client.phone}</p>}
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-bold text-[#3B2314] tabular-nums">
              {formatINR(quote.total_paise)}
            </p>
            {quote.deposit_requested_paise > 0 && (
              <p className="text-xs font-semibold text-[#C65D3B]">
                Advance: {formatINR(quote.deposit_requested_paise)}
              </p>
            )}
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase text-[#7C6A5C] border-b border-[#E6DDD0]">
              <th className="text-left py-2">Item</th>
              <th className="text-right py-2">Qty</th>
              <th className="text-right py-2">Rate</th>
              <th className="text-right py-2">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1ECE3]">
            {items.map((it, idx) => (
              <tr key={it.id ?? idx}>
                <td className="py-2">
                  <p className="font-semibold">{it.name}</p>
                  {it.notes && <p className="text-xs text-[#7C6A5C]">{it.notes}</p>}
                </td>
                <td className="text-right tabular-nums">{it.quantity}</td>
                <td className="text-right tabular-nums">{formatINR(it.unit_price_paise)}</td>
                <td className="text-right font-semibold tabular-nums">
                  {formatINR(it.line_total_paise ?? Math.round(it.unit_price_paise * it.quantity))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {quote.terms && (
          <p className="text-xs text-[#5B4A3E] pt-3 border-t border-[#F1ECE3]">
            <strong>Terms:</strong> {quote.terms}
          </p>
        )}
      </div>
    </div>
  );
}
