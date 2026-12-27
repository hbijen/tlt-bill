import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatDateIN } from '../../shared/format';
import {
  useCreateUserMutation,
  useManagedUsers,
  useRegenerateUserCodeMutation,
  useResetSessionPinMutation,
  useResetUserPinMutation,
  useRevokeSessionMutation,
  useSessions,
  useSettings,
  useUpdateSettingsMutation,
  useUpdateUserMutation,
  useUploadLogoMutation,
} from '../hooks/useApi';
import { PwaInstallCard } from '../components/PwaInstallCard';
import type { AuthUser, Settings } from '../lib/types';

export function SettingsPage({ user }: { user: AuthUser }) {
  const { data, isLoading } = useSettings();
  const updateSettings = useUpdateSettingsMutation();
  const uploadLogo = useUploadLogoMutation();
  const [form, setForm] = useState<Partial<Settings>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'business' | 'access'>('business');

  // Access & Users management (Owner / superadmin and Admin)
  const isSuperadmin = user.role === 'superadmin';
  const canManageAccess = isSuperadmin || user.role === 'admin';
  const { data: usersData } = useManagedUsers(canManageAccess);
  const { data: sessionsData } = useSessions(canManageAccess);
  const createUser = useCreateUserMutation();
  const regenerateCode = useRegenerateUserCodeMutation();
  const resetUserPin = useResetUserPinMutation();
  const updateUser = useUpdateUserMutation();
  const resetSessionPin = useResetSessionPinMutation();
  const revokeSession = useRevokeSessionMutation();

  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'staff'>('staff');
  const [generatedFor, setGeneratedFor] = useState<{ label: string; code: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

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

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setAccessError(null);
    if (!newUserName.trim()) return;
    try {
      const res = await createUser.mutateAsync({
        label: newUserName.trim(),
        role: isSuperadmin ? newUserRole : 'staff',
        expiresInDays: 30,
      });
      setGeneratedFor({ label: res.user.label, code: res.code });
      setCopiedCode(false);
      setNewUserName('');
    } catch (err: any) {
      setAccessError(err?.message || 'Could not create user');
    }
  }

  async function handleRegenerate(id: string, label: string) {
    setAccessError(null);
    try {
      const res = await regenerateCode.mutateAsync({ id, expiresInDays: 30 });
      setGeneratedFor({ label, code: res.code });
      setCopiedCode(false);
    } catch (err: any) {
      setAccessError(err?.message || 'Could not regenerate login code');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
            Settings
          </h1>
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
            Business &amp; GST
          </button>
          {canManageAccess && (
            <button
              onClick={() => setTab('access')}
              className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
                tab === 'access'
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Access &amp; Users
            </button>
          )}
        </div>
      </div>

      {tab === 'business' ? (
        <div className="space-y-5">
          <PwaInstallCard variant="settings" />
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
                  GST Composition Declaration (printed subtly in Bill of Supply footer)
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
        </div>
      ) : (
        <div className="space-y-5">
          {/* Add User & Generate First One-Time Code */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#3B2314] flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#C65D3B]" /> Add User
              </h2>
              <p className="text-xs text-[#7C6A5C] mt-0.5">
                Each user gets a one-time login code. If they sign out or clear their browser, tap{' '}
                <strong>New Code</strong> below to let them sign back in (keeping their 4-digit PIN).
              </p>
            </div>

            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Name (e.g. Rina, Bakery Counter)"
                required
                className="sm:col-span-2 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
              {isSuperadmin ? (
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'admin' | 'staff')}
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                >
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              ) : (
                <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm text-[#7C6A5C] flex items-center">
                  Staff
                </div>
              )}
              <button
                type="submit"
                disabled={createUser.isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" /> Create &amp; Get Code
              </button>
            </form>

            {accessError && <p className="text-xs text-rose-600">{accessError}</p>}

            {generatedFor && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
                <p className="text-xs font-semibold text-emerald-800">
                  One-time login password for <strong>{generatedFor.label}</strong> — copy &amp; send
                  now (shown only once):
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-xl bg-white border border-emerald-300 px-3 py-2 font-mono text-sm font-bold text-emerald-950">
                    {generatedFor.code}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedFor.code);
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
          </section>

          {/* Users Directory */}
          <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#3B2314] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#3B2314]" /> Users
            </h2>

            {(usersData?.users ?? []).length === 0 ? (
              <p className="text-xs text-[#7C6A5C] py-3">
                No team users added yet. Use the form above to add one.
              </p>
            ) : (
              <div className="divide-y divide-[#F1ECE3]">
                {(usersData?.users ?? []).map((u) => (
                  <div
                    key={u.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-sm font-bold text-[#2A1A10]">{u.label}</span>
                        <span className="text-[10px] uppercase font-semibold bg-[#FAF7F2] border border-[#E6DDD0] text-[#5B3A26] px-2 py-0.5 rounded-full">
                          {u.role}
                        </span>
                        {!u.is_active ? (
                          <span className="text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full">
                            Disabled
                          </span>
                        ) : u.has_pin ? (
                          <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                            PIN set
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                            PIN pending
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7C6A5C] mt-0.5">
                        {u.active_sessions} active device{u.active_sessions === 1 ? '' : 's'}
                        {u.last_active_at ? ` · Last active ${formatDateIN(u.last_active_at)}` : ''}
                        {u.pending_code_hint ? ` · Unused code: ${u.pending_code_hint}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                      {Boolean(u.is_active) && (
                        <button
                          onClick={() => handleRegenerate(u.id, u.label)}
                          disabled={regenerateCode.isPending}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] hover:bg-[#5B3A26] text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" /> New Code
                        </button>
                      )}
                      {Boolean(u.is_active) && Boolean(u.has_pin) && (
                        <button
                          onClick={() => {
                            if (confirm(`Reset the 4-digit PIN for "${u.label}"?`)) {
                              resetUserPin.mutate(u.id);
                            }
                          }}
                          className="rounded-lg border border-amber-200 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 cursor-pointer"
                        >
                          Reset PIN
                        </button>
                      )}
                      <button
                        onClick={() => {
                          const nextActive = !u.is_active;
                          if (
                            !nextActive &&
                            !confirm(`Disable "${u.label}" and sign out all their devices?`)
                          ) {
                            return;
                          }
                          updateUser.mutate({ id: u.id, is_active: nextActive });
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                          u.is_active
                            ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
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
                  <div key={s.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#2A1A10] truncate">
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        {s.user_role !== 'superadmin' && (
                          <button
                            onClick={() => {
                              if (confirm(`Reset the 4-digit PIN for "${s.label}"?`)) {
                                resetSessionPin.mutate(s.id);
                              }
                            }}
                            className="rounded-lg border border-amber-200 px-2.5 py-1 text-amber-800 font-semibold hover:bg-amber-50 cursor-pointer"
                          >
                            Reset PIN
                          </button>
                        )}
                        <button
                          onClick={() => revokeSession.mutate(s.id)}
                          className="rounded-lg border border-rose-200 px-2.5 py-1 text-rose-600 font-semibold hover:bg-rose-50 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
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
