import { getCookie, deleteCookie } from 'hono/cookie';
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv, AuthUser } from '../types';
import { sha256Hex } from '../lib/crypto';

export const SESSION_COOKIE_NAME = 'tlt_session';
export const PIN_UNLOCK_COOKIE_NAME = 'tlt_pin_unlock';
export const SESSION_IDLE_MS = 180 * 24 * 60 * 60 * 1000; // 180 days (~6 months)
const TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000; // throttle last_used_at write to 1x/day

export interface SessionLookupResult {
  sessionId: string;
  user: AuthUser;
  hasPin: boolean;
  pinUnlockHash: string | null;
}

export async function resolveSession(
  db: D1Database,
  rawToken: string | undefined
): Promise<SessionLookupResult | null> {
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT s.id AS session_id,
              s.last_used_at AS last_used_at,
              s.pin_unlock_hash AS pin_unlock_hash,
              u.id AS user_id,
              u.label AS user_label,
              u.role AS user_role,
              (u.pin_hash IS NOT NULL) AS has_pin
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL
         AND u.is_active = 1`
    )
    .bind(tokenHash)
    .first<{
      session_id: string;
      last_used_at: string;
      pin_unlock_hash: string | null;
      user_id: string;
      user_label: string;
      user_role: 'superadmin' | 'admin' | 'staff';
      has_pin: number;
    }>();

  if (!row) return null;

  const now = Date.now();
  const lastUsed = Date.parse(row.last_used_at);
  if (Number.isFinite(lastUsed) && now - lastUsed > SESSION_IDLE_MS) {
    await db
      .prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`)
      .bind(new Date(now).toISOString(), row.session_id)
      .run();
    return null;
  }

  if (!Number.isFinite(lastUsed) || now - lastUsed > TOUCH_INTERVAL_MS) {
    await db
      .prepare(`UPDATE sessions SET last_used_at = ? WHERE id = ?`)
      .bind(new Date(now).toISOString(), row.session_id)
      .run();
  }

  return {
    sessionId: row.session_id,
    user: {
      id: row.user_id,
      label: row.user_label,
      role: row.user_role,
    },
    hasPin: Boolean(row.has_pin),
    pinUnlockHash: row.pin_unlock_hash,
  };
}

export async function isPinUnlocked(
  c: Context<AppEnv>,
  resolved: SessionLookupResult,
  headerOnly = false
): Promise<boolean> {
  if (resolved.user.role === 'superadmin') return true;
  if (!resolved.hasPin || !resolved.pinUnlockHash) return false;
  const headerToken = c.req.header('x-pin-unlock')?.trim();
  const raw = headerOnly ? headerToken : headerToken || getCookie(c, PIN_UNLOCK_COOKIE_NAME);
  if (!raw) return false;
  const hash = await sha256Hex(raw);
  return hash === resolved.pinUnlockHash;
}

export const requireSessionOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  const resolved = await resolveSession(c.env.DB, token);
  if (!resolved) {
    if (token) {
      deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    }
    return c.json({ error: 'Authentication required' }, 401);
  }
  c.set('user', resolved.user);
  c.set('sessionId', resolved.sessionId);
  await next();
};

function allowsPinCookieFallback(method: string, path: string): boolean {
  if (method !== 'GET') return false;
  if (path === '/api/reports/export' || path === '/api/backups/download') return true;
  if (/^\/api\/expenses\/[^/]+\/receipt$/.test(path)) return true;
  return false;
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  const resolved = await resolveSession(c.env.DB, token);
  if (!resolved) {
    if (token) {
      deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    }
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (resolved.user.role !== 'superadmin') {
    const headerOnly = !allowsPinCookieFallback(c.req.method, c.req.path);
    const unlocked = await isPinUnlocked(c, resolved, headerOnly);
    if (!unlocked) {
      return c.json(
        {
          error: 'PIN required',
          pinState: resolved.hasPin ? 'pin_required' : 'setup_required',
        },
        423
      );
    }
  }
  c.set('user', resolved.user);
  c.set('sessionId', resolved.sessionId);
  await next();
};

export const requireSuperadmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user || user.role !== 'superadmin') {
    return c.json({ error: 'Superadmin access required' }, 403);
  }
  await next();
};

export const requireAdminOrSuperadmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user || (user.role !== 'superadmin' && user.role !== 'admin')) {
    return c.json({ error: 'Admin or Owner access required' }, 403);
  }
  await next();
};
