import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  Loader2,
  Plus,
  ReceiptText,
  UserPlus,
} from 'lucide-react';
import { formatDateIN, formatINR, PAYMENT_MODE_LABELS } from '../../shared/format';
import { useDashboard, useSettings } from '../hooks/useApi';
import { StatusBadge } from '../components/StatusBadge';
import { MarkPaidModal } from '../components/MarkPaidModal';
import { ExpenseModal } from '../components/ExpenseModal';
import type { AuthUser, Client, Invoice } from '../lib/types';

export function DashboardPage({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const { data, isLoading, error } = useDashboard();
  const { data: settingsData } = useSettings();
  const businessName = settingsData?.settings?.business_name || 'Billing';
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        Could not load dashboard summary.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Dashboard
          </h1>
          <p className="text-sm text-[#7C6A5C] mt-0.5">
            {businessName} · {data.counts.invoices.toLocaleString('en-IN')} bills ·{' '}
            {data.counts.clients.toLocaleString('en-IN')} clients
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => navigate('/invoices/new')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold transition cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" /> New Bill
          </button>
          <button
            onClick={() => navigate('/quotes/new')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer"
          >
            <ReceiptText className="w-4 h-4" /> New Quote
          </button>
          <button
            onClick={() => setShowExpenseModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Log Expense
          </button>
          <button
            onClick={() => navigate('/clients')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-3.5 py-2.5 text-sm font-semibold transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Clients
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> Pending ({data.fyLabel})
          </p>
          <p className="font-display text-xl sm:text-2xl font-semibold text-[#C65D3B] mt-1 tabular-nums">
            {formatINR(data.outstanding.totalPaise)}
          </p>
          <p className="text-xs text-amber-800 mt-1">
            {data.outstanding.count} pending {data.outstanding.count === 1 ? 'bill' : 'bills'}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7C6A5C]">
            Active Orders
          </p>
          <p className="font-display text-xl sm:text-2xl font-semibold text-[#3B2314] mt-1 tabular-nums">
            {data.counts.invoices.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-[#7C6A5C] mt-1">{data.counts.openQuotes} open quotes</p>
        </div>
      </div>

      {/* Pending Bills (Current FY) */}
      {data.unpaidInvoices.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6DDD0] flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#3B2314]">
              Pending Payments · {data.fyLabel} ({data.outstanding.count})
            </h2>
            <Link
              to={user.role === 'staff' ? '/invoices?status=unpaid' : '/reports?tab=pending'}
              className="text-xs font-semibold text-[#C65D3B] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              {user.role === 'staff' ? 'View all' : 'All pending'}{' '}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-[#F1ECE3]">
            {data.unpaidInvoices.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FAF7F2]/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/invoices/${inv.id}`}
                      className="text-sm font-semibold text-[#3B2314] hover:text-[#C65D3B]"
                    >
                      {inv.number}
                    </Link>
                    <StatusBadge status={inv.status} />
                  </div>
                  <p className="text-xs text-[#7C6A5C] truncate mt-0.5">
                    {inv.client_name} · {formatDateIN(inv.issue_date)}
                    {inv.event_name ? ` · ${inv.event_name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-sm font-bold text-[#C65D3B] tabular-nums">
                      {formatINR(inv.balance_paise)}
                    </p>
                    <p className="text-[11px] text-[#7C6A5C] tabular-nums">
                      of {formatINR(inv.total_paise)}
                    </p>
                  </div>
                  <button
                    onClick={() => setPayingInvoice(inv)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#2D6A4F] hover:bg-[#22543D] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Invoices & Recent Receipts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6DDD0] flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#3B2314]">Recent Bills</h2>
            <Link to="/invoices" className="text-xs font-semibold text-[#C65D3B] hover:underline">
              All bills
            </Link>
          </div>
          <div className="divide-y divide-[#F1ECE3]">
            {data.recentInvoices.map((inv) => (
              <Link
                key={inv.id}
                to={`/invoices/${inv.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#FAF7F2]/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#2A1A10]">{inv.number}</span>
                    <StatusBadge status={inv.status} />
                  </div>
                  <p className="text-xs text-[#7C6A5C] truncate">
                    {inv.client_name} · {formatDateIN(inv.issue_date)}
                  </p>
                </div>
                <span className="text-sm font-semibold text-[#3B2314] tabular-nums shrink-0">
                  {formatINR(inv.total_paise)}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6DDD0] flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#3B2314]">Recent Receipts</h2>
            <Link to="/payments" className="text-xs font-semibold text-[#C65D3B] hover:underline">
              All receipts
            </Link>
          </div>
          <div className="divide-y divide-[#F1ECE3]">
            {data.recentPayments.map((pay) => (
              <Link
                key={pay.id}
                to={`/payments/${pay.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#FAF7F2]/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#2A1A10]">
                    RCP-{pay.number}{' '}
                    <span className="text-xs font-normal text-[#7C6A5C]">
                      · {PAYMENT_MODE_LABELS[pay.mode] ?? pay.mode}
                    </span>
                  </p>
                  <p className="text-xs text-[#7C6A5C] truncate">
                    {pay.client_name} · {formatDateIN(pay.payment_date)}
                    {pay.invoice_numbers ? ` · ${pay.invoice_numbers}` : ''}
                  </p>
                </div>
                <span className="text-sm font-semibold text-[#2D6A4F] tabular-nums shrink-0">
                  {formatINR(pay.amount_paise)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {payingInvoice && (
        <MarkPaidModal
          invoice={payingInvoice}
          client={
            {
              id: payingInvoice.client_id,
              legacy_id: null,
              number: '',
              name: payingInvoice.client_name ?? 'Client',
              phone: payingInvoice.client_phone ?? null,
              email: null,
              address1: null,
              city: null,
              state: null,
              postal_code: null,
              gstin: null,
              private_notes: null,
              balance_paise: payingInvoice.balance_paise,
              paid_to_date_paise: 0,
              deleted_at: null,
              created_at: '',
              updated_at: '',
            } satisfies Client
          }
          onClose={() => setPayingInvoice(null)}
        />
      )}

      {showExpenseModal && <ExpenseModal onClose={() => setShowExpenseModal(false)} />}
    </div>
  );
}
