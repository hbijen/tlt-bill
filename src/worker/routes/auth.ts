import { Hono } from 'hono';
import { setCookie, getCookie, deleteCookie } from 'hono/cookie';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import {
  generateId,
  generateInviteCode,
  generateToken,
  hashSuperadminCode,
  normalizeInviteCode,
  sha256Hex,
  verifySuperadminCode,
} from '../lib/crypto';
import {
  SESSION_COOKIE_NAME,
  requireAuth,
  requireSuperadmin,
  resolveSession,
} from '../middleware/auth';

const auth = new Hono<AppEnv>();

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 365 days (RFC 6265bis <= 400d); server enforces 180-day idle expiry

function setSessionCookie(c: any, rawToken: string) {
  const url = new URL(c.req.url);
  const isHttps = url.protocol === 'https:';
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

async function createSession(
  db: D1Database,
  userId: string,
  label: string,
  userAgent: string | undefined
): Promise<{ sessionId: string; rawToken: string }> {
  const sessionId = generateId();
  const rawToken = generateToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, label, user_agent, created_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(sessionId, userId, tokenHash, label, userAgent?.slice(0, 240) ?? null, now, now)
    .run();
  return { sessionId, rawToken };
}

auth.get('/status', async (c) => {
  const userCountRow = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM users`).first<{
    cnt: number;
  }>();
  const needsSetup = Number(userCountRow?.cnt ?? 0) === 0;
  const token = getCookie(c, SESSION_COOKIE_NAME);
  const resolved = await resolveSession(c.env.DB, token);
  if (token && !resolved) {
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  }
  return c.json({
    needsSetup,
    authenticated: Boolean(resolved),
    user: resolved?.user ?? null,
  });
});

auth.post(
  '/setup',
  zValidator(
    'json',
    z.object({
      label: z.string().trim().min(1).max(80).default('Owner'),
      code: z.string().length(32, 'Superadmin code must be exactly 32 characters'),
    })
  ),
  async (c) => {
    const existing = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM users`).first<{
      cnt: number;
    }>();
    if (Number(existing?.cnt ?? 0) > 0) {
      return c.json({ error: 'Setup has already been completed' }, 403);
    }
    const { label, code } = c.req.valid('json');
    const userId = generateId();
    const codeHash = await hashSuperadminCode(code);
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO users (id, label, role, code_hash, created_at)
       VALUES (?, ?, 'superadmin', ?, ?)`
    )
      .bind(userId, label, codeHash, now)
      .run();

    const { rawToken } = await createSession(
      c.env.DB,
      userId,
      label,
      c.req.header('user-agent')
    );
    setSessionCookie(c, rawToken);

    return c.json({
      user: { id: userId, label, role: 'superadmin' },
    });
  }
);

auth.post(
  '/login',
  zValidator(
    'json',
    z.object({
      code: z.string().trim().min(8).max(128),
      deviceLabel: z.string().trim().max(80).optional(),
    })
  ),
  async (c) => {
    const { code, deviceLabel } = c.req.valid('json');
    const now = new Date().toISOString();

    // Superadmin login: 32-character secret code
    if (code.length === 32) {
      const superadmins = await c.env.DB.prepare(
        `SELECT id, label, role, code_hash FROM users WHERE role = 'superadmin' AND code_hash IS NOT NULL`
      ).all<{ id: string; label: string; role: 'superadmin'; code_hash: string }>();

      for (const admin of superadmins.results ?? []) {
        const ok = await verifySuperadminCode(code, admin.code_hash);
        if (ok) {
          const { rawToken } = await createSession(
            c.env.DB,
            admin.id,
            deviceLabel || `${admin.label} Device`,
            c.req.header('user-agent')
          );
          setSessionCookie(c, rawToken);
          return c.json({
            user: { id: admin.id, label: admin.label, role: admin.role },
          });
        }
      }
      return c.json({ error: 'Invalid code' }, 401);
    }

    // One-time invite code redemption (atomic single-use)
    const normalized = normalizeInviteCode(code);
    const codeHash = await sha256Hex(normalized);
    const redeemed = await c.env.DB.prepare(
      `UPDATE invite_codes
       SET used_at = ?
       WHERE code_hash = ?
         AND used_at IS NULL
         AND (expires_at IS NULL OR expires_at > ?)
       RETURNING id, label, role`
    )
      .bind(now, codeHash, now)
      .first<{ id: string; label: string; role: 'admin' | 'staff' }>();

    if (!redeemed) {
      return c.json({ error: 'Invalid, expired, or already-used code' }, 401);
    }

    const userId = generateId();
    await c.env.DB.prepare(
      `INSERT INTO users (id, label, role, code_hash, created_at)
       VALUES (?, ?, ?, NULL, ?)`
    )
      .bind(userId, redeemed.label, redeemed.role, now)
      .run();

    const { sessionId, rawToken } = await createSession(
      c.env.DB,
      userId,
      deviceLabel || redeemed.label,
      c.req.header('user-agent')
    );

    await c.env.DB.prepare(`UPDATE invite_codes SET used_by_session_id = ? WHERE id = ?`)
      .bind(sessionId, redeemed.id)
      .run();

    setSessionCookie(c, rawToken);
    return c.json({
      user: { id: userId, label: redeemed.label, role: redeemed.role },
    });
  }
);

auth.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE token_hash = ?`)
      .bind(new Date().toISOString(), tokenHash)
      .run();
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

auth.get('/invites', requireAuth, requireSuperadmin, async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT id, label, role, code_hint, expires_at, used_at, used_by_session_id, created_at
     FROM invite_codes
     ORDER BY created_at DESC`
  ).all();
  return c.json({ invites: rows.results ?? [] });
});

auth.post(
  '/invites',
  requireAuth,
  requireSuperadmin,
  zValidator(
    'json',
    z.object({
      label: z.string().trim().min(1).max(80),
      role: z.enum(['admin', 'staff']).default('admin'),
      expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    })
  ),
  async (c) => {
    const { label, role, expiresInDays } = c.req.valid('json');
    const user = c.get('user');
    const rawCode = generateInviteCode();
    const codeHash = await sha256Hex(normalizeInviteCode(rawCode));
    const id = generateId();
    const now = new Date().toISOString();
    const expiresAt =
      expiresInDays && expiresInDays > 0
        ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const codeHint = `${rawCode.slice(0, 8)}…${rawCode.slice(-4)}`;

    await c.env.DB.prepare(
      `INSERT INTO invite_codes (id, label, role, code_hash, code_hint, created_by, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, label, role, codeHash, codeHint, user.id, expiresAt, now)
      .run();

    return c.json(
      {
        invite: {
          id,
          label,
          role,
          codeHint,
          expiresAt,
          createdAt: now,
        },
        // Returned ONCE — store/copy immediately
        code: rawCode,
      },
      201
    );
  }
);

auth.delete('/invites/:id', requireAuth, requireSuperadmin, async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`DELETE FROM invite_codes WHERE id = ? AND used_at IS NULL`).bind(id).run();
  return c.json({ ok: true });
});

auth.get('/sessions', requireAuth, requireSuperadmin, async (c) => {
  const currentSessionId = c.get('sessionId');
  const rows = await c.env.DB.prepare(
    `SELECT s.id, s.label, s.user_agent, s.created_at, s.last_used_at, s.revoked_at,
            u.label AS user_label, u.role AS user_role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     ORDER BY s.revoked_at IS NOT NULL, s.last_used_at DESC
     LIMIT 100`
  ).all();
  return c.json({
    currentSessionId,
    sessions: rows.results ?? [],
  });
});

auth.delete('/sessions/:id', requireAuth, requireSuperadmin, async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), id)
    .run();
  return c.json({ ok: true });
});

export default auth;
