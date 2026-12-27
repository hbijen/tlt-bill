import React, { useMemo, useState } from 'react';
import { Edit3, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../../shared/format';
import {
  useCreateProductMutation,
  useDeleteProductMutation,
  useProducts,
  useUpdateProductMutation,
} from '../hooks/useApi';
import type { AuthUser, Product } from '../lib/types';

export function ProductsPage({ user }: { user: AuthUser }) {
  const canDelete = user.role === 'superadmin' || user.role === 'admin';
  const [q, setQ] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [name, setName] = useState('');
  const [priceRupees, setPriceRupees] = useState('');
  const [notes, setNotes] = useState('');
  const [tag, setTag] = useState('');

  const { data, isLoading } = useProducts('', '');
  const createProduct = useCreateProductMutation();
  const updateProduct = useUpdateProductMutation();
  const deleteProduct = useDeleteProductMutation();

  const filteredProducts = useMemo(() => {
    const list = data?.products ?? [];
    const term = q.trim().toLowerCase();
    const tagLow = tagFilter.trim().toLowerCase();
    return list.filter((p) => {
      if (tagLow && (p.tag ?? '').toLowerCase() !== tagLow) return false;
      if (!term) return true;
      return (
        p.name.toLowerCase().includes(term) ||
        (p.notes ?? '').toLowerCase().includes(term) ||
        (p.tag ?? '').toLowerCase().includes(term)
      );
    });
  }, [data?.products, q, tagFilter]);

  function openNew() {
    setName('');
    setPriceRupees('');
    setNotes('');
    setTag('');
    setEditing('new');
  }

  function openEdit(p: Product) {
    setName(p.name);
    setPriceRupees(paiseToRupeesInput(p.price_paise));
    setNotes(p.notes ?? '');
    setTag(p.tag ?? '');
    setEditing(p);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      price_paise: rupeesToPaise(priceRupees),
      notes: notes.trim() || null,
      tag: tag.trim() || null,
    };
    if (editing === 'new') {
      await createProduct.mutateAsync(payload);
    } else if (editing) {
      await updateProduct.mutateAsync({ id: editing.id, ...payload });
    }
    setEditing(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Menu / Catalog
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            {filteredProducts.length} bakery items
          </p>
        </div>
        <button
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Item
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7C6A5C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search cakes, tarts, quiches..."
            className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
          />
        </div>
        {(data?.tags.length ?? 0) > 0 && (
          <div className="flex gap-1.5 overflow-x-auto">
            <button
              onClick={() => setTagFilter('')}
              className={`rounded-xl px-3 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                !tagFilter ? 'bg-[#3B2314] text-white border-[#3B2314]' : 'bg-white border-[#E6DDD0]'
              }`}
            >
              All
            </button>
            {data!.tags.map((t) => (
              <button
                key={t}
                onClick={() => setTagFilter(t)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                  tagFilter === t
                    ? 'bg-[#3B2314] text-white border-[#3B2314]'
                    : 'bg-white border-[#E6DDD0]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading menu...
          </div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {filteredProducts.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 hover:bg-[#FAF7F2]/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[#2A1A10]">{p.name}</span>
                    {p.tag && (
                      <span className="text-[10px] font-medium bg-[#FAF7F2] border border-[#E6DDD0] text-[#C65D3B] px-1.5 py-0.5 rounded-full">
                        {p.tag}
                      </span>
                    )}
                  </div>
                  {p.notes && <p className="text-xs text-[#7C6A5C] truncate">{p.notes}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-bold text-[#3B2314] tabular-nums">
                    {formatINR(p.price_paise)}
                  </span>
                  <button
                    onClick={() => openEdit(p)}
                    className="p-1.5 rounded-lg hover:bg-[#F1ECE3] text-[#5B3A26] cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {canDelete && (
                    <button
                      onClick={() => {
                        if (confirm(`Delete "${p.name}"?`)) deleteProduct.mutate(p.id);
                      }}
                      className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-white border border-[#E6DDD0] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E6DDD0] flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-[#3B2314]">
                {editing === 'new' ? 'Add Menu Item' : 'Edit Menu Item'}
              </h3>
              <button type="button" onClick={() => setEditing(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#7C6A5C]" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Item Name *"
                required
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <input
                type="number"
                step="0.01"
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                placeholder="Price (₹) *"
                required
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm tabular-nums"
              />
              <input
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Tag (e.g. non-veg, seasonal fruit)"
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Description / notes (optional)"
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-[#C65D3B] text-white py-2.5 text-sm font-semibold hover:bg-[#A94B2D] cursor-pointer"
              >
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
