import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Phone, Plus, Search, X } from 'lucide-react';
import { formatINR } from '../../shared/format';
import { useClients, useCreateClientMutation } from '../hooks/useApi';
import { useDebouncedValue } from '../hooks/useDebounce';

export function ClientsPage() {
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 350);
  const [visibleCount, setVisibleCount] = useState(50);
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address1, setAddress1] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: allData, isLoading: loadingAll } = useClients('', 500);
  const allLoaded = Boolean(allData && allData.clients.length >= allData.total);
  const shouldServerSearch = Boolean(allData && !allLoaded && debouncedQ.trim());
  const { data: searchData, isLoading: loadingSearch } = useClients(
    shouldServerSearch ? debouncedQ : '',
    150,
    shouldServerSearch
  );
  const createClient = useCreateClientMutation();

  const filteredClients = useMemo(() => {
    if (shouldServerSearch) return searchData?.clients ?? [];
    const list = allData?.clients ?? [];
    const term = q.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        (c.phone ?? '').toLowerCase().includes(term) ||
        (c.number ?? '').toLowerCase().includes(term) ||
        (c.email ?? '').toLowerCase().includes(term)
    );
  }, [shouldServerSearch, searchData?.clients, allData?.clients, q]);

  const isLoading = loadingAll || (shouldServerSearch && loadingSearch);
  const visibleClients = filteredClients.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredClients.length - visibleClients.length);
  const displayTotal = allLoaded ? filteredClients.length : (searchData?.total ?? allData?.total ?? 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await createClient.mutateAsync({
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        address1: address1.trim() || null,
      });
      setShowNew(false);
      setName('');
      setPhone('');
      setEmail('');
      setAddress1('');
    } catch (err: any) {
      setError(err?.message || 'Failed to add client');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Clients
          </h1>
          <p className="text-xs text-[#7C6A5C] mt-0.5">
            {displayTotal.toLocaleString('en-IN')} customers
          </p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add Client
        </button>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#7C6A5C] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setVisibleCount(50);
          }}
          placeholder="Search by name, phone, or client #..."
          className="w-full rounded-xl border border-[#E6DDD0] bg-white pl-9 pr-3 py-2.5 text-sm"
        />
      </div>

      <div className="rounded-2xl bg-white border border-[#E6DDD0] overflow-hidden">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7C6A5C]">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading clients...
          </div>
        ) : !filteredClients.length ? (
          <div className="py-12 text-center text-sm text-[#7C6A5C]">No clients found.</div>
        ) : (
          <div className="divide-y divide-[#F1ECE3]">
            {visibleClients.map((c) => (
              <Link
                key={c.id}
                to={`/clients/${c.id}`}
                className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAF7F2]/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#3B2314] truncate">{c.name}</p>
                  <p className="text-xs text-[#7C6A5C] flex items-center gap-2 mt-0.5">
                    {c.phone ? (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {c.phone}
                      </span>
                    ) : (
                      <span>No phone</span>
                    )}
                    <span>· {c.invoice_count ?? 0} bills</span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-semibold text-emerald-700 tabular-nums">
                    {formatINR(c.paid_to_date_paise)}
                  </p>
                  {c.balance_paise > 0 && (
                    <p className="text-[11px] font-bold text-[#C65D3B] tabular-nums">
                      Due {formatINR(c.balance_paise)}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {remainingCount > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((n) => n + 50)}
            className="rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] px-4 py-2 text-xs font-semibold text-[#3B2314] cursor-pointer"
          >
            Show more ({remainingCount} remaining)
          </button>
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-white border border-[#E6DDD0] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#E6DDD0] flex justify-between items-center">
              <h3 className="font-display text-lg font-semibold text-[#3B2314]">New Client</h3>
              <button type="button" onClick={() => setShowNew(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-[#7C6A5C]" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <input
                type="text"
                placeholder="Client Name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <input
                type="tel"
                placeholder="WhatsApp Phone (e.g. 9876543210)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              <input
                type="text"
                placeholder="Address (optional)"
                value={address1}
                onChange={(e) => setAddress1(e.target.value)}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
              {error && <p className="text-xs text-rose-600">{error}</p>}
              <button
                type="submit"
                disabled={createClient.isPending}
                className="w-full rounded-xl bg-[#C65D3B] text-white py-2.5 text-sm font-semibold hover:bg-[#A94B2D] cursor-pointer"
              >
                Save Client
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
