import React, { useState } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import {
  formatINR,
  formatINRPlain,
  paiseToRupeesInput,
  rupeesToPaise,
  todayISO,
} from '../../shared/format';
import { useRecordPaymentMutation, useSettings } from '../hooks/useApi';
import { renderAndUploadReceiptPdf } from '../pdf/pdfService';
import { ShareDocumentBar } from './ShareDocumentBar';
import type { Client, Invoice, Payment } from '../lib/types';

interface MarkPaidModalProps {
  invoice: Invoice;
  client: Client;
  onClose: () => void;
  onSuccess?: () => void;
}

const MODES: { id: 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other'; label: string }[] = [
  { id: 'upi', label: 'UPI' },
  { id: 'cash', label: 'Cash' },
  { id: 'bank_transfer', label: 'Bank' },
  { id: 'card', label: 'Card' },
  { id: 'other', label: 'Other' },
];

export function MarkPaidModal({ invoice, client, onClose, onSuccess }: MarkPaidModalProps) {
  const defaultPaise = invoice.balance_paise > 0 ? invoice.balance_paise : invoice.total_paise;
  const [amountRupees, setAmountRupees] = useState(paiseToRupeesInput(defaultPaise));
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [mode, setMode] = useState<'upi' | 'cash' | 'bank_transfer' | 'card' | 'other'>('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [receiptState, setReceiptState] = useState<{
    payment: Payment;
    updatedInvoice: Invoice;
    pdfUploaded: boolean;
    uploadingPdf: boolean;
  } | null>(null);
  const [activeClient, setActiveClient] = useState<Client>(client);

  const { data: settingsData } = useSettings();
  const recordPayment = useRecordPaymentMutation(invoice.id);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountPaise = rupeesToPaise(amountRupees);
    if (amountPaise <= 0) {
      setError('Enter a valid payment amount greater than zero.');
      return;
    }

    try {
      const res = await recordPayment.mutateAsync({
        amount_paise: amountPaise,
        payment_date: paymentDate,
        mode,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      setActiveClient(res.client);
      setReceiptState({
        payment: res.payment,
        updatedInvoice: res.invoice,
        pdfUploaded: false,
        uploadingPdf: true,
      });

      // Immediately generate & upload receipt PDF to R2
      if (settingsData?.settings) {
        try {
          await renderAndUploadReceiptPdf({
            payment: res.payment,
            client: res.client,
            allocations: [
              {
                invoice_number: res.invoice.number,
                issue_date: res.invoice.issue_date,
                total_paise: res.invoice.total_paise,
                allocated_paise: res.payment.amount_paise,
                balance_paise: res.invoice.balance_paise,
              },
            ],
            settings: settingsData.settings,
          });
          setReceiptState((prev) =>
            prev ? { ...prev, pdfUploaded: true, uploadingPdf: false } : prev
          );
        } catch {
          setReceiptState((prev) => (prev ? { ...prev, uploadingPdf: false } : prev));
        }
      } else {
        setReceiptState((prev) => (prev ? { ...prev, uploadingPdf: false } : prev));
      }

      onSuccess?.();
    } catch (err: any) {
      setError(err?.message || 'Failed to record payment');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-[1px]">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] border border-[#E6DDD0] shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-[#E6DDD0] bg-white rounded-t-3xl">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#3B2314]">
              {receiptState ? 'Receipt Ready' : 'Mark Paid / Record Payment'}
            </h3>
            <p className="text-xs text-[#7C6A5C]">
              {invoice.number} · {activeClient.name}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-[#7C6A5C] hover:bg-[#F1ECE3] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!receiptState ? (
          <form
            onSubmit={handleSubmit}
            className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
          >
            <div className="flex items-center justify-between rounded-2xl bg-white border border-[#E6DDD0] px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#7C6A5C]">
                Balance Due
              </span>
              <span className="text-lg font-bold text-[#C65D3B] tabular-nums">
                {formatINR(defaultPaise)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Amount Received (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1.5">
                Payment Mode
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl py-2 text-xs font-semibold border transition cursor-pointer ${
                      mode === m.id
                        ? 'bg-[#3B2314] text-white border-[#3B2314]'
                        : 'bg-white text-[#5B3A26] border-[#E6DDD0] hover:bg-[#F1ECE3]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Reference / UTR (optional)
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. UPI ref / last 4 digits"
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Receipt Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Advance paid / Final balance"
                className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
              />
            </div>

            {error && <p className="text-xs text-rose-600">{error}</p>}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-[#E6DDD0] bg-white py-2.5 text-sm font-medium text-[#5B3A26] hover:bg-[#F1ECE3] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={recordPayment.isPending}
                className="flex-[2] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2D6A4F] hover:bg-[#22543D] text-white py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {recordPayment.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Save & Create Receipt PDF
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
              <div>
                <p className="text-sm font-bold text-emerald-900">
                  Payment Recorded — RCP-{receiptState.payment.number}
                </p>
                <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                  {formatINR(receiptState.payment.amount_paise)} received ·{' '}
                  {receiptState.updatedInvoice.balance_paise <= 0
                    ? `${receiptState.updatedInvoice.number} is now Paid in Full`
                    : `Remaining balance: ${formatINR(receiptState.updatedInvoice.balance_paise)}`}
                </p>
              </div>
            </div>

            {receiptState.uploadingPdf ? (
              <div className="flex items-center gap-2 text-xs text-[#7C6A5C] px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Generating & saving Receipt PDF to R2...
              </div>
            ) : (
              <ShareDocumentBar
                kind="receipt"
                docNumber={`RCP-${receiptState.payment.number}`}
                shareToken={receiptState.payment.share_token}
                clientId={activeClient.id}
                clientName={activeClient.name}
                clientPhone={activeClient.phone}
                hasPdfInR2={receiptState.pdfUploaded}
                filename={`RCP-${receiptState.payment.number}.pdf`}
                messageText={`Hi ${activeClient.name}, thank you for your payment of ${formatINRPlain(receiptState.payment.amount_paise)} towards invoice ${receiptState.updatedInvoice.number}. Here is your receipt (RCP-${receiptState.payment.number}) from ${settingsData?.settings?.business_name || 'us'}.`}
                onPhoneUpdated={(phone) => setActiveClient((prev) => ({ ...prev, phone }))}
                onEnsurePdf={async () => {
                  if (!settingsData?.settings) throw new Error('Settings not loaded');
                  const res = await renderAndUploadReceiptPdf({
                    payment: receiptState.payment,
                    client: activeClient,
                    allocations: [
                      {
                        invoice_number: receiptState.updatedInvoice.number,
                        issue_date: receiptState.updatedInvoice.issue_date,
                        total_paise: receiptState.updatedInvoice.total_paise,
                        allocated_paise: receiptState.payment.amount_paise,
                        balance_paise: receiptState.updatedInvoice.balance_paise,
                      },
                    ],
                    settings: settingsData.settings,
                  });
                  setReceiptState((prev) => (prev ? { ...prev, pdfUploaded: true } : prev));
                  return { blob: res.blob, pdfUrl: res.receiptUrl };
                }}
              />
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-[#3B2314] text-white py-2.5 text-sm font-semibold hover:bg-[#5B3A26] cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
