import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Loader2,
  Plus,
  ReceiptText,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  EXPENSE_TYPE_LABELS,
  formatDateIN,
  formatINR,
  formatINRPlain,
  PAYMENT_MODE_LABELS,
} from '../../shared/format';
import {
  useDeleteExpenseMutation,
  useDeleteInvoiceMutation,
  useInvoice,
  useSettings,
} from '../hooks/useApi';
import { renderAndUploadInvoicePdf } from '../pdf/pdfService';
import { StatusBadge } from '../components/StatusBadge';
import { ShareDocumentBar } from '../components/ShareDocumentBar';
import { MarkPaidModal } from '../components/MarkPaidModal';
import { ExpenseModal } from '../components/ExpenseModal';
import type { AuthUser } from '../lib/types';

export function InvoiceDetailPage({ user }: { user: AuthUser }) {
  const canDelete = user.role === 'superadmin' || user.role === 'admin';
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, isLoading, error } = useInvoice(id);
  const { data: settingsData } = useSettings();
  const deleteInvoice = useDeleteInvoiceMutation();
  const deleteExpense = useDeleteExpenseMutation();
  const [showPayModal, setShowPayModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading bill...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        Invoice not found.
      </div>
    );
  }

  const { invoice, items, client, payments, quote, expenses = [], fulfillment_cost_paise = 0 } = data;
  const orderMarginPaise = invoice.total_paise - fulfillment_cost_paise;
  const canPay = invoice.status !== 'cancelled' && invoice.balance_paise > 0;

  async function handleDelete() {
    if (!confirm(`Delete invoice ${invoice.number}? This keeps the number reserved for audit.`)) {
      return;
    }
    await deleteInvoice.mutateAsync(invoice.id);
    navigate('/invoices');
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/invoices')}
            className="rounded-xl border border-[#E6DDD0] bg-white p-2 text-[#5B3A26] hover:bg-[#F1ECE3] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-2xl font-semibold text-[#3B2314]">
                {invoice.number}
              </h1>
              <StatusBadge status={invoice.status} />
            </div>
            <p className="text-xs text-[#7C6A5C] mt-0.5">
              Issued {formatDateIN(invoice.issue_date)}
              {invoice.created_by_label ? ` · by ${invoice.created_by_label}` : ''}
              {invoice.event_name ? ` · ${invoice.event_name}` : ''}
              {quote ? (
                <>
                  {' '}
                  · From{' '}
                  <Link to={`/quotes/${quote.id}`} className="underline text-[#C65D3B]">
                    Quote #{quote.number}
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {canPay && (
            <button
              onClick={() => setShowPayModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2D6A4F] hover:bg-[#22543D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Mark Paid
            </button>
          )}
          <Link
            to={`/invoices/${invoice.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-3 py-2.5 text-sm font-semibold"
          >
            <Edit3 className="w-4 h-4" /> Edit
          </Link>
          {canDelete && (
            <button
              onClick={handleDelete}
              disabled={deleteInvoice.isPending}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 px-3 py-2.5 text-sm font-medium cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Share Invoice PDF Bar */}
      <ShareDocumentBar
        kind="invoice"
        docNumber={invoice.number}
        shareToken={invoice.share_token}
        clientId={client.id}
        clientName={client.name}
        clientPhone={client.phone}
        hasPdfInR2={Boolean(invoice.pdf_r2_key)}
        pdfGeneratedAt={invoice.pdf_generated_at}
        filename={`${invoice.number}.pdf`}
        messageText={
          invoice.balance_paise > 0
            ? `Hi ${client.name}, here is your bill ${invoice.number} from ${settingsData?.settings?.business_name || 'us'} for ${formatINRPlain(invoice.total_paise)} (Balance due: ${formatINRPlain(invoice.balance_paise)}).`
            : `Hi ${client.name}, here is your bill ${invoice.number} from ${settingsData?.settings?.business_name || 'us'} for ${formatINRPlain(invoice.total_paise)} (Paid in full). Thank you!`
        }
        onEnsurePdf={async () => {
          if (!settingsData?.settings) throw new Error('Settings not loaded');
          const res = await renderAndUploadInvoicePdf({
            invoice,
            items,
            client,
            settings: settingsData.settings,
          });
          return { blob: res.blob, pdfUrl: res.pdfUrl };
        }}
      />

      {/* Invoice Body Card */}
      <div className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:justify-between gap-4 border-b border-[#F1ECE3] pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
              Client
            </p>
            <Link
              to={`/clients/${client.id}`}
              className="text-base font-bold text-[#3B2314] hover:text-[#C65D3B]"
            >
              {client.name}
            </Link>
            {client.phone && <p className="text-xs text-[#5B4A3E] mt-0.5">{client.phone}</p>}
            {client.email && <p className="text-xs text-[#7C6A5C]">{client.email}</p>}
            {client.address1 && <p className="text-xs text-[#7C6A5C] mt-0.5">{client.address1}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
              Amount Summary
            </p>
            <p className="font-display text-2xl font-bold text-[#3B2314] tabular-nums">
              {formatINR(invoice.total_paise)}
            </p>
            {invoice.balance_paise > 0 ? (
              <p className="text-xs font-semibold text-[#C65D3B] tabular-nums">
                Balance Due: {formatINR(invoice.balance_paise)}
              </p>
            ) : invoice.status === 'paid' ? (
              <p className="text-xs font-semibold text-emerald-700">Paid in full</p>
            ) : null}
          </div>
        </div>

        {/* Line Items */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-[#7C6A5C] border-b border-[#E6DDD0]">
                <th className="text-left py-2 pr-3">Item</th>
                <th className="text-right py-2 px-2">Qty</th>
                <th className="text-right py-2 px-2">Rate</th>
                <th className="text-right py-2 pl-2">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1ECE3]">
              {items.map((it, idx) => (
                <tr key={it.id ?? idx}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-[#2A1A10]">{it.name}</p>
                    {it.notes && <p className="text-xs text-[#7C6A5C]">{it.notes}</p>}
                    {it.tag && (
                      <span className="inline-block mt-0.5 text-[10px] font-medium bg-[#FAF7F2] border border-[#E6DDD0] text-[#C65D3B] px-1.5 py-0.5 rounded-full">
                        {it.tag}
                      </span>
                    )}
                  </td>
                  <td className="text-right py-2.5 px-2 tabular-nums text-[#5B4A3E]">
                    {it.quantity}
                  </td>
                  <td className="text-right py-2.5 px-2 tabular-nums text-[#5B4A3E]">
                    {formatINR(it.unit_price_paise)}
                  </td>
                  <td className="text-right py-2.5 pl-2 font-semibold tabular-nums text-[#2A1A10]">
                    {formatINR(it.line_total_paise ?? Math.round(it.unit_price_paise * it.quantity))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end pt-2 border-t border-[#E6DDD0]">
          <div className="w-60 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#7C6A5C]">Subtotal</span>
              <span className="tabular-nums">{formatINR(invoice.subtotal_paise)}</span>
            </div>
            {invoice.discount_paise > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>
                  Discount{invoice.is_amount_discount ? '' : ` (${invoice.discount_value}%)`}
                </span>
                <span className="tabular-nums">- {formatINR(invoice.discount_paise)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-[#3B2314] pt-1.5 border-t border-[#E6DDD0]">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(invoice.total_paise)}</span>
            </div>
            {invoice.paid_paise > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Paid</span>
                <span className="tabular-nums">{formatINR(invoice.paid_paise)}</span>
              </div>
            )}
            {invoice.balance_paise > 0 && (
              <div className="flex justify-between font-bold text-[#C65D3B]">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatINR(invoice.balance_paise)}</span>
              </div>
            )}
          </div>
        </div>

        {(invoice.public_notes || invoice.terms || invoice.private_notes) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#F1ECE3] text-xs text-[#5B4A3E]">
            {invoice.public_notes && (
              <div>
                <p className="font-semibold text-[#7C6A5C] uppercase mb-1">Public Notes</p>
                <p className="whitespace-pre-line">{invoice.public_notes}</p>
              </div>
            )}
            {invoice.terms && (
              <div>
                <p className="font-semibold text-[#7C6A5C] uppercase mb-1">Terms</p>
                <p className="whitespace-pre-line">{invoice.terms}</p>
              </div>
            )}
            {invoice.private_notes && (
              <div className="sm:col-span-2 rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2">
                <p className="font-semibold text-amber-800 uppercase mb-0.5">Internal Note</p>
                <p className="text-amber-900">{invoice.private_notes}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Linked Payments & Receipts */}
      <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6DDD0] flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#3B2314] flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-[#2D6A4F]" /> Payments & Receipts ({payments.length})
          </h2>
          {canPay && (
            <button
              onClick={() => setShowPayModal(true)}
              className="text-xs font-semibold text-[#2D6A4F] hover:underline cursor-pointer"
            >
              + Record payment
            </button>
          )}
        </div>
        {payments.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-[#7C6A5C]">
            No payments recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {payments.map((pay) => (
              <div
                key={pay.id}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF7F2]/60"
              >
                <div>
                  <Link
                    to={`/payments/${pay.id}`}
                    className="text-sm font-bold text-[#3B2314] hover:text-[#C65D3B]"
                  >
                    RCP-{pay.number}
                  </Link>
                  <p className="text-xs text-[#7C6A5C]">
                    {formatDateIN(pay.payment_date)} · {PAYMENT_MODE_LABELS[pay.mode] ?? pay.mode}
                    {pay.reference ? ` · ${pay.reference}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-[#2D6A4F] tabular-nums">
                    {formatINR(pay.allocated_paise ?? pay.amount_paise)}
                  </span>
                  <Link
                    to={`/payments/${pay.id}`}
                    className="rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#F1ECE3]"
                  >
                    Send Receipt
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Order Fulfillment Expenses */}
      <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6DDD0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#3B2314] flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#C65D3B]" /> Order Expenses ({expenses.length})
            </h2>
            {fulfillment_cost_paise > 0 && (
              <p className="text-xs text-[#7C6A5C] mt-0.5 tabular-nums">
                Cost: <strong className="text-[#3B2314]">{formatINR(fulfillment_cost_paise)}</strong>
                {' · '}
                Est. Margin:{' '}
                <strong className={orderMarginPaise >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {formatINR(orderMarginPaise)}
                </strong>
              </p>
            )}
          </div>
          <button
            onClick={() => setShowExpenseModal(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] border border-[#E6DDD0] px-2.5 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#F1ECE3] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Order Expense
          </button>
        </div>
        {expenses.length === 0 ? (
          <div className="px-5 py-5 text-center text-xs text-[#7C6A5C]">
            No fulfillment expenses linked to this order yet.
          </div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {expenses.map((exp) => (
              <div
                key={exp.id}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF7F2]/60"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#2A1A10]">{exp.title}</p>
                  <p className="text-xs text-[#7C6A5C]">
                    {EXPENSE_TYPE_LABELS[exp.expense_type]} · {exp.category} ·{' '}
                    {formatDateIN(exp.expense_date)}
                    {exp.vendor_name ? ` · ${exp.vendor_name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-bold text-[#3B2314] tabular-nums">
                    {formatINR(exp.amount_paise)}
                  </span>
                  {exp.receipt_r2_key && (
                    <a
                      href={`/api/expenses/${exp.id}/receipt`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] p-1.5 text-[#3B2314] hover:bg-[#F1ECE3]"
                      title="View bill"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => {
                        if (confirm(`Delete expense "${exp.title}"?`)) deleteExpense.mutate(exp.id);
                      }}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showPayModal && (
        <MarkPaidModal
          invoice={invoice}
          client={client}
          onClose={() => setShowPayModal(false)}
        />
      )}

      {showExpenseModal && (
        <ExpenseModal
          defaultType="fulfillment"
          defaultInvoiceId={invoice.id}
          defaultInvoiceLabel={`${invoice.number} · ${client.name}`}
          onClose={() => setShowExpenseModal(false)}
        />
      )}
    </div>
  );
}
