import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  DatabaseBackup,
  Download,
  Edit3,
  History,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatDateIN } from '../../shared/format';
import {
  useAuditLogs,
  useBackups,
  useCreateUserMutation,
  useManagedUsers,
  useRegenerateUserCodeMutation,
  useResetSessionPinMutation,
  useResetUserPinMutation,
  useRestoreBackupMutation,
  useRevokeSessionMutation,
  useRunBackupMutation,
  useSessions,
  useSettings,
  useDeleteLogoMutation,
  useUpdateSettingsMutation,
  useUpdateUserMutation,
  useUploadLogoMutation,
  useUploadQrLogoMutation,
} from '../hooks/useApi';
import { PwaInstallCard } from '../components/PwaInstallCard';
import type { AuthUser, BackupEntry, Settings } from '../lib/types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeIN(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function SettingsPage({ user }: { user: AuthUser }) {
  const { data, isLoading } = useSettings();
  const updateSettings = useUpdateSettingsMutation();
  const uploadLogo = useUploadLogoMutation();
  const uploadQrLogo = useUploadQrLogoMutation();
  const deleteLogo = useDeleteLogoMutation();
  const [logoError, setLogoError] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<Settings>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'business' | 'access' | 'activity' | 'backups'>('business');

  const isSuperadmin = user.role === 'superadmin';
  const canManageAccess = isSuperadmin || user.role === 'admin';
  const canEditBusiness = canManageAccess;

  const { data: usersData } = useManagedUsers(canManageAccess && tab === 'access');
  const { data: sessionsData } = useSessions(canManageAccess && tab === 'access');
  const createUser = useCreateUserMutation();
  const regenerateCode = useRegenerateUserCodeMutation();
  const resetUserPin = useResetUserPinMutation();
  const updateUser = useUpdateUserMutation();
  const resetSessionPin = useResetSessionPinMutation();
  const revokeSession = useRevokeSessionMutation();

  const [auditEntity, setAuditEntity] = useState('all');
  const { data: auditData, isLoading: loadingAudit } = useAuditLogs(
    { entityType: auditEntity },
    canManageAccess && tab === 'activity'
  );

  const { data: backupsData, isLoading: loadingBackups } = useBackups(
    isSuperadmin && tab === 'backups'
  );
  const runBackup = useRunBackupMutation();
  const restoreBackup = useRestoreBackupMutation();

  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'staff'>('staff');
  const [generatedFor, setGeneratedFor] = useState<{ label: string; code: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [keepOwnerPassword, setKeepOwnerPassword] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [retentionInput, setRetentionInput] = useState<string>('5');
  const [auditRetentionInput, setAuditRetentionInput] = useState<string>('6');
  const [auditMsg, setAuditMsg] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserLabel, setEditingUserLabel] = useState('');

  useEffect(() => {
    if (data?.settings) {
      setForm(data.settings);
      setRetentionInput(String(data.settings.backup_retention_count ?? 5));
      setAuditRetentionInput(String(data.settings.audit_retention_months ?? 6));
    }
  }, [data]);

  useEffect(() => {
    if (backupsData?.meta?.backup_retention_count != null) {
      setRetentionInput(String(backupsData.meta.backup_retention_count));
    }
  }, [backupsData?.meta?.backup_retention_count]);

  if (isLoading || !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#7C6A5C]">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading settings...
      </div>
    );
  }

  async function handleSaveBusiness(e: React.FormEvent) {
    e.preventDefault();
    if (!canEditBusiness) return;
    setSavedMsg(null);
    await updateSettings.mutateAsync({
      business_name: form.business_name,
      app_name: form.app_name,
      tagline: form.tagline ?? '',
      address1: form.address1,
      city: form.city,
      state: form.state,
      postal_code: form.postal_code,
      phone: form.phone,
      email: form.email ?? '',
      website: form.website ?? '',
      gstin: form.gstin,
      composition_declaration: form.composition_declaration,
      upi_id: form.upi_id ?? '',
      upi_include_amount: form.upi_include_amount ? 1 : 0,
      invoice_number_pattern: form.invoice_number_pattern,
      invoice_number_counter: Number(form.invoice_number_counter),
      quote_number_counter: Number(form.quote_number_counter),
      payment_number_counter: Number(form.payment_number_counter),
      default_invoice_terms: form.default_invoice_terms ?? '',
      default_invoice_footer: form.default_invoice_footer ?? '',
      default_quote_footer: form.default_quote_footer ?? '',
      default_receipt_footer: form.default_receipt_footer ?? '',
    });
    setSavedMsg('Settings saved');
    setTimeout(() => setSavedMsg(null), 2500);
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      await uploadLogo.mutateAsync(file);
      setSavedMsg('Business logo updated');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err: any) {
      setLogoError(err?.message || 'Could not upload business logo');
    }
  }

  async function handleQrLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      await uploadQrLogo.mutateAsync(file);
      setSavedMsg('QR logo updated');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err: any) {
      setLogoError(err?.message || 'Could not upload QR logo');
    }
  }

  async function handleRemoveLogo(target: 'logo' | 'qr') {
    const promptText = target === 'qr' ? 'Remove QR logo?' : 'Remove business logo?';
    if (!confirm(promptText)) return;
    setLogoError(null);
    try {
      await deleteLogo.mutateAsync(target);
      setSavedMsg(target === 'qr' ? 'QR logo removed' : 'Logo removed');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err: any) {
      setLogoError(err?.message || 'Could not remove logo');
    }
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

  async function handleRenameUser(e: React.FormEvent, id: string) {
    e.preventDefault();
    setAccessError(null);
    const trimmed = editingUserLabel.trim();
    if (!trimmed) {
      setAccessError('User name cannot be empty');
      return;
    }
    try {
      await updateUser.mutateAsync({ id, label: trimmed });
      setEditingUserId(null);
      setEditingUserLabel('');
    } catch (err: any) {
      setAccessError(err?.message || 'Could not rename user');
    }
  }

  async function handleRunBackup() {
    setBackupMsg(null);
    try {
      const res = await runBackup.mutateAsync({ trigger: 'manual', force: true });
      if (res.backup.skipped) {
        setBackupMsg(res.backup.reason || 'No changes since last backup');
      } else {
        const prunedNote = res.backup.prunedCount
          ? `, pruned ${res.backup.prunedCount} old`
          : '';
        setBackupMsg(`Backup saved (${res.backup.totalRows} rows${prunedNote})`);
      }
      setTimeout(() => setBackupMsg(null), 3500);
    } catch (err: any) {
      setBackupMsg(err?.message || 'Backup failed');
    }
  }

  async function handleConfirmRestore(e: React.FormEvent) {
    e.preventDefault();
    if (!restoreTarget || restoreConfirmText.trim() !== 'RESTORE') return;
    setRestoreError(null);
    setBackupMsg(null);
    try {
      const res = await restoreBackup.mutateAsync({
        key: restoreTarget.key,
        confirm: 'RESTORE',
        keepCurrentOwnerPassword: keepOwnerPassword,
      });
      setRestoreTarget(null);
      setRestoreConfirmText('');
      setKeepOwnerPassword(false);
      setBackupMsg(
        `Restored ${res.restore.totalRows.toLocaleString('en-IN')} rows` +
          (res.restore.keptCurrentOwnerPassword
            ? ' (kept your current Owner password).'
            : ' (original Owner password from backup is now active).')
      );
      setTimeout(() => setBackupMsg(null), 6000);
    } catch (err: any) {
      setRestoreError(err?.message || 'Restore failed');
    }
  }

  async function handleSaveRetention(e: React.FormEvent) {
    e.preventDefault();
    setBackupMsg(null);
    const parsed = Math.max(1, Math.min(100, Math.floor(Number(retentionInput) || 5)));
    setRetentionInput(String(parsed));
    try {
      await updateSettings.mutateAsync({ backup_retention_count: parsed });
      setBackupMsg(`Retention updated to keep last ${parsed} backup${parsed === 1 ? '' : 's'}`);
      setTimeout(() => setBackupMsg(null), 3500);
    } catch (err: any) {
      setBackupMsg(err?.message || 'Could not update retention count');
    }
  }

  async function handleSaveAuditRetention(e: React.FormEvent) {
    e.preventDefault();
    setAuditMsg(null);
    const raw = Number(auditRetentionInput);
    const parsed = Number.isFinite(raw) ? Math.max(-1, Math.min(120, Math.trunc(raw))) : 6;
    setAuditRetentionInput(String(parsed));
    try {
      await updateSettings.mutateAsync({ audit_retention_months: parsed });
      const label =
        parsed === -1
          ? 'Audit logs kept forever'
          : parsed === 0
            ? 'Audit logging disabled'
            : `Audit logs auto-cleaned after ${parsed} month${parsed === 1 ? '' : 's'}`;
      setAuditMsg(label);
      setTimeout(() => setAuditMsg(null), 3500);
    } catch (err: any) {
      setAuditMsg(err?.message || 'Could not update audit retention');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#3B2314]">
          Settings
        </h1>

        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setTab('business')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${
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
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${
                tab === 'access'
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Access &amp; Users
            </button>
          )}
          {canManageAccess && (
            <button
              onClick={() => setTab('activity')}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${
                tab === 'activity'
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Activity
            </button>
          )}
          {isSuperadmin && (
            <button
              onClick={() => setTab('backups')}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer ${
                tab === 'backups'
                  ? 'bg-[#3B2314] text-white border-[#3B2314]'
                  : 'bg-white text-[#5B3A26] border-[#E6DDD0]'
              }`}
            >
              <DatabaseBackup className="w-3.5 h-3.5" /> Backups
            </button>
          )}
        </div>
      </div>

      {tab === 'business' && (
        <div className="space-y-5">
          <PwaInstallCard variant="settings" />
          <form onSubmit={handleSaveBusiness} className="space-y-5">
            <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-start gap-5">
                  {/* Business Logo Tile */}
                  <div className="flex flex-col items-center gap-1">
                    {form.logo_r2_key ? (
                      <div className="relative">
                        <label
                          className={`relative block w-16 h-16 rounded-2xl overflow-hidden border border-[#E6DDD0] bg-[#FAF7F2] ${
                            canEditBusiness && !uploadLogo.isPending
                              ? 'cursor-pointer hover:ring-2 hover:ring-[#C65D3B]/40 active:ring-2 active:ring-[#C65D3B]/50'
                              : ''
                          }`}
                          title={canEditBusiness ? 'Tap to change business logo' : 'Business logo'}
                        >
                          <img
                            src={`/p/logo?v=${encodeURIComponent(form.logo_r2_key)}`}
                            alt="Business Logo"
                            className="w-full h-full object-cover"
                          />
                          {uploadLogo.isPending && (
                            <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                              <Loader2 className="w-4 h-4 animate-spin" />
                            </span>
                          )}
                          {canEditBusiness && (
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleLogoChange}
                              disabled={uploadLogo.isPending || deleteLogo.isPending}
                              className="hidden"
                            />
                          )}
                        </label>
                        {canEditBusiness && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLogo('logo')}
                            disabled={uploadLogo.isPending || deleteLogo.isPending}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#3B2314] hover:bg-rose-600 text-white shadow flex items-center justify-center cursor-pointer disabled:opacity-50"
                            title="Remove business logo"
                            aria-label="Remove business logo"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : canEditBusiness ? (
                      <label className="w-16 h-16 rounded-2xl border-2 border-dashed border-[#D6CBB9] bg-[#FAF7F2] hover:bg-[#F1ECE3] flex flex-col items-center justify-center gap-0.5 text-[#5B3A26] cursor-pointer">
                        {uploadLogo.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span className="text-[11px] font-semibold leading-none">Add</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoChange}
                          disabled={uploadLogo.isPending}
                          className="hidden"
                        />
                      </label>
                    ) : (
                      <div className="w-16 h-16 rounded-2xl border-2 border-dashed border-[#E6DDD0] bg-[#FAF7F2] flex items-center justify-center text-[10px] text-[#7C6A5C]">
                        None
                      </div>
                    )}
                    <span className="text-[10px] text-[#7C6A5C]">Business logo</span>
                  </div>

                  {/* QR Logo Tile */}
                  <div className="flex flex-col items-center gap-1">
                    {form.qr_logo_r2_key ? (
                      <div className="relative">
                        <label
                          className={`relative block w-16 h-16 rounded-2xl overflow-hidden border border-[#E6DDD0] bg-[#FAF7F2] p-1.5 ${
                            canEditBusiness && !uploadQrLogo.isPending
                              ? 'cursor-pointer hover:ring-2 hover:ring-[#C65D3B]/40 active:ring-2 active:ring-[#C65D3B]/50'
                              : ''
                          }`}
                          title={canEditBusiness ? 'Tap to change QR logo' : 'QR center logo'}
                        >
                          <img
                            src={`/p/logo?variant=qr&v=${encodeURIComponent(form.qr_logo_r2_key)}`}
                            alt="QR Center Logo"
                            className="w-full h-full object-contain"
                          />
                          {uploadQrLogo.isPending && (
                            <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                              <Loader2 className="w-4 h-4 animate-spin" />
                            </span>
                          )}
                          {canEditBusiness && (
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleQrLogoChange}
                              disabled={uploadQrLogo.isPending || deleteLogo.isPending}
                              className="hidden"
                            />
                          )}
                        </label>
                        {canEditBusiness && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLogo('qr')}
                            disabled={uploadQrLogo.isPending || deleteLogo.isPending}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#3B2314] hover:bg-rose-600 text-white shadow flex items-center justify-center cursor-pointer disabled:opacity-50"
                            title="Remove QR logo"
                            aria-label="Remove QR logo"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ) : canEditBusiness ? (
                      <label className="w-16 h-16 rounded-2xl border-2 border-dashed border-[#D6CBB9] bg-[#FAF7F2] hover:bg-[#F1ECE3] flex flex-col items-center justify-center gap-0.5 text-[#5B3A26] cursor-pointer">
                        {uploadQrLogo.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span className="text-[11px] font-semibold leading-none">Add</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleQrLogoChange}
                          disabled={uploadQrLogo.isPending}
                          className="hidden"
                        />
                      </label>
                    ) : (
                      <div className="w-16 h-16 rounded-2xl border-2 border-dashed border-[#E6DDD0] bg-[#FAF7F2] flex items-center justify-center text-[10px] text-[#7C6A5C]">
                        None
                      </div>
                    )}
                    <span className="text-[10px] text-[#7C6A5C]">QR logo</span>
                  </div>
                </div>
                {canEditBusiness && (
                  <p className="text-[10px] text-[#7C6A5C]">
                    Tap a logo to change it, or × to remove. Uploading a business logo also creates
                    app icons and a 64×64 QR logo (you can override or remove the QR logo anytime).
                  </p>
                )}
                {logoError && <p className="text-xs text-rose-600">{logoError}</p>}
              </div>

              <fieldset disabled={!canEditBusiness} className="grid grid-cols-1 sm:grid-cols-2 gap-3 disabled:opacity-75">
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
                    App Name (PWA &amp; browser title)
                  </label>
                  <input
                    value={form.app_name ?? ''}
                    onChange={(e) => setForm({ ...form, app_name: e.target.value })}
                    placeholder="e.g. My Bill App"
                    className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                    Tagline (shown in sidebar header)
                  </label>
                  <input
                    value={form.tagline ?? ''}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    placeholder="e.g. GST Billing & Expenses"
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
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                    GST Composition Declaration (printed subtly in Bill of Supply footer)
                  </label>
                  <input
                    value={form.composition_declaration ?? ''}
                    onChange={(e) => setForm({ ...form, composition_declaration: e.target.value })}
                    className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                    UPI ID (for payment QR on unpaid bills)
                  </label>
                  <input
                    value={form.upi_id ?? ''}
                    onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                    placeholder="e.g. yourbusiness@bank"
                    className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[10px] text-[#7C6A5C] mt-0.5">
                    Leave blank to hide payment QR. Customers enter their own payment note.
                  </p>
                </div>
                <div className="flex items-center pt-4">
                  <label className="inline-flex items-start gap-2 text-xs text-[#5B3A26] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.upi_include_amount ?? 1)}
                      onChange={(e) =>
                        setForm({ ...form, upi_include_amount: e.target.checked ? 1 : 0 })
                      }
                      className="mt-0.5 rounded accent-[#C65D3B]"
                    />
                    <span>
                      <strong className="block">Pre-fill Balance Due in QR</strong>
                      <span className="text-[11px] text-[#7C6A5C]">
                        Turn off if gallery scans fail on non-merchant VPAs.
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>
            </section>

            {canEditBusiness && (
              <>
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

                <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
                  <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                    Default Footers
                  </h2>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                        Invoice Footer
                      </label>
                      <input
                        value={form.default_invoice_footer ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, default_invoice_footer: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                        Quote Footer
                      </label>
                      <input
                        value={form.default_quote_footer ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, default_quote_footer: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
                        Receipt Footer
                      </label>
                      <input
                        value={form.default_receipt_footer ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, default_receipt_footer: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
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
              </>
            )}
          </form>
        </div>
      )}

      {tab === 'access' && canManageAccess && (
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
                {(usersData?.users ?? []).map((u) => {
                  const canManage = isSuperadmin || u.role === 'staff';
                  const canRename = canManage || u.id === user.id;
                  const isEditing = editingUserId === u.id;
                  return (
                    <div
                      key={u.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => handleRenameUser(e, u.id)}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={editingUserLabel}
                              onChange={(e) => setEditingUserLabel(e.target.value)}
                              maxLength={80}
                              autoFocus
                              className="flex-1 min-w-0 max-w-xs rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1 text-sm"
                              required
                            />
                            <button
                              type="submit"
                              disabled={updateUser.isPending}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] text-white px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUserId(null);
                                setEditingUserLabel('');
                              }}
                              className="rounded-lg border border-[#E6DDD0] p-1 text-[#7C6A5C] hover:bg-[#F1ECE3] cursor-pointer"
                              aria-label="Cancel rename"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="text-sm font-bold text-[#2A1A10]">{u.label}</span>
                            {u.id === user.id && (
                              <span className="text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full">
                                You
                              </span>
                            )}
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
                        )}
                        <p className="text-xs text-[#7C6A5C] mt-0.5">
                          {u.active_sessions} active device{u.active_sessions === 1 ? '' : 's'}
                          {u.last_active_at ? ` · Last active ${formatDateIN(u.last_active_at)}` : ''}
                          {u.pending_code_hint ? ` · Unused code: ${u.pending_code_hint}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                        {canRename && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setAccessError(null);
                              setEditingUserId(u.id);
                              setEditingUserLabel(u.label);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] hover:bg-[#F1ECE3] text-[#3B2314] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" /> Rename
                          </button>
                        )}
                        {canManage && Boolean(u.is_active) && (
                          <button
                            onClick={() => handleRegenerate(u.id, u.label)}
                            disabled={regenerateCode.isPending}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] hover:bg-[#5B3A26] text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3 h-3" /> New Code
                          </button>
                        )}
                        {canManage && Boolean(u.is_active) && Boolean(u.has_pin) && (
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
                        {canManage && (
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
                        )}
                      </div>
                    </div>
                  );
                })}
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
                    {s.id !== sessionsData?.currentSessionId &&
                      (isSuperadmin || s.user_role === 'staff') && (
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

      {tab === 'activity' && canManageAccess && (
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#3B2314]">Activity Log</h2>
              <p className="text-xs text-[#7C6A5C]">Recent changes by Owner, Admins, and Staff</p>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {['all', 'invoice', 'payment', 'expense', 'user', 'settings', 'backup'].map((t) => (
                <button
                  key={t}
                  onClick={() => setAuditEntity(t)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize border cursor-pointer whitespace-nowrap ${
                    auditEntity === t
                      ? 'bg-[#3B2314] text-white border-[#3B2314]'
                      : 'bg-[#FAF7F2] text-[#5B3A26] border-[#E6DDD0]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-[#5B3A26]">
              <strong>-1</strong> = keep forever · <strong>0</strong> = disabled (no writes) ·{' '}
              <strong>1+</strong> = bulk-delete older than N months on daily cron
            </p>
            <form onSubmit={handleSaveAuditRetention} className="flex items-center gap-2 shrink-0">
              <label htmlFor="audit-retention-months" className="text-[#5B3A26] font-semibold">
                Max months
              </label>
              <input
                id="audit-retention-months"
                type="number"
                min={-1}
                max={120}
                value={auditRetentionInput}
                onChange={(e) => setAuditRetentionInput(e.target.value)}
                className="w-16 rounded-lg border border-[#E6DDD0] bg-white px-2 py-1 text-center text-xs tabular-nums"
              />
              <button
                type="submit"
                disabled={updateSettings.isPending}
                className="inline-flex items-center gap-1 rounded-lg bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-3 py-1 font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3 h-3" /> Save
              </button>
            </form>
          </div>

          {auditMsg && (
            <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {auditMsg}
            </p>
          )}

          {loadingAudit ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#7C6A5C]">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading activity...
            </div>
          ) : !(auditData?.logs ?? []).length ? (
            <p className="text-xs text-[#7C6A5C] py-6 text-center">No activity logged yet.</p>
          ) : (
            <div className="divide-y divide-[#F1ECE3]">
              {auditData!.logs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#2A1A10]">{log.summary}</p>
                    <p className="text-[#7C6A5C] mt-0.5">
                      {log.actor_label} ({log.actor_role}) · {log.action}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#7C6A5C] shrink-0 whitespace-nowrap">
                    {formatDateTimeIN(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'backups' && isSuperadmin && (
        <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#3B2314]">
                D1 Backups to R2
              </h2>
              <p className="text-xs text-[#7C6A5C]">
                Daily at <strong>10:00 PM IST</strong> · Only backs up when data changed since last
                snapshot.
              </p>
            </div>
            <button
              onClick={handleRunBackup}
              disabled={runBackup.isPending}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {runBackup.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DatabaseBackup className="w-3.5 h-3.5" />
              )}
              Backup Now
            </button>
          </div>

          <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 text-[#5B3A26]">
              {backupsData?.meta?.last_backup_at ? (
                <p>
                  <span className="font-semibold">Last backup:</span>{' '}
                  {formatDateTimeIN(backupsData.meta.last_backup_at)}
                </p>
              ) : (
                <p>
                  <span className="font-semibold">Last backup:</span> None yet
                </p>
              )}
              {backupsData?.meta?.last_backup_checked_at && (
                <p className="text-[#7C6A5C]">
                  <span className="font-semibold">Last cron check:</span>{' '}
                  {formatDateTimeIN(backupsData.meta.last_backup_checked_at)}
                </p>
              )}
            </div>

            <form onSubmit={handleSaveRetention} className="flex items-center gap-2 shrink-0">
              <label htmlFor="retention-count" className="text-[#5B3A26] font-semibold">
                Keep last
              </label>
              <input
                id="retention-count"
                type="number"
                min={1}
                max={100}
                value={retentionInput}
                onChange={(e) => setRetentionInput(e.target.value)}
                className="w-16 rounded-lg border border-[#E6DDD0] bg-white px-2 py-1 text-center text-xs tabular-nums"
              />
              <span className="text-[#5B3A26]">backups</span>
              <button
                type="submit"
                disabled={updateSettings.isPending}
                className="inline-flex items-center gap-1 rounded-lg bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-3 py-1 font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3 h-3" /> Save
              </button>
            </form>
          </div>

          {backupMsg && (
            <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              {backupMsg}
            </p>
          )}

          {loadingBackups ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#7C6A5C]">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading backups...
            </div>
          ) : !(backupsData?.backups ?? []).length ? (
            <p className="text-xs text-[#7C6A5C] py-6 text-center">
              No backups in R2 yet. Click <strong>Backup Now</strong> to create your first snapshot.
            </p>
          ) : (
            <div className="divide-y divide-[#F1ECE3]">
              {backupsData!.backups.map((b) => (
                <div key={b.key} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#2A1A10] truncate font-mono">
                      {b.key.split('/').pop()}
                    </p>
                    <p className="text-[#7C6A5C] mt-0.5">
                      {formatDateTimeIN(b.uploaded)} · {b.trigger} · {b.totalRows.toLocaleString('en-IN')} rows ·{' '}
                      {formatBytes(b.size)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRestoreTarget(b);
                        setRestoreConfirmText('');
                        setKeepOwnerPassword(false);
                        setRestoreError(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </button>
                    <a
                      href={`/api/backups/download?key=${encodeURIComponent(b.key)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] px-2.5 py-1.5 font-semibold text-[#3B2314] hover:bg-[#F1ECE3]"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleConfirmRestore}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FAF7F2] border border-[#E6DDD0] shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-[#E6DDD0] bg-white rounded-t-3xl">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#3B2314]">
                  Restore Database Backup
                </h3>
                <p className="text-xs text-[#7C6A5C] font-mono truncate max-w-[260px]">
                  {restoreTarget.key.split('/').pop()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                disabled={restoreBackup.isPending}
                className="rounded-full p-1.5 text-[#7C6A5C] hover:bg-[#F1ECE3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900 space-y-1">
                <p className="font-semibold">
                  This will replace ALL current D1 data with this snapshot:
                </p>
                <p>
                  {formatDateTimeIN(restoreTarget.uploaded)} ·{' '}
                  {restoreTarget.totalRows.toLocaleString('en-IN')} rows ·{' '}
                  {formatBytes(restoreTarget.size)}
                </p>
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-[#E6DDD0] bg-white p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepOwnerPassword}
                  onChange={(e) => setKeepOwnerPassword(e.target.checked)}
                  className="mt-0.5 rounded accent-[#C65D3B]"
                />
                <span>
                  <strong className="block text-[#3B2314]">Keep my current Owner password</strong>
                  <span className="text-[#7C6A5C]">
                    Leave unchecked to restore the original Owner password from the backup. Your
                    current browser session stays signed in either way.
                  </span>
                </span>
              </label>

              <div>
                <label className="block font-semibold text-[#5B3A26] mb-1">
                  Type <span className="font-mono text-rose-600">RESTORE</span> to confirm
                </label>
                <input
                  type="text"
                  value={restoreConfirmText}
                  onChange={(e) => setRestoreConfirmText(e.target.value)}
                  placeholder="RESTORE"
                  autoComplete="off"
                  className="w-full rounded-xl border border-[#E6DDD0] bg-white px-3 py-2 text-sm font-mono"
                />
              </div>

              {restoreError && <p className="text-rose-600 font-medium">{restoreError}</p>}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRestoreTarget(null)}
                  disabled={restoreBackup.isPending}
                  className="flex-1 rounded-xl border border-[#E6DDD0] bg-white hover:bg-[#F1ECE3] text-[#3B2314] py-2.5 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={restoreBackup.isPending || restoreConfirmText.trim() !== 'RESTORE'}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {restoreBackup.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Restore Now
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
