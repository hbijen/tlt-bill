import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Save,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatDateIN } from '../../shared/format';
import {
  useCreateInviteMutation,
  useInvites,
  useRevokeInviteMutation,
  useRevokeSessionMutation,
  useSessions,
  useSettings,
  useUpdateSettingsMutation,
  useUploadLogoMutation,
} from '../hooks/useApi';
import type { AuthUser, Settings } from '../lib/types';

export function SettingsPage({ user }: { user: AuthUser }) {
  const { data, isLoading } = useSettings();
  const updateSettings = useUpdateSettingsMutation();
  const uploadLogo = useUploadLogoMutation();
  const [form, setForm] = useState<Partial<Settings>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'business' | 'access'>('business');

  // Access management (superadmin only)
  const isSuperadmin = user.role === 'superadmin';
  const { data: invitesData } = useInvites();
  const { data: sessionsData } = useSessions();
  const createInvite = useCreateInviteMutation();
  const revokeInvite = useRevokeInviteMutation();
  const revokeSession = useRevokeSessionMutation();

  const [invLabel, setInvLabel] = useState('');
  const [invRole, setInvRole] = useState<'admin' | 'staff'>('admin');
  const [invDays, setInvDays] = useState<string>('30');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (data?.settings) {
      setForm(data.settings);
    }
  }, [data]);

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading settings...
      </div>
    );
  }

  async function handleSaveBusiness(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    await updateSettings.mutateAsync({
      business_name: form.business_name,
      address1: form.address1,
      city: form.city,
      state: form.state,
      postal_code: form.postal_code,
      phone: form.phone,
      email: form.email ?? '',
      website: form.website ?? '',
      gstin: form.gstin,
      composition_declaration: form.composition_declaration,
      invoice_number_pattern: form.invoice_number_pattern,
      invoice_number_counter: Number(form.invoice_number_counter),
      quote_number_counter: Number(form.quote_number_counter),
      payment_number_counter: Number(form.payment_number_counter),
      default_invoice_terms: form.default_invoice_terms ?? '',
      default_invoice_footer: form.default_invoice_footer ?? '',
      default_receipt_footer: form.default_receipt_footer ?? '',
    });
    setSavedMsg('Settings saved');
    setTimeout(() => setSavedMsg(null), 2500);
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadLogo.mutateAsync(file);
    setSavedMsg('Logo uploaded to R2');
    setTimeout(() => setSavedMsg(null), 2500);
  }

  async function handleGenerateInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!invLabel.trim()) return;
    const res = await createInvite.mutateAsync({
      label: invLabel.trim(),
      role: invRole,
      expiresInDays: invDays ? Number(invDays) : null,
    });
    setGeneratedCode(res.code);
    setCopiedCode(false);
    setInvLabel('');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Settings
          </h1>
          <div className="flex gap-3 mt-1 text-xs md:hidden">
            <Link to="/quotes" className="underline text-[#C65D3B]">
              Quotes
            </Link>
            <Link to="/products" className="underline text-[#C65D3B]">
              Menu / Catalog
            </Link>
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            onClick={() => setTab('business')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
              tab === 'business'
                ? 'bg-[#3B2314] text-white border-[#3B2314]'
                : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
            }`}
          >
            Business & GST
          </button>
          {isSuperadmin && (
            <button
              onClick={() => setTab('access')}
              className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                tab === 'access'
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Access & Codes
            </button>
          )}
        </div>
      </div>

      {tab === 'business' ? (
        <form onSubmit={handleSaveBusiness} className="space-y-5">
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
            <div className="flex items-center gap-4">
              <img
                src="/p/logo"
                alt="TLT Logo"
                className="w-16 h-16 rounded-2xl object-cover border border-[#E6DDD0] bg-[#FAF7F2]"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/logo.png';
                }}
              />
              {isSuperadmin && (
                <label className="inline-flex items-center gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3.5 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#F1ECE3] cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uploadLogo.isPending ? 'Uploading...' : 'Upload Logo to R2'}
                  <input type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Business Name
                </label>
                <input
                  value={form.business_name ?? ''}
                  onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  GSTIN
                </label>
                <input
                  value={form.gstin ?? ''}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Phone</label>
                <input
                  value={form.phone ?? ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Email</label>
                <input
                  value={form.email ?? ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">Address</label>
                <input
                  value={form.address1 ?? ''}
                  onChange={(e) => setForm({ ...form, address1: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">City</label>
                <input
                  value={form.city ?? ''}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  State / PIN
                </label>
                <div className="flex gap-2">
                  <input
                    value={form.state ?? ''}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="flex-1 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                  />
                  <input
                    value={form.postal_code ?? ''}
                    onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
                    className="w-24 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                GST Composition Declaration (printed on Bill of Supply)
              </label>
              <input
                value={form.composition_declaration ?? ''}
                onChange={(e) => setForm({ ...form, composition_declaration: e.target.value })}
                className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#3B2314]">Numbering</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Invoice Pattern
                </label>
                <input
                  value={form.invoice_number_pattern ?? ''}
                  onChange={(e) => setForm({ ...form, invoice_number_pattern: e.target.value })}
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Next Invoice #
                </label>
                <input
                  type="number"
                  value={form.invoice_number_counter ?? 1}
                  onChange={(e) =>
                    setForm({ ...form, invoice_number_counter: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                  Next Receipt #
                </label>
                <input
                  type="number"
                  value={form.payment_number_counter ?? 1}
                  onChange={(e) =>
                    setForm({ ...form, payment_number_counter: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            {savedMsg && <span className="text-xs font-semibold text-emerald-700">{savedMsg}</span>}
            <button
              type="submit"
              disabled={updateSettings.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-5 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <Save className="w-4 h-4" /> Save Settings
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          {/* Generate One-Time Invite Code */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#3B2314] flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#C65D3B]" /> Generate One-Time Login Code
            </h2>
            <form
              onSubmit={handleGenerateInvite}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                value={invLabel}
                onChange={(e) => setInvLabel(e.target.value)}
                placeholder="Label (e.g. Bakery Phone)"
                required
                className="sm:col-span-2 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as 'admin' | 'staff')}
                className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              >
                <option value="admin">Admin</option>
                <option value="staff">Staff</option>
              </select>
              <button
                type="submit"
                disabled={createInvite.isPending}
                className="rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                Generate Code
              </button>
            </form>

            {generatedCode && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
                <p className="text-xs font-semibold text-emerald-800">
                  Copy this one-time code now — it will not be shown again:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-xl bg-white border border-emerald-300 px-3 py-2 font-mono text-sm font-bold text-emerald-950">
                    {generatedCode}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedCode);
                      setCopiedCode(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 text-white px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-[#F1ECE3] border-t border-[#E6DDD0]">
              {(invitesData?.invites ?? []).map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#2A1A10]">
                      {inv.label}{' '}
                      <span className="uppercase text-[10px] text-[#7C6A5C]">({inv.role})</span>
                    </p>
                    <p className="text-[#7C6A5C] font-mono">
                      {inv.code_hint} · {inv.used_at ? `Used ${formatDateIN(inv.used_at)}` : 'Unused'}
                    </p>
                  </div>
                  {!inv.used_at && (
                    <button
                      onClick={() => revokeInvite.mutate(inv.id)}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Active Sessions */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#3B2314]">Active Sessions</h2>
            <p className="text-xs text-[#7C6A5C]">
              Sessions stay signed in until logout, revocation, or 180 days of inactivity.
            </p>
            <div className="divide-y divide-[#F1ECE3]">
              {(sessionsData?.sessions ?? [])
                .filter((s) => !s.revoked_at)
                .map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[#2A1A10]">
                        {s.label}{' '}
                        {s.id === sessionsData?.currentSessionId && (
                          <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full ml-1">
                            This device
                          </span>
                        )}
                      </p>
                      <p className="text-[#7C6A5C]">
                        {s.user_label} ({s.user_role}) · Last active {formatDateIN(s.last_used_at)}
                      </p>
                    </div>
                    {s.id !== sessionsData?.currentSessionId && (
                      <button
                        onClick={() => revokeSession.mutate(s.id)}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 text-rose-600 font-semibold hover:bg-rose-50 cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
