import { getCookie, deleteCookie } from 'hono/cookie';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, AuthUser } from '../types';
import { sha256Hex } from '../lib/crypto';

export const SESSION_COOKIE_NAME = 'tlt_session';
export const SESSION_IDLE_MS = 180 * 24 * 60 * 60 * 1000; // 180 days (~6 months)
const TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000; // throttle last_used_at write to 1x/day

export interface SessionLookupResult {
  sessionId: string;
  user: AuthUser;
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
              u.id AS user_id,
              u.label AS user_label,
              u.role AS user_role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
         AND s.revoked_at IS NULL`
    )
    .bind(tokenHash)
    .first<{
      session_id: string;
      last_used_at: string;
      user_id: string;
      user_label: string;
      user_role: 'superadmin' | 'admin' | 'staff';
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
  };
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
