const PIN_TOKEN_KEY = 'tlt_pin_unlock_token';

export function getPinToken(): string | null {
  try {
    return sessionStorage.getItem(PIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setPinToken(token: string) {
  try {
    sessionStorage.setItem(PIN_TOKEN_KEY, token);
  } catch {}
}

export function clearPinToken() {
  try {
    sessionStorage.removeItem(PIN_TOKEN_KEY);
  } catch {}
}

export class ApiError extends Error {
  status: number;
  data?: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const pinToken = getPinToken();
  if (pinToken && !headers.has('X-Pin-Unlock')) {
    headers.set('X-Pin-Unlock', pinToken);
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as any).error)
        : typeof data === 'string' && data
          ? data
          : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export async function apiUploadForm<T = any>(
  path: string,
  formData: FormData,
  method: 'PUT' | 'POST' = 'PUT'
): Promise<T> {
  const headers: Record<string, string> = {};
  const pinToken = getPinToken();
  if (pinToken) {
    headers['X-Pin-Unlock'] = pinToken;
  }
  const res = await fetch(path, {
    method,
    body: formData,
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as any)?.error || `Upload failed (${res.status})`, data);
  }
  return data as T;
}

export async function apiUploadBinary<T = any>(
  path: string,
  blob: Blob,
  contentType: string
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': contentType };
  const pinToken = getPinToken();
  if (pinToken) {
    headers['X-Pin-Unlock'] = pinToken;
  }
  const res = await fetch(path, {
    method: 'PUT',
    body: blob,
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as any)?.error || `Upload failed (${res.status})`, data);
  }
  return data as T;
}
