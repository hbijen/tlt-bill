import { Hono } from 'hono';
import type { AppEnv } from '../types';

const pub = new Hono<AppEnv>();

function safeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function streamPdfFromR2(storage: R2Bucket, key: string | null, filename: string) {
  if (!key) {
    return new Response('PDF has not been generated yet. Please open the app to generate it.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const obj = await storage.get(key);
  if (!obj) {
    return new Response('PDF not found in storage.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const headers = new Headers();
  headers.set('content-type', 'application/pdf');
  headers.set('content-disposition', `inline; filename="${safeFilename(filename)}"`);
  headers.set('cache-control', 'no-store, no-cache, must-revalidate');
  return new Response(obj.body, { status: 200, headers });
}

pub.get('/i/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const inv = await c.env.DB.prepare(
    `SELECT number, pdf_r2_key FROM invoices WHERE share_token = ? AND deleted_at IS NULL`
  )
    .bind(token)
    .first<{ number: string; pdf_r2_key: string | null }>();
  if (!inv) return c.text('Invoice not found', 404);
  return streamPdfFromR2(c.env.STORAGE, inv.pdf_r2_key, `${inv.number}.pdf`);
});

pub.get('/q/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const qt = await c.env.DB.prepare(
    `SELECT number, pdf_r2_key FROM quotes WHERE share_token = ? AND deleted_at IS NULL`
  )
    .bind(token)
    .first<{ number: string; pdf_r2_key: string | null }>();
  if (!qt) return c.text('Quote not found', 404);
  return streamPdfFromR2(c.env.STORAGE, qt.pdf_r2_key, `Q-${qt.number}.pdf`);
});

pub.get('/r/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const pay = await c.env.DB.prepare(
    `SELECT number, receipt_r2_key FROM payments WHERE share_token = ? AND deleted_at IS NULL`
  )
    .bind(token)
    .first<{ number: string; receipt_r2_key: string | null }>();
  if (!pay) return c.text('Receipt not found', 404);
  return streamPdfFromR2(c.env.STORAGE, pay.receipt_r2_key, `RCP-${pay.number}.pdf`);
});

pub.get('/logo', async (c) => {
  const settings = await c.env.DB.prepare(`SELECT logo_r2_key FROM settings WHERE id = 1`).first<{
    logo_r2_key: string | null;
  }>();
  if (settings?.logo_r2_key) {
    const obj = await c.env.STORAGE.get(settings.logo_r2_key);
    if (obj) {
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      if (!headers.get('content-type')) headers.set('content-type', 'image/png');
      headers.set('cache-control', 'public, max-age=3600');
      return new Response(obj.body, { status: 200, headers });
    }
  }
  return c.redirect('/logo.png', 302);
});

export default pub;
