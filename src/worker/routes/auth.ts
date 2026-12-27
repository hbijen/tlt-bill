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
  PIN_UNLOCK_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  isPinUnlocked,
  requireAdminOrSuperadmin,
  requireAuth,
  requireSessionOnly,
  requireSuperadmin,
  resolveSession,
} from '../middleware/auth';
import { logAudit } from '../lib/audit';

const auth = new Hono<AppEnv>();

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 365 days (RFC 6265bis <= 400d); server enforces 180-day idle expiry
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000;
const LOGIN_RATE_MAX_ATTEMPTS = 8;
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

function getClientIpKey(c: any): string {
  const ip =
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  return `ip:${ip.slice(0, 64)}`;
}

async function checkLoginRateLimit(db: D1Database, key: string): Promise<{ blocked: boolean; minsLeft: number }> {
  const row = await db
    .prepare(`SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE key = ?`)
    .bind(key)
    .first<{ attempts: number; window_start: string; locked_until: string | null }>();
  if (!row?.locked_until) return { blocked: false, minsLeft: 0 };
  const lockedMs = Date.parse(row.locked_until);
  if (Number.isFinite(lockedMs) && lockedMs > Date.now()) {
    return { blocked: true, minsLeft: Math.max(1, Math.ceil((lockedMs - Date.now()) / 60_000)) };
  }
  return { blocked: false, minsLeft: 0 };
}

async function recordLoginFailure(db: D1Database, key: string): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const row = await db
    .prepare(`SELECT attempts, window_start FROM login_rate_limits WHERE key = ?`)
    .bind(key)
    .first<{ attempts: number; window_start: string }>();

  let attempts = 1;
  let windowStart = nowIso;
  if (row) {
    const startMs = Date.parse(row.window_start);
    if (Number.isFinite(startMs) && nowMs - startMs <= LOGIN_RATE_WINDOW_MS) {
      attempts = Number(row.attempts ?? 0) + 1;
      windowStart = row.window_start;
    }
  }

  const lockedUntil =
    attempts >= LOGIN_RATE_MAX_ATTEMPTS ? new Date(nowMs + LOGIN_RATE_WINDOW_MS).toISOString() : null;
  await db
    .prepare(
      `INSERT INTO login_rate_limits (key, attempts, window_start, locked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET attempts = excluded.attempts, window_start = excluded.window_start, locked_until = excluded.locked_until`
    )
    .bind(key, attempts >= LOGIN_RATE_MAX_ATTEMPTS ? 0 : attempts, windowStart, lockedUntil)
    .run();
}

async function clearLoginRateLimit(db: D1Database, key: string): Promise<void> {
  await db.prepare(`DELETE FROM login_rate_limits WHERE key = ?`).bind(key).run();
}

function canManageRole(actorRole: string, targetRole: string): boolean {
  if (actorRole === 'superadmin') return targetRole === 'admin' || targetRole === 'staff';
  if (actorRole === 'admin') return targetRole === 'staff';
  return false;
}

async function issueInviteForUser(
  db: D1Database,
  targetUserId: string,
  label: string,
  role: 'admin' | 'staff',
  createdBy: string,
  expiresInDays: number | null | undefined
): Promise<{ id: string; code: string; codeHint: string; expiresAt: string | null }> {
  const rawCode = generateInviteCode();
  const codeHash = await sha256Hex(normalizeInviteCode(rawCode));
  const id = generateId();
  const now = new Date().toISOString();
  const expiresAt =
    expiresInDays && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : null;
  const codeHint = `${rawCode.slice(0, 8)}…${rawCode.slice(-4)}`;

  await db
    .prepare(
      `INSERT INTO invite_codes (id, label, role, code_hash, code_hint, created_by, target_user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, label, role, codeHash, codeHint, createdBy, targetUserId, expiresAt, now)
    .run();

  return { id, code: rawCode, codeHint, expiresAt };
}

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

function setPinUnlockCookie(c: any, rawToken: string) {
  const url = new URL(c.req.url);
  const isHttps = url.protocol === 'https:';
  // Session-only cookie (no maxAge) — cleared when browser/PWA closes
  setCookie(c, PIN_UNLOCK_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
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
  const token = getCookie(c, SESSION_COOKIE_NAME);
  const resolved = await resolveSession(c.env.DB, token);
  if (token && !resolved) {
    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  }

  let needsSetup = false;
  if (!resolved) {
    const userCountRow = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM users`).first<{
      cnt: number;
    }>();
    needsSetup = Number(userCountRow?.cnt ?? 0) === 0;
  }

  let pinState: 'not_required' | 'setup_required' | 'pin_required' | 'unlocked' | null = null;
  let settings: Record<string, unknown> | null = null;
  let branding: {
    business_name: string;
    app_name: string;
    tagline: string | null;
    logo_r2_key: string | null;
  } | null = null;

  if (resolved) {
    if (resolved.user.role === 'superadmin') {
      pinState = 'not_required';
    } else if (!resolved.hasPin) {
      pinState = 'setup_required';
    } else {
      // Header-only check ensures fresh app/PWA open (empty sessionStorage) always asks for PIN
      const unlockedByHeader = await isPinUnlocked(c, resolved, true);
      pinState = unlockedByHeader ? 'unlocked' : 'pin_required';
      if (pinState === 'pin_required') {
        deleteCookie(c, PIN_UNLOCK_COOKIE_NAME, { path: '/' });
      }
    }

    if (pinState === 'not_required' || pinState === 'unlocked') {
      settings = await c.env.DB.prepare(`SELECT * FROM settings WHERE id = 1`).first<
        Record<string, unknown>
      >();
      if (settings) {
        branding = {
          business_name: String(settings.business_name ?? 'Billing'),
          app_name: String(settings.app_name ?? settings.business_name ?? 'Billing'),
          tagline: (settings.tagline as string | null) ?? null,
          logo_r2_key: (settings.logo_r2_key as string | null) ?? null,
        };
      }
    }
  }

  if (!branding) {
    const bRow = await c.env.DB.prepare(
      `SELECT business_name, app_name, tagline, logo_r2_key FROM settings WHERE id = 1`
    ).first<{
      business_name: string | null;
      app_name: string | null;
      tagline: string | null;
      logo_r2_key: string | null;
    }>();
    branding = {
      business_name: bRow?.business_name || 'Billing',
      app_name: bRow?.app_name || bRow?.business_name || 'Billing',
      tagline: bRow?.tagline ?? null,
      logo_r2_key: bRow?.logo_r2_key ?? null,
    };
  }

  return c.json({
    needsSetup,
    authenticated: Boolean(resolved),
    user: resolved?.user ?? null,
    pinState,
    branding,
    ...(settings ? { settings } : {}),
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
      pinState: 'not_required',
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
    const rateKey = getClientIpKey(c);

    const limit = await checkLoginRateLimit(c.env.DB, rateKey);
    if (limit.blocked) {
      return c.json(
        { error: `Too many failed login attempts. Try again in ${limit.minsLeft} min.` },
        429
      );
    }

    // Superadmin login: 32-character secret code (no 4-digit PIN required)
    if (code.length === 32) {
      const superadmins = await c.env.DB.prepare(
        `SELECT id, label, role, code_hash FROM users WHERE role = 'superadmin' AND code_hash IS NOT NULL`
      ).all<{ id: string; label: string; role: 'superadmin'; code_hash: string }>();

      for (const admin of superadmins.results ?? []) {
        const ok = await verifySuperadminCode(code, admin.code_hash);
        if (ok) {
          await clearLoginRateLimit(c.env.DB, rateKey);
          const { rawToken } = await createSession(
            c.env.DB,
            admin.id,
            deviceLabel || `${admin.label} Device`,
            c.req.header('user-agent')
          );
          setSessionCookie(c, rawToken);
          deleteCookie(c, PIN_UNLOCK_COOKIE_NAME, { path: '/' });
          return c.json({
            user: { id: admin.id, label: admin.label, role: admin.role },
            pinState: 'not_required',
          });
        }
      }
      await recordLoginFailure(c.env.DB, rateKey);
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
       RETURNING id, label, role, target_user_id`
    )
      .bind(now, codeHash, now)
      .first<{ id: string; label: string; role: 'admin' | 'staff'; target_user_id: string | null }>();

    if (!redeemed) {
      await recordLoginFailure(c.env.DB, rateKey);
      return c.json({ error: 'Invalid, expired, or already-used code' }, 401);
    }
    await clearLoginRateLimit(c.env.DB, rateKey);

    let userId: string;
    let userLabel = redeemed.label;
    let userRole: 'admin' | 'staff' = redeemed.role;
    let nextPinState: 'setup_required' | 'pin_required' = 'setup_required';

    if (redeemed.target_user_id) {
      const targetUser = await c.env.DB.prepare(
        `SELECT id, label, role, pin_hash FROM users WHERE id = ? AND is_active = 1`
      )
        .bind(redeemed.target_user_id)
        .first<{ id: string; label: string; role: 'admin' | 'staff'; pin_hash: string | null }>();

      if (!targetUser) {
        return c.json({ error: 'This user account has been disabled.' }, 403);
      }

      userId = targetUser.id;
      userLabel = targetUser.label;
      userRole = targetUser.role;
      nextPinState = targetUser.pin_hash ? 'pin_required' : 'setup_required';
    } else {
      // Legacy invite code without a linked user record
      userId = generateId();
      await c.env.DB.prepare(
        `INSERT INTO users (id, label, role, code_hash, is_active, created_at)
         VALUES (?, ?, ?, NULL, 1, ?)`
      )
        .bind(userId, redeemed.label, redeemed.role, now)
        .run();
    }

    const { sessionId, rawToken } = await createSession(
      c.env.DB,
      userId,
      deviceLabel || userLabel,
      c.req.header('user-agent')
    );

    await c.env.DB.prepare(`UPDATE invite_codes SET used_by_session_id = ? WHERE id = ?`)
      .bind(sessionId, redeemed.id)
      .run();

    setSessionCookie(c, rawToken);
    deleteCookie(c, PIN_UNLOCK_COOKIE_NAME, { path: '/' });
    return c.json({
      user: { id: userId, label: userLabel, role: userRole },
      pinState: nextPinState,
    });
  }
);

auth.post(
  '/pin/setup',
  requireSessionOnly,
  zValidator(
    'json',
    z.object({
      pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
    })
  ),
  async (c) => {
    const user = c.get('user');
    const sessionId = c.get('sessionId');
    if (user.role === 'superadmin') {
      return c.json({ error: 'Superadmin does not require a PIN' }, 400);
    }

    const existing = await c.env.DB.prepare(`SELECT pin_hash FROM users WHERE id = ?`)
      .bind(user.id)
      .first<{ pin_hash: string | null }>();
    if (existing?.pin_hash) {
      return c.json({ error: 'PIN is already set. Ask the owner to reset it if forgotten.' }, 400);
    }

    const { pin } = c.req.valid('json');
    const pinHash = await hashSuperadminCode(pin);
    const unlockToken = generateToken(24);
    const unlockHash = await sha256Hex(unlockToken);

    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET pin_hash = ?, pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`
      ).bind(pinHash, user.id),
      c.env.DB.prepare(`UPDATE sessions SET pin_unlock_hash = ? WHERE id = ?`).bind(
        unlockHash,
        sessionId
      ),
    ]);

    setPinUnlockCookie(c, unlockToken);
    return c.json({ ok: true, unlockToken, pinState: 'unlocked' });
  }
);

auth.post(
  '/pin/verify',
  requireSessionOnly,
  zValidator(
    'json',
    z.object({
      pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
    })
  ),
  async (c) => {
    const user = c.get('user');
    const sessionId = c.get('sessionId');
    if (user.role === 'superadmin') {
      return c.json({ ok: true, pinState: 'not_required' });
    }

    const row = await c.env.DB.prepare(
      `SELECT pin_hash, pin_failed_attempts, pin_locked_until FROM users WHERE id = ?`
    )
      .bind(user.id)
      .first<{
        pin_hash: string | null;
        pin_failed_attempts: number;
        pin_locked_until: string | null;
      }>();

    if (!row?.pin_hash) {
      return c.json({ error: 'PIN setup required', pinState: 'setup_required' }, 400);
    }

    const nowMs = Date.now();
    if (row.pin_locked_until) {
      const lockedMs = Date.parse(row.pin_locked_until);
      if (Number.isFinite(lockedMs) && lockedMs > nowMs) {
        const minsLeft = Math.max(1, Math.ceil((lockedMs - nowMs) / 60_000));
        return c.json(
          {
            error: `Too many wrong attempts. Try again in ${minsLeft} min.`,
            lockedUntil: row.pin_locked_until,
          },
          429
        );
      }
    }

    const { pin } = c.req.valid('json');
    const ok = await verifySuperadminCode(pin, row.pin_hash);
    if (!ok) {
      const nextAttempts = Number(row.pin_failed_attempts ?? 0) + 1;
      if (nextAttempts >= PIN_MAX_ATTEMPTS) {
        const lockedUntil = new Date(nowMs + PIN_LOCKOUT_MS).toISOString();
        await c.env.DB.prepare(
          `UPDATE users SET pin_failed_attempts = 0, pin_locked_until = ? WHERE id = ?`
        )
          .bind(lockedUntil, user.id)
          .run();
        return c.json(
          {
            error: 'Too many wrong attempts. Locked for 15 minutes.',
            attemptsRemaining: 0,
            lockedUntil,
          },
          429
        );
      }
      await c.env.DB.prepare(`UPDATE users SET pin_failed_attempts = ? WHERE id = ?`)
        .bind(nextAttempts, user.id)
        .run();
      const remaining = PIN_MAX_ATTEMPTS - nextAttempts;
      return c.json(
        {
          error: `Wrong PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
          attemptsRemaining: remaining,
        },
        401
      );
    }

    const unlockToken = generateToken(24);
    const unlockHash = await sha256Hex(unlockToken);
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE users SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`
      ).bind(user.id),
      c.env.DB.prepare(`UPDATE sessions SET pin_unlock_hash = ? WHERE id = ?`).bind(
        unlockHash,
        sessionId
      ),
    ]);

    setPinUnlockCookie(c, unlockToken);
    return c.json({ ok: true, unlockToken, pinState: 'unlocked' });
  }
);

auth.post('/pin/lock', requireSessionOnly, async (c) => {
  const sessionId = c.get('sessionId');
  await c.env.DB.prepare(`UPDATE sessions SET pin_unlock_hash = NULL WHERE id = ?`)
    .bind(sessionId)
    .run();
  deleteCookie(c, PIN_UNLOCK_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

auth.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await c.env.DB.prepare(
      `UPDATE sessions SET revoked_at = ?, pin_unlock_hash = NULL WHERE token_hash = ?`
    )
      .bind(new Date().toISOString(), tokenHash)
      .run();
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  deleteCookie(c, PIN_UNLOCK_COOKIE_NAME, { path: '/' });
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

auth.get('/users', requireAuth, requireAdminOrSuperadmin, async (c) => {
  const actor = c.get('user');
  const rows = await c.env.DB.prepare(
    `SELECT u.id, u.label, u.role, u.is_active, u.created_at,
            (u.pin_hash IS NOT NULL) AS has_pin,
            (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL) AS active_sessions,
            (SELECT MAX(s.last_used_at) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL) AS last_active_at,
            (SELECT ic.code_hint FROM invite_codes ic
             WHERE ic.target_user_id = u.id AND ic.used_at IS NULL
             ORDER BY ic.created_at DESC LIMIT 1) AS pending_code_hint
     FROM users u
     WHERE u.role != 'superadmin'
     ORDER BY u.is_active DESC, LOWER(u.label) ASC`
  ).all<any>();

  const users = (rows.results ?? []).map((u) => ({
    ...u,
    pending_code_hint:
      actor.role === 'superadmin' || u.role === 'staff' ? u.pending_code_hint : null,
  }));

  return c.json({ users });
});

auth.post(
  '/users',
  requireAuth,
  requireAdminOrSuperadmin,
  zValidator(
    'json',
    z.object({
      label: z.string().trim().min(1).max(80),
      role: z.enum(['admin', 'staff']).default('staff'),
      expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const { label, role, expiresInDays } = c.req.valid('json');
    if (!canManageRole(actor.role, role)) {
      return c.json({ error: 'Only the Owner can create Admin accounts.' }, 403);
    }

    const dup = await c.env.DB.prepare(
      `SELECT id FROM users WHERE LOWER(label) = LOWER(?) AND is_active = 1`
    )
      .bind(label)
      .first();
    if (dup) {
      return c.json(
        { error: `An active user named "${label}" already exists. Regenerate their login code instead.` },
        409
      );
    }

    const userId = generateId();
    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `INSERT INTO users (id, label, role, code_hash, is_active, created_at)
       VALUES (?, ?, ?, NULL, 1, ?)`
    )
      .bind(userId, label, role, now)
      .run();

    const invite = await issueInviteForUser(
      c.env.DB,
      userId,
      label,
      role,
      actor.id,
      expiresInDays ?? 30
    );

    await logAudit(c.env.DB, actor, {
      action: 'user.create',
      entityType: 'user',
      entityId: userId,
      summary: `Created ${role} user "${label}"`,
    });

    return c.json(
      {
        user: { id: userId, label, role, is_active: 1, has_pin: 0, created_at: now },
        code: invite.code,
        codeHint: invite.codeHint,
        expiresAt: invite.expiresAt,
      },
      201
    );
  }
);

auth.post(
  '/users/:id/regenerate-code',
  requireAuth,
  requireAdminOrSuperadmin,
  zValidator(
    'json',
    z
      .object({
        expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
      })
      .optional()
  ),
  async (c) => {
    const actor = c.get('user');
    const targetId = c.req.param('id');
    const body = c.req.valid('json') ?? {};

    const target = await c.env.DB.prepare(
      `SELECT id, label, role, is_active FROM users WHERE id = ?`
    )
      .bind(targetId)
      .first<{ id: string; label: string; role: 'superadmin' | 'admin' | 'staff'; is_active: number }>();

    if (!target) return c.json({ error: 'User not found' }, 404);
    if (!canManageRole(actor.role, target.role)) {
      return c.json({ error: 'You do not have permission to manage this user.' }, 403);
    }
    if (!target.is_active) {
      return c.json({ error: 'Enable this user first before generating a login code.' }, 400);
    }

    // Invalidate any previous unused login codes for this user
    await c.env.DB.prepare(
      `DELETE FROM invite_codes WHERE target_user_id = ? AND used_at IS NULL`
    )
      .bind(targetId)
      .run();

    const invite = await issueInviteForUser(
      c.env.DB,
      target.id,
      target.label,
      target.role as 'admin' | 'staff',
      actor.id,
      body.expiresInDays ?? 30
    );

    await logAudit(c.env.DB, actor, {
      action: 'user.regenerate_code',
      entityType: 'user',
      entityId: target.id,
      summary: `Generated new one-time login code for "${target.label}"`,
    });

    return c.json(
      {
        user: { id: target.id, label: target.label, role: target.role },
        code: invite.code,
        codeHint: invite.codeHint,
        expiresAt: invite.expiresAt,
      },
      201
    );
  }
);

auth.post('/users/:id/reset-pin', requireAuth, requireAdminOrSuperadmin, async (c) => {
  const actor = c.get('user');
  const targetId = c.req.param('id');
  const target = await c.env.DB.prepare(`SELECT id, role FROM users WHERE id = ?`)
    .bind(targetId)
    .first<{ id: string; role: string }>();

  if (!target) return c.json({ error: 'User not found' }, 404);
  if (!canManageRole(actor.role, target.role)) {
    return c.json({ error: 'You do not have permission to reset this user PIN.' }, 403);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE users SET pin_hash = NULL, pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`
    ).bind(targetId),
    c.env.DB.prepare(`UPDATE sessions SET pin_unlock_hash = NULL WHERE user_id = ?`).bind(targetId),
  ]);

  await logAudit(c.env.DB, actor, {
    action: 'user.reset_pin',
    entityType: 'user',
    entityId: targetId,
    summary: `Reset 4-digit PIN for user ID ${targetId}`,
  });

  return c.json({ ok: true });
});

auth.patch(
  '/users/:id',
  requireAuth,
  requireAdminOrSuperadmin,
  zValidator(
    'json',
    z.object({
      label: z.string().trim().min(1).max(80).optional(),
      is_active: z.boolean().optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const targetId = c.req.param('id');
    const data = c.req.valid('json');

    const target = await c.env.DB.prepare(`SELECT id, label, role FROM users WHERE id = ?`)
      .bind(targetId)
      .first<{ id: string; label: string; role: string }>();
    if (!target) return c.json({ error: 'User not found' }, 404);

    const isSelfRenameOnly =
      targetId === actor.id && data.label !== undefined && data.is_active === undefined;
    if (!isSelfRenameOnly && !canManageRole(actor.role, target.role)) {
      return c.json({ error: 'You do not have permission to modify this user.' }, 403);
    }

    if (data.label !== undefined && data.label !== target.label) {
      const dup = await c.env.DB.prepare(
        `SELECT id FROM users WHERE LOWER(label) = LOWER(?) AND is_active = 1 AND id != ?`
      )
        .bind(data.label, targetId)
        .first();
      if (dup) {
        return c.json({ error: `An active user named "${data.label}" already exists.` }, 409);
      }

      await c.env.DB.batch([
        c.env.DB.prepare(`UPDATE users SET label = ? WHERE id = ?`).bind(data.label, targetId),
        c.env.DB.prepare(
          `UPDATE invite_codes SET label = ? WHERE target_user_id = ? AND used_at IS NULL`
        ).bind(data.label, targetId),
      ]);

      await logAudit(c.env.DB, actor, {
        action: 'user.rename',
        entityType: 'user',
        entityId: targetId,
        summary: `Renamed user "${target.label}" to "${data.label}"`,
      });
    }
    if (data.is_active !== undefined) {
      await c.env.DB.prepare(`UPDATE users SET is_active = ? WHERE id = ?`)
        .bind(data.is_active ? 1 : 0, targetId)
        .run();
      if (!data.is_active) {
        const now = new Date().toISOString();
        await c.env.DB.batch([
          c.env.DB.prepare(
            `UPDATE sessions SET revoked_at = ?, pin_unlock_hash = NULL WHERE user_id = ? AND revoked_at IS NULL`
          ).bind(now, targetId),
          c.env.DB.prepare(
            `DELETE FROM invite_codes WHERE target_user_id = ? AND used_at IS NULL`
          ).bind(targetId),
        ]);
      }
      await logAudit(c.env.DB, actor, {
        action: data.is_active ? 'user.enable' : 'user.disable',
        entityType: 'user',
        entityId: targetId,
        summary: `${data.is_active ? 'Enabled' : 'Disabled'} user ID ${targetId}`,
      });
    }

    return c.json({ ok: true });
  }
);

auth.get('/sessions', requireAuth, requireAdminOrSuperadmin, async (c) => {
  const actor = c.get('user');
  const currentSessionId = c.get('sessionId');
  const stmt =
    actor.role === 'superadmin'
      ? c.env.DB.prepare(
          `SELECT s.id, s.label, s.user_agent, s.created_at, s.last_used_at, s.revoked_at,
                  u.label AS user_label, u.role AS user_role,
                  (u.pin_hash IS NOT NULL) AS has_pin
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           ORDER BY s.revoked_at IS NOT NULL, s.last_used_at DESC
           LIMIT 100`
        )
      : c.env.DB.prepare(
          `SELECT s.id, s.label, s.user_agent, s.created_at, s.last_used_at, s.revoked_at,
                  u.label AS user_label, u.role AS user_role,
                  (u.pin_hash IS NOT NULL) AS has_pin
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE u.role = 'staff' OR s.user_id = ?
           ORDER BY s.revoked_at IS NOT NULL, s.last_used_at DESC
           LIMIT 100`
        ).bind(actor.id);
  const rows = await stmt.all();
  return c.json({
    currentSessionId,
    sessions: rows.results ?? [],
  });
});

auth.post('/sessions/:id/reset-pin', requireAuth, requireAdminOrSuperadmin, async (c) => {
  const actor = c.get('user');
  const id = c.req.param('id');
  const target = await c.env.DB.prepare(
    `SELECT s.user_id, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
  )
    .bind(id)
    .first<{ user_id: string; role: string }>();

  if (!target) return c.json({ error: 'Session not found' }, 404);
  if (!canManageRole(actor.role, target.role)) {
    return c.json({ error: 'You do not have permission to reset this PIN.' }, 403);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE users SET pin_hash = NULL, pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`
    ).bind(target.user_id),
    c.env.DB.prepare(`UPDATE sessions SET pin_unlock_hash = NULL WHERE user_id = ?`).bind(
      target.user_id
    ),
  ]);

  return c.json({ ok: true });
});

auth.delete('/sessions/:id', requireAuth, requireAdminOrSuperadmin, async (c) => {
  const actor = c.get('user');
  const id = c.req.param('id');
  const target = await c.env.DB.prepare(
    `SELECT u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
  )
    .bind(id)
    .first<{ role: string }>();
  if (!target) return c.json({ error: 'Session not found' }, 404);
  if (actor.role !== 'superadmin' && !canManageRole(actor.role, target.role)) {
    return c.json({ error: 'You do not have permission to revoke this session.' }, 403);
  }
  await c.env.DB.prepare(`UPDATE sessions SET revoked_at = ?, pin_unlock_hash = NULL WHERE id = ?`)
    .bind(new Date().toISOString(), id)
    .run();
  await logAudit(c.env.DB, actor, {
    action: 'session.revoke',
    entityType: 'session',
    entityId: id,
    summary: `Revoked active session ${id}`,
  });
  return c.json({ ok: true });
});

export default auth;
