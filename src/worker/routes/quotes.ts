import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { generateId, generateToken } from '../lib/crypto';
import { allocateSequence } from '../lib/numbering';
import { recomputeClientBalance } from '../lib/balances';
import { computeDiscountPaise, todayISO } from '../../shared/format';

const quotes = new Hono<AppEnv>();

quotes.use('*', requireAuth);

const itemSchema = z.object({
  product_id: z.string().optional().nullable(),
  name: z.string().trim().min(1).max(200),
  notes: z.string().max(1000).optional().nullable(),
  unit_price_paise: z.number().int().min(0),
  quantity: z.number().positive(),
  tag: z.string().trim().max(60).optional().nullable(),
});

const quoteBodySchema = z.object({
  client_id: z.string().min(1),
  number: z.string().trim().max(60).optional(),
  status: z.enum(['draft', 'sent', 'approved', 'converted', 'cancelled']).optional(),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  discount_value: z.number().min(0).default(0),
  is_amount_discount: z.boolean().default(true),
  deposit_requested_paise: z.number().int().min(0).default(0),
  public_notes: z.string().max(2000).optional().nullable(),
  private_notes: z.string().max(2000).optional().nullable(),
  terms: z.string().max(2000).optional().nullable(),
  items: z.array(itemSchema).min(1),
});

function computeTotals(
  items: z.infer<typeof itemSchema>[],
  discountValue: number,
  isAmountDiscount: boolean
) {
  const normalized = items.map((it, idx) => ({
    ...it,
    sort_order: idx,
    line_total_paise: Math.round(it.unit_price_paise * it.quantity),
  }));
  const subtotalPaise = normalized.reduce((s, it) => s + it.line_total_paise, 0);
  const discountPaise = computeDiscountPaise(subtotalPaise, discountValue, isAmountDiscount);
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);
  return { normalized, subtotalPaise, discountPaise, totalPaise };
}

function sanitizeR2FilePart(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_');
}

quotes.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const status = (c.req.query('status') ?? '').trim();
  const conditions = ['qt.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (status && status !== 'all') {
    conditions.push('qt.status = ?');
    params.push(status);
  }
  if (q) {
    conditions.push('(qt.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const rows = await c.env.DB.prepare(
    `SELECT qt.id, qt.client_id, qt.converted_invoice_id, qt.number, qt.status,
            qt.issue_date, qt.valid_until, qt.total_paise, qt.deposit_requested_paise,
            qt.share_token, qt.pdf_r2_key,
            c.name AS client_name, c.phone AS client_phone
     FROM quotes qt
     JOIN clients c ON c.id = qt.client_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY qt.issue_date DESC, qt.created_at DESC
     LIMIT 200`
  )
    .bind(...params)
    .all();

  return c.json({ quotes: rows.results ?? [] });
});

quotes.post('/', zValidator('json', quoteBodySchema), async (c) => {
  const data = c.req.valid('json');
  const issueDate = data.issue_date || todayISO();
  const number =
    data.number && data.number.length > 0
      ? data.number
      : (await allocateSequence(c.env.DB, 'quote', issueDate)).number;

  const { normalized, subtotalPaise, discountPaise, totalPaise } = computeTotals(
    data.items,
    data.discount_value,
    data.is_amount_discount
  );

  const id = generateId();
  const shareToken = generateToken(16);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO quotes
     (id, client_id, number, status, issue_date, valid_until, subtotal_paise, discount_value, is_amount_discount,
      discount_paise, total_paise, deposit_requested_paise, public_notes, private_notes, terms, share_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      data.client_id,
      number,
      data.status ?? 'draft',
      issueDate,
      data.valid_until || null,
      subtotalPaise,
      data.discount_value,
      data.is_amount_discount ? 1 : 0,
      discountPaise,
      totalPaise,
      data.deposit_requested_paise,
      data.public_notes || null,
      data.private_notes || null,
      data.terms || null,
      shareToken,
      now,
      now
    )
    .run();

  await c.env.DB.batch(
    normalized.map((it) =>
      c.env.DB.prepare(
        `INSERT INTO quote_items (id, quote_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, line_total_paise)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        generateId(),
        id,
        it.product_id || null,
        it.sort_order,
        it.name,
        it.notes || null,
        it.unit_price_paise,
        it.quantity,
        it.tag || null,
        it.line_total_paise
      )
    )
  );

  const quote = await c.env.DB.prepare(`SELECT * FROM quotes WHERE id = ?`).bind(id).first();
  return c.json({ quote, id }, 201);
});

quotes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const quote = await c.env.DB.prepare(
    `SELECT * FROM quotes WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<any>();
  if (!quote) return c.json({ error: 'Quote not found' }, 404);

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(`SELECT * FROM quote_items WHERE quote_id = ? ORDER BY sort_order ASC`).bind(
      id
    ),
    c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(quote.client_id),
  ];
  if (quote.converted_invoice_id) {
    stmts.push(
      c.env.DB.prepare(`SELECT id, number, status FROM invoices WHERE id = ?`).bind(
        quote.converted_invoice_id
      )
    );
  }
  const results = await c.env.DB.batch(stmts);

  return c.json({
    quote,
    items: results[0]?.results ?? [],
    client: results[1]?.results?.[0] ?? null,
    convertedInvoice: quote.converted_invoice_id ? (results[2]?.results?.[0] ?? null) : null,
  });
});

quotes.patch('/:id', zValidator('json', quoteBodySchema.partial()), async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT * FROM quotes WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<any>();
  if (!existing) return c.json({ error: 'Quote not found' }, 404);

  const data = c.req.valid('json');
  const now = new Date().toISOString();

  let subtotalPaise = existing.subtotal_paise;
  let discountValue = data.discount_value ?? existing.discount_value;
  let isAmountDiscount =
    data.is_amount_discount !== undefined
      ? data.is_amount_discount
      : Boolean(existing.is_amount_discount);
  let discountPaise = existing.discount_paise;
  let totalPaise = existing.total_paise;

  if (data.items) {
    const computed = computeTotals(data.items, discountValue, isAmountDiscount);
    subtotalPaise = computed.subtotalPaise;
    discountPaise = computed.discountPaise;
    totalPaise = computed.totalPaise;

    await c.env.DB.prepare(`DELETE FROM quote_items WHERE quote_id = ?`).bind(id).run();
    await c.env.DB.batch(
      computed.normalized.map((it) =>
        c.env.DB.prepare(
          `INSERT INTO quote_items (id, quote_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, line_total_paise)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          generateId(),
          id,
          it.product_id || null,
          it.sort_order,
          it.name,
          it.notes || null,
          it.unit_price_paise,
          it.quantity,
          it.tag || null,
          it.line_total_paise
        )
      )
    );
  } else if (data.discount_value !== undefined || data.is_amount_discount !== undefined) {
    discountPaise = computeDiscountPaise(subtotalPaise, discountValue, isAmountDiscount);
    totalPaise = Math.max(0, subtotalPaise - discountPaise);
  }

  const updated = await c.env.DB.prepare(
    `UPDATE quotes
     SET client_id = ?,
         number = ?,
         status = ?,
         issue_date = ?,
         valid_until = ?,
         subtotal_paise = ?,
         discount_value = ?,
         is_amount_discount = ?,
         discount_paise = ?,
         total_paise = ?,
         deposit_requested_paise = ?,
         public_notes = ?,
         private_notes = ?,
         terms = ?,
         updated_at = ?
     WHERE id = ?
     RETURNING *`
  )
    .bind(
      data.client_id ?? existing.client_id,
      data.number ?? existing.number,
      data.status ?? existing.status,
      data.issue_date ?? existing.issue_date,
      data.valid_until !== undefined ? data.valid_until : existing.valid_until,
      subtotalPaise,
      discountValue,
      isAmountDiscount ? 1 : 0,
      discountPaise,
      totalPaise,
      data.deposit_requested_paise ?? existing.deposit_requested_paise,
      data.public_notes !== undefined ? data.public_notes : existing.public_notes,
      data.private_notes !== undefined ? data.private_notes : existing.private_notes,
      data.terms !== undefined ? data.terms : existing.terms,
      now,
      id
    )
    .first();

  return c.json({ quote: updated });
});

quotes.delete('/:id', requireAdminOrSuperadmin, async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT number FROM quotes WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ number: string }>();
  if (!existing) return c.json({ error: 'Quote not found' }, 404);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE quotes SET deleted_at = ?, status = 'cancelled', updated_at = ? WHERE id = ?`
  )
    .bind(now, now, id)
    .run();
  await logAudit(c.env.DB, c.get('user'), {
    action: 'quote.delete',
    entityType: 'quote',
    entityId: id,
    summary: `Deleted quote #${existing?.number ?? id}`,
  });
  return c.json({ ok: true });
});

quotes.put('/:id/pdf', async (c) => {
  const id = c.req.param('id');
  const qt = await c.env.DB.prepare(
    `SELECT id, number, issue_date, share_token FROM quotes WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string; number: string; issue_date: string; share_token: string }>();
  if (!qt) return c.json({ error: 'Quote not found' }, 404);

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 5 || buf.byteLength > 10 * 1024 * 1024) {
    return c.json({ error: 'Invalid PDF size' }, 400);
  }
  const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
  if (head !== '%PDF-') return c.json({ error: 'File must be a valid PDF' }, 400);

  const year = (qt.issue_date || todayISO()).slice(0, 4);
  const key = `pdfs/quotes/${year}/Q-${sanitizeR2FilePart(qt.number)}.pdf`;
  await c.env.STORAGE.put(key, buf, {
    httpMetadata: {
      contentType: 'application/pdf',
      contentDisposition: `inline; filename="Q-${sanitizeR2FilePart(qt.number)}.pdf"`,
    },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE quotes SET pdf_r2_key = ?, pdf_generated_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(key, now, now, id)
    .run();

  return c.json({
    pdf_r2_key: key,
    pdf_generated_at: now,
    pdf_url: `/p/q/${qt.share_token}/pdf`,
  });
});

quotes.post('/:id/convert', async (c) => {
  const id = c.req.param('id');
  const qt = await c.env.DB.prepare(`SELECT * FROM quotes WHERE id = ?`).bind(id).first<any>();
  if (!qt || qt.deleted_at) return c.json({ error: 'Quote not found' }, 404);
  if (qt.converted_invoice_id) {
    return c.json({ invoiceId: qt.converted_invoice_id, alreadyConverted: true });
  }

  const itemsRes = await c.env.DB.prepare(
    `SELECT * FROM quote_items WHERE quote_id = ? ORDER BY sort_order ASC`
  )
    .bind(id)
    .all<any>();
  const items = itemsRes.results ?? [];

  const issueDate = todayISO();
  const seq = await allocateSequence(c.env.DB, 'invoice', issueDate);
  const invoiceId = generateId();
  const shareToken = generateToken(16);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO invoices
     (id, client_id, quote_id, number, status, issue_date, subtotal_paise, discount_value, is_amount_discount,
      discount_paise, tax_mode, total_paise, deposit_requested_paise, paid_paise, balance_paise,
      public_notes, private_notes, terms, share_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?, 'composition', ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      invoiceId,
      qt.client_id,
      id,
      seq.number,
      issueDate,
      qt.subtotal_paise,
      qt.discount_value,
      qt.is_amount_discount,
      qt.discount_paise,
      qt.total_paise,
      qt.deposit_requested_paise,
      qt.total_paise,
      qt.public_notes,
      qt.private_notes,
      qt.terms,
      shareToken,
      now,
      now
    )
    .run();

  if (items.length > 0) {
    await c.env.DB.batch(
      items.map((it) =>
        c.env.DB.prepare(
          `INSERT INTO invoice_items
           (id, invoice_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, line_total_paise)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          generateId(),
          invoiceId,
          it.product_id || null,
          it.sort_order,
          it.name,
          it.notes || null,
          it.unit_price_paise,
          it.quantity,
          it.tag || null,
          it.line_total_paise
        )
      )
    );
  }

  await c.env.DB.prepare(
    `UPDATE quotes SET status = 'converted', converted_invoice_id = ?, updated_at = ? WHERE id = ?`
  )
    .bind(invoiceId, now, id)
    .run();

  const newClientBalance = await recomputeClientBalance(c.env.DB, qt.client_id);
  await c.env.DB.prepare(
    `INSERT INTO ledger_entries (id, client_id, entity_type, entity_id, adjustment_paise, balance_after_paise, notes, created_at)
     VALUES (?, ?, 'invoice', ?, ?, ?, ?, ?)`
  )
    .bind(
      generateId(),
      qt.client_id,
      invoiceId,
      qt.total_paise,
      newClientBalance,
      `Invoice ${seq.number} (from Quote ${qt.number})`,
      now
    )
    .run();

  return c.json({ invoiceId, number: seq.number }, 201);
});

export default quotes;
