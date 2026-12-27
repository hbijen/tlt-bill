import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiUploadBinary, apiUploadForm, clearPinToken, setPinToken } from '../lib/api';
import { createMinimizedQrLogo, createPwaIcons } from '../lib/imageResize';
import type {
  AuditLogEntry,
  AuthUser,
  BackupEntry,
  Client,
  ClientContact,
  Expense,
  ExpenseSummary,
  IngredientSuggestion,
  IngredientTrend,
  InviteCode,
  Invoice,
  LedgerEntry,
  LineItem,
  ManagedUser,
  Payment,
  Product,
  PublicBranding,
  Quote,
  RecurringExpense,
  ReportData,
  SessionRecord,
  Settings,
} from '../lib/types';

export type PinState = 'not_required' | 'setup_required' | 'pin_required' | 'unlocked' | null;

export function useAuthStatus() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['auth', 'status'],
    queryFn: async () => {
      const res = await apiFetch<{
        needsSetup: boolean;
        authenticated: boolean;
        user: AuthUser | null;
        pinState: PinState;
        branding?: PublicBranding;
        settings?: Settings;
      }>('/api/auth/status');
      if (res.settings) {
        qc.setQueryData(['settings'], { settings: res.settings });
      }
      return res;
    },
    staleTime: 15 * 60_000,
    retry: false,
  });
}

export function useSetupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { label: string; code: string }) =>
      apiFetch<{ user: AuthUser }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useLoginMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { code: string; deviceLabel?: string }) =>
      apiFetch<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useLogoutMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      clearPinToken();
      qc.clear();
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useSetupPinMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pin: string) =>
      apiFetch<{ ok: boolean; unlockToken: string; pinState: PinState }>('/api/auth/pin/setup', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      }),
    onSuccess: (res) => {
      if (res.unlockToken) setPinToken(res.unlockToken);
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useVerifyPinMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pin: string) =>
      apiFetch<{ ok: boolean; unlockToken?: string; pinState: PinState }>('/api/auth/pin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      }),
    onSuccess: (res) => {
      if (res.unlockToken) setPinToken(res.unlockToken);
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useLockPinMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch('/api/auth/pin/lock', { method: 'POST' }),
    onSuccess: () => {
      clearPinToken();
      qc.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useResetSessionPinMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/auth/sessions/${id}/reset-pin`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  });
}

export function useInvites() {
  return useQuery({
    queryKey: ['auth', 'invites'],
    queryFn: () => apiFetch<{ invites: InviteCode[] }>('/api/auth/invites'),
  });
}

export function useCreateInviteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { label: string; role: 'admin' | 'staff'; expiresInDays: number | null }) =>
      apiFetch<{ invite: any; code: string }>('/api/auth/invites', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'invites'] }),
  });
}

export function useRevokeInviteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/auth/invites/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'invites'] }),
  });
}

export function useSessions(enabled = true) {
  return useQuery({
    queryKey: ['auth', 'sessions'],
    enabled,
    queryFn: () =>
      apiFetch<{ currentSessionId: string; sessions: SessionRecord[] }>('/api/auth/sessions'),
  });
}

export function useManagedUsers(enabled = true) {
  return useQuery({
    queryKey: ['auth', 'users'],
    enabled,
    queryFn: () => apiFetch<{ users: ManagedUser[] }>('/api/auth/users'),
  });
}

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { label: string; role: 'admin' | 'staff'; expiresInDays: number | null }) =>
      apiFetch<{ user: ManagedUser; code: string; codeHint: string; expiresAt: string | null }>(
        '/api/auth/users',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'users'] });
      qc.invalidateQueries({ queryKey: ['auth', 'invites'] });
    },
  });
}

export function useRegenerateUserCodeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { id: string; expiresInDays?: number | null }) =>
      apiFetch<{
        user: { id: string; label: string; role: string };
        code: string;
        codeHint: string;
        expiresAt: string | null;
      }>(`/api/auth/users/${payload.id}/regenerate-code`, {
        method: 'POST',
        body: JSON.stringify({ expiresInDays: payload.expiresInDays ?? 30 }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'users'] });
      qc.invalidateQueries({ queryKey: ['auth', 'invites'] });
    },
  });
}

export function useResetUserPinMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/auth/users/${id}/reset-pin`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'users'] });
      qc.invalidateQueries({ queryKey: ['auth', 'sessions'] });
      qc.invalidateQueries({ queryKey: ['auth', 'status'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useUpdateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { id: string; label?: string; is_active?: boolean }) =>
      apiFetch(`/api/auth/users/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth', 'users'] });
      qc.invalidateQueries({ queryKey: ['auth', 'sessions'] });
      qc.invalidateQueries({ queryKey: ['auth', 'status'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useRevokeSessionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ settings: Settings }>('/api/settings'),
    staleTime: 30 * 60_000,
  });
}

export function useUpdateSettingsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Settings>) =>
      apiFetch<{ settings: Settings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['backups'] });
    },
  });
}

export function useUploadLogoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('logo', file, file.name || 'logo.png');
      try {
        const icons = await createPwaIcons(file);
        fd.append('icon180', icons.icon180, 'icon-180.png');
        fd.append('icon192', icons.icon192, 'icon-192.png');
        fd.append('icon512', icons.icon512, 'icon-512.png');
        fd.append('icon512Maskable', icons.icon512Maskable, 'icon-512-maskable.png');
      } catch {
        // Fallback: upload main logo only if canvas icon generation fails
      }
      try {
        const qrBlob = await createMinimizedQrLogo(file, 64);
        const qrName = qrBlob.type === 'image/webp' ? 'logo-qr.webp' : 'logo-qr.png';
        fd.append('qrLogo', qrBlob, qrName);
      } catch {
        // Fallback: skip QR logo if canvas resize fails
      }
      return apiUploadForm('/api/settings/logo', fd, 'PUT');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['auth', 'status'] });
    },
  });
}

export function useUploadQrLogoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      try {
        const qrBlob = await createMinimizedQrLogo(file, 64);
        const filename = qrBlob.type === 'image/webp' ? 'logo-qr.webp' : 'logo-qr.png';
        fd.append('qrLogo', qrBlob, filename);
      } catch {
        fd.append('qrLogo', file, file.name || 'logo-qr.png');
      }
      return apiUploadForm('/api/settings/qr-logo', fd, 'PUT');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  });
}

export function useDeleteLogoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (target: 'logo' | 'qr') =>
      apiFetch<{ settings: Settings }>(`/api/settings/logo?target=${target}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['auth', 'status'] });
    },
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () =>
      apiFetch<{
        fyLabel: string;
        outstanding: { totalPaise: number; count: number };
        counts: { invoices: number; openQuotes: number; clients: number; products: number };
        unpaidInvoices: Invoice[];
        recentInvoices: Invoice[];
        recentPayments: Payment[];
      }>('/api/dashboard'),
  });
}

export function useClients(q = '', limit = 100, enabled = true) {
  return useQuery({
    queryKey: ['clients', q, limit],
    enabled,
    queryFn: () =>
      apiFetch<{ clients: Client[]; total: number }>(
        `/api/clients?q=${encodeURIComponent(q)}&limit=${limit}`
      ),
  });
}

export function useClientsLite() {
  return useQuery({
    queryKey: ['clients', 'lite'],
    staleTime: 10 * 60_000,
    queryFn: () =>
      apiFetch<{ clients: Client[]; total: number }>('/api/clients?lite=1&limit=500'),
  });
}

export function useClient(id: string | undefined) {
  return useQuery({
    queryKey: ['clients', id],
    enabled: Boolean(id),
    queryFn: () =>
      apiFetch<{
        client: Client;
        contacts: ClientContact[];
        invoices: Invoice[];
        quotes: Quote[];
        payments: Payment[];
        ledger: LedgerEntry[];
      }>(`/api/clients/${id}`),
  });
}

export function useCreateClientMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Client> & { name: string }) =>
      apiFetch<{ client: Client }>('/api/clients', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateClientMutation(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Client> & { id?: string }) => {
      const targetId = payload.id || id;
      return apiFetch<{ client: Client }>(`/api/clients/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
    },
  });
}

export function useDeleteClientMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/clients/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clients'] }),
  });
}

export function useProducts(q = '', tag = '') {
  return useQuery({
    queryKey: ['products', q, tag],
    staleTime: 15 * 60_000,
    queryFn: () =>
      apiFetch<{ products: Product[]; tags: string[] }>(
        `/api/products?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}`
      ),
  });
}

export function useCreateProductMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Product> & { name: string; price_paise: number }) =>
      apiFetch<{ product: Product }>('/api/products', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });
}

export function useUpdateProductMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<Product> & { id: string }) =>
      apiFetch<{ product: Product }>(`/api/products/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });
}

export function useDeleteProductMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products'] }),
  });
}

export function useInvoices(
  params: { q?: string; status?: string; limit?: number; offset?: number },
  enabled = true
) {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.status) sp.set('status', params.status);
  sp.set('limit', String(params.limit ?? 50));
  sp.set('offset', String(params.offset ?? 0));
  return useQuery({
    queryKey: ['invoices', sp.toString()],
    enabled,
    queryFn: () => apiFetch<{ invoices: Invoice[]; total: number }>(`/api/invoices?${sp.toString()}`),
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: ['invoices', 'detail', id],
    enabled: Boolean(id),
    queryFn: () =>
      apiFetch<{
        invoice: Invoice;
        items: LineItem[];
        client: Client;
        contacts: ClientContact[];
        payments: Payment[];
        quote: { id: string; number: string; issue_date: string } | null;
        expenses: Expense[];
        fulfillment_cost_paise: number;
      }>(`/api/invoices/${id}`),
  });
}

export function useCreateInvoiceMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) =>
      apiFetch<{ invoice: Invoice; id: string }>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
  });
}

export function useUpdateInvoiceMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) =>
      apiFetch<{ invoice: Invoice }>(`/api/invoices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
  });
}

export function useDeleteInvoiceMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/invoices/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
  });
}

export function useRecordPaymentMutation(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      amount_paise: number;
      payment_date: string;
      mode: 'upi' | 'cash' | 'bank_transfer' | 'card' | 'other';
      reference?: string;
      notes?: string;
    }) =>
      apiFetch<{ payment: Payment; invoice: Invoice; client: Client }>(
        `/api/invoices/${invoiceId}/payments`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}

export function useQuotes(q = '', status = 'all') {
  return useQuery({
    queryKey: ['quotes', q, status],
    queryFn: () =>
      apiFetch<{ quotes: Quote[] }>(
        `/api/quotes?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`
      ),
  });
}

export function useQuote(id: string | undefined) {
  return useQuery({
    queryKey: ['quotes', 'detail', id],
    enabled: Boolean(id),
    queryFn: () =>
      apiFetch<{
        quote: Quote;
        items: LineItem[];
        client: Client;
        convertedInvoice: { id: string; number: string; status: string } | null;
      }>(`/api/quotes/${id}`),
  });
}

export function useCreateQuoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) =>
      apiFetch<{ quote: Quote; id: string }>('/api/quotes', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}

export function useUpdateQuoteMutation(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: any) =>
      apiFetch<{ quote: Quote }>(`/api/quotes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useConvertQuoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ invoiceId: string; number: string }>(`/api/quotes/${id}/convert`, {
        method: 'POST',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quotes'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}

export function useDeleteQuoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/quotes/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['quotes'] }),
  });
}

export function usePayments(q = '', mode = 'all', limit = 60, offset = 0) {
  return useQuery({
    queryKey: ['payments', q, mode, limit, offset],
    queryFn: () =>
      apiFetch<{ payments: Payment[]; total: number }>(
        `/api/payments?q=${encodeURIComponent(q)}&mode=${encodeURIComponent(mode)}&limit=${limit}&offset=${offset}`
      ),
  });
}

export function usePayment(id: string | undefined) {
  return useQuery({
    queryKey: ['payments', 'detail', id],
    enabled: Boolean(id),
    queryFn: () =>
      apiFetch<{
        payment: Payment;
        client: Client;
        contacts: ClientContact[];
        allocations: {
          id: string;
          allocated_paise: number;
          invoice_id: string;
          invoice_number: string;
          issue_date: string;
          total_paise: number;
          paid_paise: number;
          balance_paise: number;
          status: string;
        }[];
      }>(`/api/payments/${id}`),
  });
}

export function useDeletePaymentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/payments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
  });
}

export function useUploadPdfMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { endpoint: string; blob: Blob }) =>
      apiUploadBinary<{ pdf_url?: string; receipt_url?: string }>(
        payload.endpoint,
        payload.blob,
        'application/pdf'
      ),
    onSuccess: (_data, payload) => {
      if (payload.endpoint.includes('/api/invoices/')) {
        qc.invalidateQueries({ queryKey: ['invoices'] });
      } else if (payload.endpoint.includes('/api/quotes/')) {
        qc.invalidateQueries({ queryKey: ['quotes'] });
      } else if (payload.endpoint.includes('/api/payments/')) {
        qc.invalidateQueries({ queryKey: ['payments'] });
      }
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useExpenses(params: {
  q?: string;
  type?: string;
  category?: string;
  from?: string;
  to?: string;
  invoiceId?: string;
  limit?: number;
  offset?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.type && params.type !== 'all') sp.set('type', params.type);
  if (params.category) sp.set('category', params.category);
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  if (params.invoiceId) sp.set('invoiceId', params.invoiceId);
  sp.set('limit', String(params.limit ?? 80));
  sp.set('offset', String(params.offset ?? 0));
  return useQuery({
    queryKey: ['expenses', sp.toString()],
    queryFn: () =>
      apiFetch<{ expenses: Expense[]; total: number; summary: ExpenseSummary }>(
        `/api/expenses?${sp.toString()}`
      ),
  });
}

export function useExpenseMeta() {
  return useQuery({
    queryKey: ['expenses', 'meta'],
    queryFn: () =>
      apiFetch<{
        vendors: string[];
        categories: { category: string; expense_type: string }[];
        ingredients: IngredientSuggestion[];
      }>('/api/expenses/meta'),
    staleTime: 10 * 60_000,
  });
}

export function useIngredientTrends(q = '', enabled = true) {
  return useQuery({
    queryKey: ['expenses', 'ingredient-trends', q],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () =>
      apiFetch<{ trends: IngredientTrend[] }>(
        `/api/expenses/ingredient-trends?q=${encodeURIComponent(q)}`
      ),
  });
}

export function useRecurringExpenses() {
  return useQuery({
    queryKey: ['expenses', 'recurring'],
    staleTime: 10 * 60_000,
    queryFn: () =>
      apiFetch<{ month: string; recurring: RecurringExpense[] }>('/api/expenses/recurring'),
  });
}

export function useCreateRecurringExpenseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      title: string;
      expense_type: Expense['expense_type'];
      category: string;
      vendor_name?: string | null;
      default_amount_paise: number;
      payment_mode: Expense['payment_mode'];
      day_of_month: number;
      notes?: string | null;
    }) =>
      apiFetch('/api/expenses/recurring', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['expenses'] }),
  });
}

export function useDeleteRecurringExpenseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/expenses/recurring/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['expenses'] }),
  });
}

export function useCreateExpenseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      expense_type: Expense['expense_type'];
      category: string;
      title: string;
      vendor_name?: string | null;
      amount_paise: number;
      expense_date: string;
      payment_mode: Expense['payment_mode'];
      reference?: string | null;
      invoice_id?: string | null;
      recurring_id?: string | null;
      quantity?: number | null;
      unit?: string | null;
      notes?: string | null;
    }) =>
      apiFetch<{ expense: Expense }>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, payload) => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      if (payload.invoice_id) {
        qc.invalidateQueries({ queryKey: ['invoices'] });
      }
    },
  });
}

export function useAuditLogs(params: { entityType?: string; q?: string }, enabled = true) {
  const sp = new URLSearchParams();
  if (params.entityType && params.entityType !== 'all') sp.set('entityType', params.entityType);
  if (params.q) sp.set('q', params.q);
  return useQuery({
    queryKey: ['audit', sp.toString()],
    enabled,
    queryFn: () => apiFetch<{ logs: AuditLogEntry[] }>(`/api/audit?${sp.toString()}`),
  });
}

export function useBackups(enabled = true) {
  return useQuery({
    queryKey: ['backups'],
    enabled,
    queryFn: () =>
      apiFetch<{
        backups: BackupEntry[];
        meta?: {
          backup_retention_count: number;
          last_backup_at: string | null;
          last_backup_checked_at: string | null;
        };
      }>('/api/backups'),
  });
}

export function useRunBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload?: { force?: boolean; trigger?: 'manual' | 'scheduled' }) =>
      apiFetch<{ backup: any }>('/api/backups/run', {
        method: 'POST',
        body: payload ? JSON.stringify(payload) : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['backups'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useRestoreBackupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      key: string;
      confirm: 'RESTORE';
      keepCurrentOwnerPassword: boolean;
    }) =>
      apiFetch<{
        restore: {
          key: string;
          totalRows: number;
          counts: Record<string, number>;
          keptCurrentOwnerPassword: boolean;
          restoredOwnerLabel: string;
        };
      }>('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });
}

export function useUpdateExpenseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      payload: Partial<Expense> & {
        id: string;
      }
    ) =>
      apiFetch<{ expense: Expense }>(`/api/expenses/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, payload) => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      if (payload.invoice_id) {
        qc.invalidateQueries({ queryKey: ['invoices'] });
      }
    },
  });
}

export function useDeleteExpenseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/api/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['invoices', 'detail'] });
    },
  });
}

export function useUploadExpenseReceiptMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { id: string; file: File }) =>
      apiUploadBinary<{ receipt_url: string }>(
        `/api/expenses/${payload.id}/receipt`,
        payload.file,
        payload.file.type || 'image/jpeg'
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
}

export function useReports(params: { from?: string; to?: string }, enabled = true) {
  const sp = new URLSearchParams();
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  return useQuery({
    queryKey: ['reports', sp.toString()],
    enabled,
    queryFn: () => apiFetch<ReportData>(`/api/reports?${sp.toString()}`),
  });
}

export function usePendingPaymentsReport(params: { from?: string; to?: string }, enabled = true) {
  const sp = new URLSearchParams();
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  return useQuery({
    queryKey: ['reports', 'pending', sp.toString()],
    enabled,
    queryFn: () =>
      apiFetch<{
        range: { from: string | null; to: string | null };
        summary: { count: number; totalPendingPaise: number; totalBilledPaise: number };
        invoices: Invoice[];
      }>(`/api/reports/pending?${sp.toString()}`),
  });
}
