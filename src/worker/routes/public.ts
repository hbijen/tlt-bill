import { Hono } from 'hono';
import type { AppEnv } from '../types';
import {
  isPwaIconVariant,
  PWA_ICON_FALLBACK_PATH,
  pwaIconR2Key,
} from '../lib/brandingIcons';

const pub = new Hono<AppEnv>();

function safeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function etagsMatch(ifNoneMatch: string | undefined, httpEtag: string | undefined): boolean {
  if (!ifNoneMatch || !httpEtag) return false;
  const target = httpEtag.replace(/^W\//, '').trim();
  return ifNoneMatch
    .split(',')
    .map((part) => part.replace(/^W\//, '').trim())
    .some((tag) => tag === '*' || tag === target);
}

async function streamPdfFromR2(
  storage: R2Bucket,
  key: string | null,
  filename: string,
  ifNoneMatch: string | undefined,
  isVersioned: boolean
) {
  if (!key) {
    return new Response('PDF has not been generated yet. Please open the app to generate it.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  // For unversioned WhatsApp links, check HEAD first when client sent If-None-Match to skip body read
  if (!isVersioned && ifNoneMatch) {
    const head = await storage.head(key);
    if (!head) {
      return new Response('PDF not found in storage.', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    if (etagsMatch(ifNoneMatch, head.httpEtag)) {
      return new Response(null, {
        status: 304,
        headers: {
          etag: head.httpEtag,
          'cache-control': 'no-cache',
        },
      });
    }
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
  headers.set('x-content-type-options', 'nosniff');
  headers.set(
    'content-security-policy',
    "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
  );
  if (obj.httpEtag) headers.set('etag', obj.httpEtag);
  if (isVersioned) {
    headers.set('cache-control', 'private, max-age=86400, immutable');
  } else {
    headers.set('cache-control', 'no-cache');
  }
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
  return streamPdfFromR2(
    c.env.STORAGE,
    inv.pdf_r2_key,
    `${inv.number}.pdf`,
    c.req.header('if-none-match'),
    Boolean(c.req.query('v'))
  );
});

pub.get('/q/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const qt = await c.env.DB.prepare(
    `SELECT number, pdf_r2_key FROM quotes WHERE share_token = ? AND deleted_at IS NULL`
  )
    .bind(token)
    .first<{ number: string; pdf_r2_key: string | null }>();
  if (!qt) return c.text('Quote not found', 404);
  return streamPdfFromR2(
    c.env.STORAGE,
    qt.pdf_r2_key,
    `Q-${qt.number}.pdf`,
    c.req.header('if-none-match'),
    Boolean(c.req.query('v'))
  );
});

pub.get('/r/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const pay = await c.env.DB.prepare(
    `SELECT number, receipt_r2_key FROM payments WHERE share_token = ? AND deleted_at IS NULL`
  )
    .bind(token)
    .first<{ number: string; receipt_r2_key: string | null }>();
  if (!pay) return c.text('Receipt not found', 404);
  return streamPdfFromR2(
    c.env.STORAGE,
    pay.receipt_r2_key,
    `RCP-${pay.number}.pdf`,
    c.req.header('if-none-match'),
    Boolean(c.req.query('v'))
  );
});

pub.get('/logo', async (c) => {
  const isVersioned = Boolean(c.req.query('v'));
  const isQrVariant = c.req.query('variant') === 'qr';
  const settings = await c.env.DB.prepare(
    `SELECT logo_r2_key, qr_logo_r2_key FROM settings WHERE id = 1`
  ).first<{
    logo_r2_key: string | null;
    qr_logo_r2_key: string | null;
  }>();

  const targetKey = isQrVariant
    ? settings?.qr_logo_r2_key || null
    : settings?.logo_r2_key || null;

  if (targetKey) {
    const obj = await c.env.STORAGE.get(targetKey);
    if (obj) {
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      if (!headers.get('content-type')) headers.set('content-type', 'image/png');
      headers.set('x-content-type-options', 'nosniff');
      headers.set('content-security-policy', "default-src 'none'; sandbox");
      headers.set(
        'cache-control',
        isVersioned ? 'public, max-age=31536000, immutable' : 'public, max-age=86400'
      );
      return new Response(obj.body, { status: 200, headers });
    }
  }
  return new Response('Logo not set', {
    status: 404,
    headers: { 'cache-control': 'no-cache' },
  });
});

pub.get('/icon/:variant', async (c) => {
  const variant = c.req.param('variant');
  if (!isPwaIconVariant(variant)) {
    return c.text('Not found', 404);
  }
  const isVersioned = Boolean(c.req.query('v'));
  const settings = await c.env.DB.prepare(
    `SELECT logo_r2_key FROM settings WHERE id = 1`
  ).first<{ logo_r2_key: string | null }>();

  if (settings?.logo_r2_key) {
    const obj = await c.env.STORAGE.get(pwaIconR2Key(settings.logo_r2_key, variant));
    if (obj) {
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      if (!headers.get('content-type')) headers.set('content-type', 'image/png');
      headers.set('x-content-type-options', 'nosniff');
      headers.set('content-security-policy', "default-src 'none'; sandbox");
      headers.set(
        'cache-control',
        isVersioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'
      );
      return new Response(obj.body, { status: 200, headers });
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: PWA_ICON_FALLBACK_PATH[variant],
      'cache-control': 'no-cache',
    },
  });
});

pub.get('/manifest.webmanifest', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT app_name, business_name, logo_r2_key FROM settings WHERE id = 1`
  ).first<{ app_name: string | null; business_name: string | null; logo_r2_key: string | null }>();

  const appName = (row?.app_name || row?.business_name || 'Billing').trim();
  const businessName = (row?.business_name || appName).trim();
  const v = row?.logo_r2_key ? encodeURIComponent(row.logo_r2_key) : null;
  const icon192 = v ? `/p/icon/192?v=${v}` : '/icons/icon-192.png';
  const icon512 = v ? `/p/icon/512?v=${v}` : '/icons/icon-512.png';
  const icon512Maskable = v ? `/p/icon/512-maskable?v=${v}` : '/icons/icon-512-maskable.png';

  const manifest = {
    name: appName,
    short_name: appName,
    description: `Invoicing, Receipts & Expenses for ${businessName}`,
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FAF7F2',
    theme_color: '#3B2314',
    icons: [
      { src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: icon512Maskable,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'New Bill',
        short_name: 'New Bill',
        url: '/invoices/new',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Expenses',
        short_name: 'Expenses',
        url: '/expenses',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Reports',
        short_name: 'Reports',
        url: '/reports',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    status: 200,
    headers: {
      'content-type': 'application/manifest+json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  });
});

export default pub;
