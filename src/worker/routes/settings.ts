import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth, requireSuperadmin } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { validateRasterImage } from '../lib/upload';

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

settingsRoutes.put('/logo', requireSuperadmin, async (c) => {
  const reqContentType = (c.req.header('content-type') || '').toLowerCase();
  let logoBuf: ArrayBuffer;
  let qrLogoBuf: ArrayBuffer | null = null;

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

  const now = new Date().toISOString();
  const updated = await c.env.DB.prepare(
    `UPDATE settings SET logo_r2_key = ?, qr_logo_r2_key = ?, updated_at = ? WHERE id = 1 RETURNING *`
  )
    .bind(logoKey, qrLogoKey, now)
    .first();

  const keysToDelete: string[] = [];
  if (prev?.logo_r2_key && prev.logo_r2_key !== logoKey) keysToDelete.push(prev.logo_r2_key);
  if (prev?.qr_logo_r2_key && prev.qr_logo_r2_key !== qrLogoKey) {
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

  return c.json({
    settings: updated,
    logoUrl: `/p/logo?v=${encodeURIComponent(logoKey)}`,
    qrLogoUrl: qrLogoKey
      ? `/p/logo?variant=qr&v=${encodeURIComponent(qrLogoKey)}`
      : `/p/logo?variant=qr&v=${encodeURIComponent(logoKey)}`,
  });
});

export default settingsRoutes;
