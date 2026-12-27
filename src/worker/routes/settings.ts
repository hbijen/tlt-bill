import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { validateRasterImage } from '../lib/upload';
import {
  allPwaIconR2Keys,
  pwaIconR2Key,
  type PwaIconVariant,
} from '../lib/brandingIcons';

const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use('*', requireAuth);

settingsRoutes.get('/', async (c) => {
  const row = await c.env.DB.prepare(`SELECT * FROM settings WHERE id = 1`).first();
  if (!row) {
    return c.json({ error: 'Settings not initialized' }, 500);
  }
  return c.json({ settings: row });
});

const patchSchema = z.object({
  business_name: z.string().trim().min(1).max(120).optional(),
  app_name: z.string().trim().min(1).max(60).optional(),
  tagline: z.string().trim().max(120).optional(),
  address1: z.string().trim().max(200).optional(),
  address2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  state_code: z.string().trim().max(5).optional(),
  postal_code: z.string().trim().max(20).optional(),
  country: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(120).optional(),
  website: z.string().trim().max(200).optional(),
  gstin: z.string().trim().max(32).optional(),
  gst_regime: z.enum(['composition', 'regular', 'non_gst']).optional(),
  composition_declaration: z.string().trim().max(300).optional(),
  invoice_number_pattern: z.string().trim().min(1).max(80).optional(),
  invoice_number_counter: z.number().int().min(1).optional(),
  quote_number_pattern: z.string().trim().min(1).max(80).optional(),
  quote_number_counter: z.number().int().min(1).optional(),
  payment_number_pattern: z.string().trim().min(1).max(80).optional(),
  payment_number_counter: z.number().int().min(1).optional(),
  client_number_pattern: z.string().trim().min(1).max(80).optional(),
  client_number_counter: z.number().int().min(1).optional(),
  default_invoice_terms: z.string().max(1000).optional(),
  default_invoice_footer: z.string().max(1000).optional(),
  default_quote_terms: z.string().max(1000).optional(),
  default_quote_footer: z.string().max(1000).optional(),
  default_receipt_footer: z.string().max(1000).optional(),
  backup_retention_count: z.number().int().min(1).max(100).optional(),
  audit_retention_months: z.number().int().min(-1).max(120).optional(),
  upi_id: z.string().trim().max(120).optional(),
  upi_include_amount: z.number().int().min(0).max(1).optional(),
});

settingsRoutes.patch('/', requireAdminOrSuperadmin, zValidator('json', patchSchema), async (c) => {
  const data = c.req.valid('json');
  const keys = Object.keys(data) as (keyof typeof data)[];
  if (keys.length === 0) {
    const row = await c.env.DB.prepare(`SELECT * FROM settings WHERE id = 1`).first();
    return c.json({ settings: row });
  }
  const sets = keys.map((k) => `${k} = ?`);
  const vals: unknown[] = keys.map((k) => data[k]);
  sets.push('updated_at = ?');
  vals.push(new Date().toISOString());

  const updated = await c.env.DB.prepare(
    `UPDATE settings SET ${sets.join(', ')} WHERE id = 1 RETURNING *`
  )
    .bind(...vals)
    .first();

  await logAudit(c.env.DB, c.get('user'), {
    action: 'settings.update',
    entityType: 'settings',
    entityId: '1',
    summary: `Updated settings (${keys.join(', ')})`,
  });

  return c.json({ settings: updated });
});

settingsRoutes.put('/logo', requireAdminOrSuperadmin, async (c) => {
  const reqContentType = (c.req.header('content-type') || '').toLowerCase();
  let logoBuf: ArrayBuffer;
  let qrLogoBuf: ArrayBuffer | null = null;
  const pwaIconBufs: Partial<Record<PwaIconVariant, ArrayBuffer>> = {};

  const ICON_FIELD_MAP: { field: string; variant: PwaIconVariant }[] = [
    { field: 'icon180', variant: '180' },
    { field: 'icon192', variant: '192' },
    { field: 'icon512', variant: '512' },
    { field: 'icon512Maskable', variant: '512-maskable' },
  ];

  if (reqContentType.includes('multipart/form-data')) {
    const formData = await c.req.formData();
    const logoEntry = formData.get('logo');
    if (!(logoEntry instanceof File)) {
      return c.json({ error: 'Logo file field "logo" is required' }, 400);
    }
    logoBuf = await logoEntry.arrayBuffer();

    const qrEntry = formData.get('qrLogo');
    if (qrEntry instanceof File && qrEntry.size > 0) {
      qrLogoBuf = await qrEntry.arrayBuffer();
      if (qrLogoBuf.byteLength > 64 * 1024) {
        return c.json({ error: 'Minimized QR logo must be 64 KB or smaller' }, 400);
      }
    }

    for (const { field, variant } of ICON_FIELD_MAP) {
      const entry = formData.get(field);
      if (entry instanceof File && entry.size > 0) {
        if (entry.size > 512 * 1024) {
          return c.json({ error: `PWA icon "${field}" must be 512 KB or smaller` }, 400);
        }
        const buf = await entry.arrayBuffer();
        const detected = validateRasterImage(buf);
        if (!detected || detected.contentType !== 'image/png') {
          return c.json({ error: `PWA icon "${field}" must be a valid PNG image` }, 400);
        }
        pwaIconBufs[variant] = buf;
      }
    }
  } else {
    logoBuf = await c.req.arrayBuffer();
  }

  if (logoBuf.byteLength === 0 || logoBuf.byteLength > 2 * 1024 * 1024) {
    return c.json({ error: 'Logo must be between 1 byte and 2 MB' }, 400);
  }
  const detectedLogo = validateRasterImage(logoBuf);
  if (!detectedLogo) {
    return c.json({ error: 'Logo must be a valid PNG, JPEG, or WebP image' }, 400);
  }

  let detectedQr: ReturnType<typeof validateRasterImage> = null;
  if (qrLogoBuf) {
    detectedQr = validateRasterImage(qrLogoBuf);
    if (!detectedQr) {
      return c.json({ error: 'QR logo must be a valid PNG, JPEG, or WebP image' }, 400);
    }
  }

  const prev = await c.env.DB.prepare(
    `SELECT logo_r2_key, qr_logo_r2_key FROM settings WHERE id = 1`
  ).first<{
    logo_r2_key: string | null;
    qr_logo_r2_key: string | null;
  }>();

  const ts = Date.now();
  const logoKey = `branding/logo-${ts}.${detectedLogo.ext}`;
  const qrLogoKey =
    qrLogoBuf && detectedQr ? `branding/logo-qr-${ts}.${detectedQr.ext}` : null;

  await c.env.STORAGE.put(logoKey, logoBuf, {
    httpMetadata: {
      contentType: detectedLogo.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  if (qrLogoKey && qrLogoBuf && detectedQr) {
    await c.env.STORAGE.put(qrLogoKey, qrLogoBuf, {
      httpMetadata: {
        contentType: detectedQr.contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
  }

  for (const [variant, buf] of Object.entries(pwaIconBufs) as [PwaIconVariant, ArrayBuffer][]) {
    await c.env.STORAGE.put(pwaIconR2Key(logoKey, variant), buf, {
      httpMetadata: {
        contentType: 'image/png',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
  }

  const now = new Date().toISOString();
  const updated = qrLogoKey
    ? await c.env.DB.prepare(
        `UPDATE settings SET logo_r2_key = ?, qr_logo_r2_key = ?, updated_at = ? WHERE id = 1 RETURNING *`
      )
        .bind(logoKey, qrLogoKey, now)
        .first()
    : await c.env.DB.prepare(
        `UPDATE settings SET logo_r2_key = ?, updated_at = ? WHERE id = 1 RETURNING *`
      )
        .bind(logoKey, now)
        .first();

  const keysToDelete: string[] = [];
  if (prev?.logo_r2_key && prev.logo_r2_key !== logoKey) {
    keysToDelete.push(prev.logo_r2_key, ...allPwaIconR2Keys(prev.logo_r2_key));
  }
  if (qrLogoKey && prev?.qr_logo_r2_key && prev.qr_logo_r2_key !== qrLogoKey) {
    keysToDelete.push(prev.qr_logo_r2_key);
  }
  if (keysToDelete.length > 0) {
    try {
      await c.env.STORAGE.delete(keysToDelete);
    } catch {
      // Best-effort cleanup of replaced logos
    }
  }

  await logAudit(c.env.DB, c.get('user'), {
    action: 'settings.logo_upload',
    entityType: 'settings',
    entityId: '1',
    summary: qrLogoKey
      ? 'Uploaded new business logo & minimized QR logo to R2'
      : 'Uploaded new business logo to R2',
  });

  const effectiveQrKey = qrLogoKey ?? prev?.qr_logo_r2_key ?? null;
  return c.json({
    settings: updated,
    logoUrl: `/p/logo?v=${encodeURIComponent(logoKey)}`,
    qrLogoUrl: effectiveQrKey
      ? `/p/logo?variant=qr&v=${encodeURIComponent(effectiveQrKey)}`
      : null,
  });
});

settingsRoutes.put('/qr-logo', requireAdminOrSuperadmin, async (c) => {
  const reqContentType = (c.req.header('content-type') || '').toLowerCase();
  let qrLogoBuf: ArrayBuffer;

  if (reqContentType.includes('multipart/form-data')) {
    const formData = await c.req.formData();
    const entry = formData.get('qrLogo') ?? formData.get('logo');
    if (!(entry instanceof File)) {
      return c.json({ error: 'QR logo file field "qrLogo" is required' }, 400);
    }
    qrLogoBuf = await entry.arrayBuffer();
  } else {
    qrLogoBuf = await c.req.arrayBuffer();
  }

  if (qrLogoBuf.byteLength === 0 || qrLogoBuf.byteLength > 2 * 1024 * 1024) {
    return c.json({ error: 'QR logo must be between 1 byte and 2 MB' }, 400);
  }
  const detectedQr = validateRasterImage(qrLogoBuf);
  if (!detectedQr) {
    return c.json({ error: 'QR logo must be a valid PNG, JPEG, or WebP image' }, 400);
  }

  const prev = await c.env.DB.prepare(
    `SELECT qr_logo_r2_key FROM settings WHERE id = 1`
  ).first<{ qr_logo_r2_key: string | null }>();

  const ts = Date.now();
  const qrLogoKey = `branding/logo-qr-${ts}.${detectedQr.ext}`;

  await c.env.STORAGE.put(qrLogoKey, qrLogoBuf, {
    httpMetadata: {
      contentType: detectedQr.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  const now = new Date().toISOString();
  const updated = await c.env.DB.prepare(
    `UPDATE settings SET qr_logo_r2_key = ?, updated_at = ? WHERE id = 1 RETURNING *`
  )
    .bind(qrLogoKey, now)
    .first();

  if (prev?.qr_logo_r2_key && prev.qr_logo_r2_key !== qrLogoKey) {
    try {
      await c.env.STORAGE.delete(prev.qr_logo_r2_key);
    } catch {
      // Best-effort cleanup of replaced QR logo
    }
  }

  await logAudit(c.env.DB, c.get('user'), {
    action: 'settings.qr_logo_upload',
    entityType: 'settings',
    entityId: '1',
    summary: 'Uploaded QR center logo to R2',
  });

  return c.json({
    settings: updated,
    qrLogoUrl: `/p/logo?variant=qr&v=${encodeURIComponent(qrLogoKey)}`,
  });
});

settingsRoutes.delete('/logo', requireAdminOrSuperadmin, async (c) => {
  const target = c.req.query('target') === 'qr' ? 'qr' : 'logo';
  const prev = await c.env.DB.prepare(
    `SELECT logo_r2_key, qr_logo_r2_key FROM settings WHERE id = 1`
  ).first<{
    logo_r2_key: string | null;
    qr_logo_r2_key: string | null;
  }>();

  const now = new Date().toISOString();
  let updated: Record<string, unknown> | null;
  if (target === 'qr') {
    updated = await c.env.DB.prepare(
      `UPDATE settings SET qr_logo_r2_key = NULL, updated_at = ? WHERE id = 1 RETURNING *`
    )
      .bind(now)
      .first();
    if (prev?.qr_logo_r2_key) {
      try {
        await c.env.STORAGE.delete(prev.qr_logo_r2_key);
      } catch {
        // Best-effort cleanup of removed QR logo
      }
    }
    await logAudit(c.env.DB, c.get('user'), {
      action: 'settings.qr_logo_remove',
      entityType: 'settings',
      entityId: '1',
      summary: 'Removed QR center logo',
    });
  } else {
    updated = await c.env.DB.prepare(
      `UPDATE settings SET logo_r2_key = NULL, updated_at = ? WHERE id = 1 RETURNING *`
    )
      .bind(now)
      .first();
    if (prev?.logo_r2_key) {
      try {
        await c.env.STORAGE.delete([prev.logo_r2_key, ...allPwaIconR2Keys(prev.logo_r2_key)]);
      } catch {
        // Best-effort cleanup of removed business logo & PWA icons
      }
    }
    await logAudit(c.env.DB, c.get('user'), {
      action: 'settings.logo_remove',
      entityType: 'settings',
      entityId: '1',
      summary: 'Removed business logo',
    });
  }

  return c.json({ settings: updated });
});

export default settingsRoutes;
