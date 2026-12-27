import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react';
import {
  formatDateIN,
  formatINR,
  formatINRPlain,
  PAYMENT_MODE_LABELS,
} from '../../shared/format';
import { useDeletePaymentMutation, usePayment, useSettings } from '../hooks/useApi';
import { renderAndUploadReceiptPdf } from '../pdf/pdfService';
import { ShareDocumentBar } from '../components/ShareDocumentBar';
import type { AuthUser } from '../lib/types';

export function PaymentDetailPage({ user }: { user: AuthUser }) {
  const canDelete = user.role === 'superadmin' || user.role === 'admin';
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = usePayment(id);
  const { data: settingsData } = useSettings();
  const del = useDeletePaymentMutation();

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading receipt...
      </div>
    );
  }

  const { payment, client, allocations } = data;
  const invNums = allocations.map((a) => a.invoice_number).join(', ');

  async function handleDelete() {
    if (!confirm(`Void receipt RCP-${payment.number}? Linked invoice balances will reopen.`)) return;
    await del.mutateAsync(payment.id);
    navigate('/payments');
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="rounded-xl border border-[#E6DDD0] bg-white p-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#3B2314]">
              Receipt RCP-{payment.number}
            </h1>
            <p className="text-xs text-[#7C6A5C]">
              {formatDateIN(payment.payment_date)} · {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
              {payment.created_by_label ? ` · by ${payment.created_by_label}` : ''}
            </p>
          </div>
        </div>
        {canDelete && (
          <button
            onClick={handleDelete}
            className="rounded-xl border border-rose-200 bg-white p-2.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
            title="Void receipt"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <ShareDocumentBar
        kind="receipt"
        docNumber={`RCP-${payment.number}`}
        shareToken={payment.share_token}
        clientId={client.id}
        clientName={client.name}
        clientPhone={client.phone}
        hasPdfInR2={Boolean(payment.receipt_r2_key)}
        pdfGeneratedAt={payment.receipt_generated_at}
        filename={`RCP-${payment.number}.pdf`}
        messageText={`Hi ${client.name}, thank you for your payment of ${formatINRPlain(payment.amount_paise)}${invNums ? ` towards ${invNums}` : ''}. Here is your receipt (RCP-${payment.number}) from ${settingsData?.settings?.business_name || 'us'}.`}
        onEnsurePdf={async () => {
          if (!settingsData?.settings) throw new Error('Settings not loaded');
          const res = await renderAndUploadReceiptPdf({
            payment,
            client,
            allocations: allocations.map((a) => ({
              invoice_number: a.invoice_number,
              issue_date: a.issue_date,
              total_paise: a.total_paise,
              allocated_paise: a.allocated_paise,
              balance_paise: a.balance_paise,
            })),
            settings: settingsData.settings,
          });
          return { blob: res.blob, pdfUrl: res.receiptUrl };
        }}
      />

      <div className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-5">
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Amount Received
            </p>
            <p className="text-xs text-emerald-700 mt-0.5">
              {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
              {payment.reference ? ` · Ref: ${payment.reference}` : ''}
            </p>
          </div>
          <p className="font-display text-3xl font-bold text-[#1B4332] tabular-nums">
            {formatINR(payment.amount_paise)}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-[11px] uppercase font-semibold text-[#7C6A5C]">Received From</p>
            <Link to={`/clients/${client.id}`} className="font-bold text-[#3B2314]">
              {client.name}
            </Link>
            {client.phone && <p className="text-xs text-[#7C6A5C]">{client.phone}</p>}
          </div>
          {payment.notes && (
            <div>
              <p className="text-[11px] uppercase font-semibold text-[#7C6A5C]">Notes</p>
              <p className="text-xs text-[#5B4A3E]">{payment.notes}</p>
            </div>
          )}
        </div>

        {allocations.length > 0 && (
          <div className="border-t border-[#E6DDD0] pt-4">
            <p className="text-[11px] uppercase font-semibold text-[#7C6A5C] mb-2">
              Applied To
            </p>
            <div className="divide-y divide-[#F1ECE3]">
              {allocations.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <Link
                      to={`/invoices/${a.invoice_id}`}
                      className="font-bold text-[#3B2314] hover:text-[#C65D3B]"
                    >
                      {a.invoice_number}
                    </Link>
                    <p className="text-xs text-[#7C6A5C]">
                      Total {formatINR(a.total_paise)} · Balance {formatINR(a.balance_paise)}
                    </p>
                  </div>
                  <span className="font-bold text-[#2D6A4F] tabular-nums">
                    {formatINR(a.allocated_paise)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
