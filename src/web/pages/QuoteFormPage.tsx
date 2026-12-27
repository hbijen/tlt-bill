import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  computeDiscountPaise,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  todayISO,
} from '../../shared/format';
import {
  useClientsLite,
  useCreateQuoteMutation,
  useProducts,
  useQuote,
  useSettings,
  useUpdateQuoteMutation,
} from '../hooks/useApi';
import { renderAndUploadQuotePdf } from '../pdf/pdfService';

interface DraftItem {
  key: string;
  product_id: string | null;
  name: string;
  notes: string;
  unitPriceRupees: string;
  quantity: string;
  tag: string;
}

const emptyItem = (): DraftItem => ({
  key: crypto.randomUUID(),
  product_id: null,
  name: '',
  notes: '',
  unitPriceRupees: '',
  quantity: '1',
  tag: '',
});

export function QuoteFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: settingsData } = useSettings();
  const { data: clientsData } = useClientsLite();
  const { data: productsData } = useProducts('', '');
  const { data: existingData, isLoading } = useQuote(id);

  const createQuote = useCreateQuoteMutation();
  const updateQuote = useUpdateQuoteMutation(id ?? '');

  const [clientId, setClientId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [issueDate, setIssueDate] = useState(todayISO());
  const [validUntil, setValidUntil] = useState('');
  const [discountValue, setDiscountValue] = useState('0');
  const [isAmountDiscount, setIsAmountDiscount] = useState(true);
  const [depositRupees, setDepositRupees] = useState('');
  const [terms, setTerms] = useState('');
  const [publicNotes, setPublicNotes] = useState('');
  const [items, setItems] = useState<DraftItem[]>([emptyItem()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isEdit && existingData) {
      const qt = existingData.quote;
      setClientId(qt.client_id);
      setClientSearch(existingData.client?.name ?? '');
      setIssueDate(qt.issue_date);
      setValidUntil(qt.valid_until ?? '');
      setDiscountValue(String(qt.discount_value || 0));
      setIsAmountDiscount(Boolean(qt.is_amount_discount));
      setDepositRupees(
        qt.deposit_requested_paise > 0 ? paiseToRupeesInput(qt.deposit_requested_paise) : ''
      );
      setTerms(qt.terms ?? '');
      setPublicNotes(qt.public_notes ?? '');
      if (existingData.items.length > 0) {
        setItems(
          existingData.items.map((it) => ({
            key: it.id || crypto.randomUUID(),
            product_id: it.product_id ?? null,
            name: it.name,
            notes: it.notes ?? '',
            unitPriceRupees: paiseToRupeesInput(it.unit_price_paise),
            quantity: String(it.quantity),
            tag: it.tag ?? '',
          }))
        );
      }
    }
  }, [isEdit, existingData]);

  const clientsList = clientsData?.clients ?? [];
  const filteredClients = clientSearch.trim()
    ? clientsList.filter(
        (c) =>
          c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
          (c.phone ?? '').includes(clientSearch.trim())
      )
    : clientsList.slice(0, 8);
  const selectedClient = clientsList.find((c) => c.id === clientId) || existingData?.client;

  const computed = items.map((it) => {
    const unitPaise = rupeesToPaise(it.unitPriceRupees);
    const qty = Math.max(0, parseFloat(it.quantity) || 0);
    return { ...it, unit_price_paise: unitPaise, qty, line_total_paise: Math.round(unitPaise * qty) };
  });
  const subtotalPaise = computed.reduce((s, it) => s + it.line_total_paise, 0);
  const discountPaise = computeDiscountPaise(
    subtotalPaise,
    parseFloat(discountValue) || 0,
    isAmountDiscount
  );
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);

  function handleSelectProduct(rowKey: string, productName: string) {
    const prod = (productsData?.products ?? []).find(
      (p) => p.name.toLowerCase() === productName.trim().toLowerCase()
    );
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== rowKey) return it;
        if (!prod) return { ...it, name: productName };
        return {
          ...it,
          product_id: prod.id,
          name: prod.name,
          notes: prod.notes ?? it.notes,
          unitPriceRupees: paiseToRupeesInput(prod.price_paise),
          tag: prod.tag ?? it.tag,
        };
      })
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!clientId) return setError('Select a client');
    const valid = computed.filter((it) => it.name.trim() && it.qty > 0);
    if (valid.length === 0) return setError('Add at least one item');

    const payload = {
      client_id: clientId,
      issue_date: issueDate,
      valid_until: validUntil || null,
      status: isEdit ? existingData?.quote.status : 'sent',
      discount_value: parseFloat(discountValue) || 0,
      is_amount_discount: isAmountDiscount,
      deposit_requested_paise: rupeesToPaise(depositRupees),
      terms: terms.trim() || null,
      public_notes: publicNotes.trim() || null,
      items: valid.map((it) => ({
        product_id: it.product_id,
        name: it.name.trim(),
        notes: it.notes.trim() || null,
        unit_price_paise: it.unit_price_paise,
        quantity: it.qty,
        tag: it.tag.trim() || null,
      })),
    };

    try {
      setSaving(true);
      let saved: any;
      let targetId: string;
      if (isEdit && id) {
        const res = await updateQuote.mutateAsync(payload);
        saved = res.quote;
        targetId = id;
      } else {
        const res = await createQuote.mutateAsync(payload);
        saved = res.quote;
        targetId = res.id;
      }
      if (settingsData?.settings && selectedClient) {
        try {
          await renderAndUploadQuotePdf({
            quote: saved,
            items: valid.map((it, idx) => ({
              sort_order: idx,
              name: it.name.trim(),
              notes: it.notes.trim() || null,
              unit_price_paise: it.unit_price_paise,
              quantity: it.qty,
              tag: it.tag.trim() || null,
              line_total_paise: it.line_total_paise,
            })),
            client: selectedClient,
            settings: settingsData.settings,
          });
        } catch {
          // non-fatal
        }
      }
      navigate(`/quotes/${targetId}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to save quote');
    } finally {
      setSaving(false);
    }
  }

  if (isEdit && isLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading quote...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate(-1)}
          className="rounded-xl border border-[#E6DDD0] bg-white p-2 text-[#5B3A26] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="font-display text-2xl font-semibold text-[#3B2314]">
          {isEdit ? `Edit Quote #${existingData?.quote.number}` : 'New Quote / Estimate'}
        </h1>
      </div>

      <datalist id="tlt-quote-products">
        {(productsData?.products ?? []).map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>

      <form onSubmit={handleSubmit} className="space-y-5">
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 space-y-2">
          <label className="block text-sm font-bold text-[#3B2314]">Client</label>
          <input
            type="text"
            value={clientSearch}
            onChange={(e) => {
              setClientSearch(e.target.value);
              if (clientId) setClientId('');
            }}
            placeholder="Search client by name or phone..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
          />
          {!clientId && (
            <div className="max-h-40 overflow-y-auto rounded-xl border border-[#E6DDD0] divide-y divide-[#F1ECE3]">
              {filteredClients.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    setClientId(c.id);
                    setClientSearch(c.name);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#FAF7F2] flex justify-between text-sm cursor-pointer"
                >
                  <span>{c.name}</span>
                  <span className="text-xs text-[#7C6A5C]">{c.phone || '—'}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Issue Date</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Valid Until</label>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              Advance Requested (₹)
            </label>
            <input
              type="number"
              step="0.01"
              value={depositRupees}
              onChange={(e) => setDepositRupees(e.target.value)}
              placeholder="e.g. 1500"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-[#3B2314]">Items</h2>
            <button
              type="button"
              onClick={() => setItems((p) => [...p, emptyItem()])}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {items.map((it, idx) => (
            <div key={it.key} className="grid grid-cols-12 gap-2 items-center">
              <input
                list="tlt-quote-products"
                value={it.name}
                onChange={(e) => handleSelectProduct(it.key, e.target.value)}
                placeholder="Item name"
                className="col-span-12 sm:col-span-5 rounded-lg border border-[#E6DDD0] px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                value={it.quantity}
                onChange={(e) =>
                  setItems((p) =>
                    p.map((r) => (r.key === it.key ? { ...r, quantity: e.target.value } : r))
                  )
                }
                className="col-span-4 sm:col-span-2 rounded-lg border border-[#E6DDD0] px-2.5 py-2 text-sm tabular-nums"
              />
              <input
                type="number"
                step="0.01"
                value={it.unitPriceRupees}
                onChange={(e) =>
                  setItems((p) =>
                    p.map((r) => (r.key === it.key ? { ...r, unitPriceRupees: e.target.value } : r))
                  )
                }
                placeholder="Rate ₹"
                className="col-span-4 sm:col-span-2 rounded-lg border border-[#E6DDD0] px-2.5 py-2 text-sm tabular-nums"
              />
              <span className="col-span-3 sm:col-span-2 text-right text-sm font-bold tabular-nums">
                {formatINR(computed[idx]?.line_total_paise ?? 0)}
              </span>
              <div className="col-span-1 flex justify-end">
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setItems((p) => p.filter((r) => r.key !== it.key))}
                    className="p-1 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>

        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <input
              type="text"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="Terms (e.g. Please pay 25% in advance.)"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={publicNotes}
              onChange={(e) => setPublicNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[#7C6A5C]">Subtotal</span>
              <span className="tabular-nums font-semibold">{formatINR(subtotalPaise)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#7C6A5C]">Discount</span>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-20 rounded-lg border border-[#E6DDD0] px-2 py-1 text-right tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setIsAmountDiscount((v) => !v)}
                  className="rounded-lg border border-[#E6DDD0] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  {isAmountDiscount ? '₹' : '%'}
                </button>
              </div>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#E6DDD0] font-display text-xl font-bold text-[#C65D3B]">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(totalPaise)}</span>
            </div>
          </div>
        </section>

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-6 py-3 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Quote & Generate PDF
          </button>
        </div>
      </form>
    </div>
  );
}
