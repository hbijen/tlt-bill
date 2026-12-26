import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import { formatDateIN, formatINR, PAYMENT_MODE_LABELS } from '../../shared/format';
import { useClient, useUpdateClientMutation } from '../hooks/useApi';
import { StatusBadge } from '../components/StatusBadge';

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = useClient(id);
  const updateClient = useUpdateClientMutation(id);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address1, setAddress1] = useState('');

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading client...
      </div>
    );
  }

  const { client, invoices, quotes, payments } = data;

  function startEdit() {
    setName(client.name);
    setPhone(client.phone ?? '');
    setEmail(client.email ?? '');
    setAddress1(client.address1 ?? '');
    setEditing(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await updateClient.mutateAsync({
      id: client.id,
      name: name.trim(),
      phone: phone.trim() || null,
      email: email.trim() || null,
      address1: address1.trim() || null,
    });
    setEditing(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/clients')}
            className="rounded-xl border border-[#E6DDD0] bg-white p-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#3B2314]">{client.name}</h1>
            <p className="text-xs text-[#7C6A5C]">
              Client #{client.number} {client.phone ? `· ${client.phone}` : ''}
            </p>
          </div>
        </div>
        {!editing && (
          <button
            onClick={startEdit}
            className="rounded-xl border border-[#E6DDD0] bg-white px-3.5 py-2 text-xs font-semibold text-[#3B2314] cursor-pointer"
          >
            Edit Client
          </button>
        )}
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white border border-[#E6DDD0] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className="rounded-xl border border-[#E6DDD0] px-3 py-2 text-sm"
            required
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone"
            className="rounded-xl border border-[#E6DDD0] px-3 py-2 text-sm"
          />
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="rounded-xl border border-[#E6DDD0] px-3 py-2 text-sm"
          />
          <input
            value={address1}
            onChange={(e) => setAddress1(e.target.value)}
            placeholder="Address"
            className="rounded-xl border border-[#E6DDD0] px-3 py-2 text-sm"
          />
          <div className="sm:col-span-2 flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-[#E6DDD0] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateClient.isPending}
              className="inline-flex items-center gap-1 rounded-xl bg-[#3B2314] text-white px-4 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4">
          <p className="text-[11px] uppercase font-semibold text-[#7C6A5C]">Total Paid</p>
          <p className="font-display text-xl font-bold text-[#2D6A4F] mt-1 tabular-nums">
            {formatINR(client.paid_to_date_paise)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4">
          <p className="text-[11px] uppercase font-semibold text-[#7C6A5C]">Balance Due</p>
          <p className="font-display text-xl font-bold text-[#C65D3B] mt-1 tabular-nums">
            {formatINR(client.balance_paise)}
          </p>
        </div>
      </div>

      <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#E6DDD0] font-display font-semibold text-[#3B2314]">
          Invoices ({invoices.length})
        </div>
        <div className="divide-y divide-[#F1ECE3]">
          {invoices.length === 0 ? (
            <p className="p-5 text-xs text-[#7C6A5C] text-center">No invoices yet.</p>
          ) : (
            invoices.map((inv) => (
              <Link
                key={inv.id}
                to={`/invoices/${inv.id}`}
                className="flex items-center justify-between px-5 py-3 hover:bg-[#FAF7F2]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{inv.number}</span>
                    <StatusBadge status={inv.status} />
                  </div>
                  <p className="text-xs text-[#7C6A5C]">{formatDateIN(inv.issue_date)}</p>
                </div>
                <span className="text-sm font-bold tabular-nums">{formatINR(inv.total_paise)}</span>
              </Link>
            ))
          )}
        </div>
      </section>

      {quotes.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#E6DDD0] font-display font-semibold text-[#3B2314]">
            Quotes ({quotes.length})
          </div>
          <div className="divide-y divide-[#F1ECE3]">
            {quotes.map((qt) => (
              <Link
                key={qt.id}
                to={`/quotes/${qt.id}`}
                className="flex items-center justify-between px-5 py-3 hover:bg-[#FAF7F2]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">Quote #{qt.number}</span>
                    <StatusBadge status={qt.status} kind="quote" />
                  </div>
                  <p className="text-xs text-[#7C6A5C]">{formatDateIN(qt.issue_date)}</p>
                </div>
                <span className="text-sm font-bold tabular-nums">{formatINR(qt.total_paise)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#E6DDD0] font-display font-semibold text-[#3B2314]">
          Receipts ({payments.length})
        </div>
        <div className="divide-y divide-[#F1ECE3]">
          {payments.length === 0 ? (
            <p className="p-5 text-xs text-[#7C6A5C] text-center">No payments yet.</p>
          ) : (
            payments.map((pay) => (
              <Link
                key={pay.id}
                to={`/payments/${pay.id}`}
                className="flex items-center justify-between px-5 py-3 hover:bg-[#FAF7F2]"
              >
                <div>
                  <span className="text-sm font-bold">RCP-{pay.number}</span>
                  <p className="text-xs text-[#7C6A5C]">
                    {formatDateIN(pay.payment_date)} · {PAYMENT_MODE_LABELS[pay.mode] ?? pay.mode}
                  </p>
                </div>
                <span className="text-sm font-bold text-[#2D6A4F] tabular-nums">
                  {formatINR(pay.amount_paise)}
                </span>
              </Link>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
