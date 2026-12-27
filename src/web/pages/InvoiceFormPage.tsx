import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, Trash2, UserPlus } from 'lucide-react';
import {
  computeDiscountPaise,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  todayISO,
} from '../../shared/format';
import {
  useClientsLite,
  useCreateClientMutation,
  useCreateInvoiceMutation,
  useInvoice,
  useProducts,
  useSettings,
  useUpdateInvoiceMutation,
} from '../hooks/useApi';
import { renderAndUploadInvoicePdf } from '../pdf/pdfService';

interface DraftItem {
  key: string;
  product_id: string | null;
  name: string;
  notes: string;
  unitPriceRupees: string;
  quantity: string;
  tag: string;
}

function emptyItem(): DraftItem {
  return {
    key: crypto.randomUUID(),
    product_id: null,
    name: '',
    notes: '',
    unitPriceRupees: '',
    quantity: '1',
    tag: '',
  };
}

export function InvoiceFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: settingsData } = useSettings();
  const { data: clientsData } = useClientsLite();
  const { data: productsData } = useProducts('', '');
  const { data: existingData, isLoading: loadingExisting } = useInvoice(id);

  const createClient = useCreateClientMutation();
  const createInvoice = useCreateInvoiceMutation();
  const updateInvoice = useUpdateInvoiceMutation(id ?? '');

  const [clientId, setClientId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');

  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<'draft' | 'sent'>('sent');
  const [discountValue, setDiscountValue] = useState('0');
  const [isAmountDiscount, setIsAmountDiscount] = useState(true);
  const [depositRupees, setDepositRupees] = useState('');
  const [tag, setTag] = useState('');
  const [eventName, setEventName] = useState('');
  const [publicNotes, setPublicNotes] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [items, setItems] = useState<DraftItem[]>([emptyItem()]);
  const [savingLabel, setSavingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isEdit && existingData) {
      const inv = existingData.invoice;
      setClientId(inv.client_id);
      setClientSearch(existingData.client?.name ?? '');
      setIssueDate(inv.issue_date);
      setDueDate(inv.due_date ?? '');
      setStatus(inv.status === 'draft' ? 'draft' : 'sent');
      setDiscountValue(String(inv.discount_value || 0));
      setIsAmountDiscount(Boolean(inv.is_amount_discount));
      setDepositRupees(
        inv.deposit_requested_paise > 0 ? paiseToRupeesInput(inv.deposit_requested_paise) : ''
      );
      setTag(inv.tag ?? '');
      setEventName(inv.event_name ?? '');
      setPublicNotes(inv.public_notes ?? '');
      setPrivateNotes(inv.private_notes ?? '');
      setTerms(inv.terms ?? '');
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

  useEffect(() => {
    if (!isEdit && settingsData?.settings?.default_invoice_terms && !terms) {
      setTerms(settingsData.settings.default_invoice_terms);
    }
  }, [isEdit, settingsData, terms]);

  const clientsList = clientsData?.clients ?? [];
  const filteredClients = clientSearch.trim()
    ? clientsList.filter(
        (c) =>
          c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
          (c.phone ?? '').includes(clientSearch.trim())
      )
    : clientsList.slice(0, 8);

  const selectedClient = clientsList.find((c) => c.id === clientId) || existingData?.client;

  const computedItems = items.map((it) => {
    const unitPaise = rupeesToPaise(it.unitPriceRupees);
    const qty = Math.max(0, parseFloat(it.quantity) || 0);
    return {
      ...it,
      unit_price_paise: unitPaise,
      quantity_num: qty,
      line_total_paise: Math.round(unitPaise * qty),
    };
  });
  const subtotalPaise = computedItems.reduce((s, it) => s + it.line_total_paise, 0);
  const discountPaise = computeDiscountPaise(
    subtotalPaise,
    parseFloat(discountValue) || 0,
    isAmountDiscount
  );
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);

  async function handleQuickCreateClient() {
    if (!newClientName.trim()) return;
    setError(null);
    try {
      const res = await createClient.mutateAsync({
        name: newClientName.trim(),
        phone: newClientPhone.trim() || null,
      });
      setClientId(res.client.id);
      setClientSearch(res.client.name);
      setShowNewClient(false);
      setNewClientName('');
      setNewClientPhone('');
    } catch (e: any) {
      setError(e?.message || 'Could not create client');
    }
  }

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

  async function handleSubmit(e: React.FormEvent, saveAsDraft: boolean) {
    e.preventDefault();
    setError(null);
    if (!clientId) {
      setError('Please select or create a client.');
      return;
    }
    const validItems = computedItems.filter((it) => it.name.trim() && it.quantity_num > 0);
    if (validItems.length === 0) {
      setError('Add at least one item with a name and quantity.');
      return;
    }

    const payload = {
      client_id: clientId,
      status: saveAsDraft ? 'draft' : isEdit ? existingData?.invoice.status : 'sent',
      issue_date: issueDate,
      due_date: dueDate || null,
      discount_value: parseFloat(discountValue) || 0,
      is_amount_discount: isAmountDiscount,
      deposit_requested_paise: rupeesToPaise(depositRupees),
      tag: tag.trim() || null,
      event_name: eventName.trim() || null,
      public_notes: publicNotes.trim() || null,
      private_notes: privateNotes.trim() || null,
      terms: terms.trim() || null,
      items: validItems.map((it) => ({
        product_id: it.product_id,
        name: it.name.trim(),
        notes: it.notes.trim() || null,
        unit_price_paise: it.unit_price_paise,
        quantity: it.quantity_num,
        tag: it.tag.trim() || null,
      })),
    };

    try {
      setSavingLabel('Saving bill...');
      let savedInvoice: any;
      let targetId: string;
      if (isEdit && id) {
        const res = await updateInvoice.mutateAsync(payload);
        savedInvoice = res.invoice;
        targetId = id;
      } else {
        const res = await createInvoice.mutateAsync(payload);
        savedInvoice = res.invoice;
        targetId = res.id;
      }

      // Auto-generate PDF and upload to R2 when finalized
      if (!saveAsDraft && settingsData?.settings && selectedClient) {
        setSavingLabel('Uploading PDF to R2...');
        try {
          await renderAndUploadInvoicePdf({
            invoice: savedInvoice,
            items: validItems.map((it, idx) => ({
              sort_order: idx,
              name: it.name.trim(),
              notes: it.notes.trim() || null,
              unit_price_paise: it.unit_price_paise,
              quantity: it.quantity_num,
              tag: it.tag.trim() || null,
              line_total_paise: it.line_total_paise,
            })),
            client: selectedClient,
            settings: settingsData.settings,
          });
        } catch {
          // Non-fatal: user can still generate/share from detail page
        }
      }

      navigate(`/invoices/${targetId}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to save bill');
    } finally {
      setSavingLabel(null);
    }
  }

  if (isEdit && loadingExisting) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading bill...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate(-1)}
          className="rounded-xl border border-[#E6DDD0] bg-white p-2 text-[#5B3A26] hover:bg-[#F1ECE3] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#3B2314]">
            {isEdit ? `Edit ${existingData?.invoice.number ?? 'Bill'}` : 'New Bill of Supply'}
          </h1>
          <p className="text-xs text-[#7C6A5C]">GST Composition · PDF auto-saved to R2 on finalize</p>
        </div>
      </div>

      <datalist id="tlt-products-list">
        {(productsData?.products ?? []).map((p) => (
          <option key={p.id} value={p.name}>
            {formatINR(p.price_paise)}
          </option>
        ))}
      </datalist>

      <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-5">
        {/* Client Selection */}
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#3B2314]">Client</h2>
            <button
              type="button"
              onClick={() => setShowNewClient((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C65D3B] hover:underline cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" /> {showNewClient ? 'Cancel' : 'Quick Add Client'}
            </button>
          </div>

          {showNewClient ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3">
              <input
                type="text"
                placeholder="Client Name *"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                className="rounded-lg border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
              />
              <input
                type="tel"
                placeholder="WhatsApp Phone"
                value={newClientPhone}
                onChange={(e) => setNewClientPhone(e.target.value)}
                className="rounded-lg border border-[#E6DDD0] bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={handleQuickCreateClient}
                disabled={createClient.isPending}
                className="rounded-lg bg-[#3B2314] text-white px-3 py-2 text-sm font-semibold hover:bg-[#5B3A26] cursor-pointer"
              >
                Save & Select
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => {
                  setClientSearch(e.target.value);
                  if (clientId && e.target.value !== selectedClient?.name) setClientId('');
                }}
                placeholder="Search client by name or phone..."
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
              />
              {!clientId && filteredClients.length > 0 && (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E6DDD0] divide-y divide-[#F1ECE3] bg-white">
                  {filteredClients.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        setClientId(c.id);
                        setClientSearch(c.name);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-[#FAF7F2] flex items-center justify-between text-sm cursor-pointer"
                    >
                      <span className="font-medium text-[#2A1A10]">{c.name}</span>
                      <span className="text-xs text-[#7C6A5C]">{c.phone || 'No phone'}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedClient && (
                <p className="text-xs text-emerald-700 font-medium">
                  Selected: {selectedClient.name}{' '}
                  {selectedClient.phone ? `· ${selectedClient.phone}` : '· (no phone saved yet)'}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Meta */}
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Issue Date</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Due Date</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Event / Occasion</label>
            <input
              type="text"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder="e.g. Birthday, Heijingpot"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Tag</label>
            <input
              type="text"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="e.g. Catering"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
          </div>
        </section>

        {/* Line Items */}
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#3B2314]">Items</h2>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, emptyItem()])}
              className="inline-flex items-center gap-1 rounded-lg bg-[#FAF7F2] border border-[#E6DDD0] px-2.5 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#F1ECE3] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((it, idx) => {
              const lineTotal = computedItems[idx]?.line_total_paise ?? 0;
              return (
                <div
                  key={it.key}
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2]/60 p-3 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-12 sm:col-span-5">
                      <input
                        list="tlt-products-list"
                        type="text"
                        value={it.name}
                        onChange={(e) => handleSelectProduct(it.key, e.target.value)}
                        placeholder="Item name (type or pick from menu)"
                        className="w-full rounded-lg border border-[#E6DDD0] bg-white px-3 py-2 text-sm font-medium"
                        required
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={it.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.key === it.key ? { ...row, quantity: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Qty"
                        className="w-full rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-2 text-sm tabular-nums"
                        required
                      />
                    </div>
                    <div className="col-span-5 sm:col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.unitPriceRupees}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.key === it.key
                                ? { ...row, unitPriceRupees: e.target.value }
                                : row
                            )
                          )
                        }
                        placeholder="Rate ₹"
                        className="w-full rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-2 text-sm tabular-nums"
                        required
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-2 flex items-center justify-end text-sm font-bold text-[#3B2314] tabular-nums">
                      {formatINR(lineTotal)}
                    </div>
                    <div className="col-span-1 flex items-center justify-end">
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((row) => row.key !== it.key))}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={it.notes}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row) =>
                            row.key === it.key ? { ...row, notes: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Flavour / notes (optional)"
                      className="sm:col-span-2 rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={it.tag}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row) =>
                            row.key === it.key ? { ...row, tag: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Tag (e.g. non-veg)"
                      className="rounded-lg border border-[#E6DDD0] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Discount, Deposit & Totals */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4 sm:p-5 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Public Notes (shown on PDF)
              </label>
              <textarea
                rows={2}
                value={publicNotes}
                onChange={(e) => setPublicNotes(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Terms (shown on PDF)
              </label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                Private Notes (internal only)
              </label>
              <input
                type="text"
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E6DDD0] p-4 sm:p-5 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-[#7C6A5C]">Subtotal</span>
              <span className="font-semibold tabular-nums">{formatINR(subtotalPaise)}</span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-[#7C6A5C]">Discount</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-24 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1.5 text-sm text-right tabular-nums"
                />
                <div className="flex rounded-lg border border-[#E6DDD0] overflow-hidden text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setIsAmountDiscount(true)}
                    className={`px-2 py-1.5 cursor-pointer ${
                      isAmountDiscount ? 'bg-[#3B2314] text-white' : 'bg-white text-[#5B3A26]'
                    }`}
                  >
                    ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAmountDiscount(false)}
                    className={`px-2 py-1.5 cursor-pointer ${
                      !isAmountDiscount ? 'bg-[#3B2314] text-white' : 'bg-white text-[#5B3A26]'
                    }`}
                  >
                    %
                  </button>
                </div>
              </div>
            </div>

            {discountPaise > 0 && (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>Discount Applied</span>
                <span className="tabular-nums">- {formatINR(discountPaise)}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-[#7C6A5C]">Advance Requested (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={depositRupees}
                onChange={(e) => setDepositRupees(e.target.value)}
                placeholder="Optional"
                className="w-32 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1.5 text-sm text-right tabular-nums"
              />
            </div>

            <div className="pt-3 border-t border-[#E6DDD0] flex justify-between items-baseline">
              <span className="font-display text-lg font-semibold text-[#3B2314]">Total</span>
              <span className="font-display text-2xl font-bold text-[#C65D3B] tabular-nums">
                {formatINR(totalPaise)}
              </span>
            </div>
            <p className="text-[11px] text-[#7C6A5C] text-right">
              GST Composition · ₹0 tax collected
            </p>
          </div>
        </section>

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pb-4">
          <button
            type="button"
            disabled={savingLabel !== null}
            onClick={(e) => handleSubmit(e, true)}
            className="rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] px-5 py-3 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            Save as Draft
          </button>
          <button
            type="submit"
            disabled={savingLabel !== null}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-6 py-3 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {savingLabel && <Loader2 className="w-4 h-4 animate-spin" />}
            {savingLabel || (isEdit ? 'Save & Update PDF' : 'Save & Generate PDF')}
          </button>
        </div>
      </form>
    </div>
  );
}
