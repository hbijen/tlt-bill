import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAuth, requireSuperadmin } from '../middleware/auth';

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
});

settingsRoutes.patch('/', zValidator('json', patchSchema), async (c) => {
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

  return c.json({ settings: updated });
});

settingsRoutes.put('/logo', requireSuperadmin, async (c) => {
  const contentType = c.req.header('content-type') || '';
  if (!contentType.startsWith('image/')) {
    return c.json({ error: 'Only image uploads are supported' }, 400);
  }
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > 2 * 1024 * 1024) {
    return c.json({ error: 'Logo must be between 1 byte and 2 MB' }, 400);
  }
  const ext = contentType.includes('png')
    ? 'png'
    : contentType.includes('webp')
      ? 'webp'
      : 'jpg';
  const key = `branding/logo.${ext}`;
  await c.env.STORAGE.put(key, buf, {
    httpMetadata: { contentType },
  });
  const now = new Date().toISOString();
  const updated = await c.env.DB.prepare(
    `UPDATE settings SET logo_r2_key = ?, updated_at = ? WHERE id = 1 RETURNING *`
  )
    .bind(key, now)
    .first();
  return c.json({ settings: updated, logoUrl: `/p/logo?t=${Date.now()}` });
});

export default settingsRoutes;
