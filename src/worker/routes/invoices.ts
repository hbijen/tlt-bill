import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAuth } from '../middleware/auth';
import { generateId, generateToken } from '../lib/crypto';
import { allocateSequence } from '../lib/numbering';
import { recomputeClientBalance, recomputeInvoiceBalances } from '../lib/balances';
import { computeDiscountPaise, todayISO } from '../../shared/format';

const invoices = new Hono<AppEnv>();

invoices.use('*', requireAuth);

const itemSchema = z.object({
  product_id: z.string().optional().nullable(),
  name: z.string().trim().min(1).max(200),
  notes: z.string().max(1000).optional().nullable(),
  unit_price_paise: z.number().int().min(0),
  quantity: z.number().positive(),
  tag: z.string().trim().max(60).optional().nullable(),
  hsn_code: z.string().trim().max(20).optional().nullable(),
  tax_rate_bps: z.number().int().min(0).max(5000).default(0),
});

const invoiceBodySchema = z.object({
  client_id: z.string().min(1),
  number: z.string().trim().max(60).optional(),
  status: z.enum(['draft', 'sent', 'partial', 'paid', 'cancelled']).optional(),
  issue_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  discount_value: z.number().min(0).default(0),
  is_amount_discount: z.boolean().default(true),
  deposit_requested_paise: z.number().int().min(0).default(0),
  tag: z.string().trim().max(80).optional().nullable(),
  event_name: z.string().trim().max(120).optional().nullable(),
  public_notes: z.string().max(2000).optional().nullable(),
  private_notes: z.string().max(2000).optional().nullable(),
  terms: z.string().max(2000).optional().nullable(),
  items: z.array(itemSchema).min(1, 'At least one item is required'),
});

function computeTotals(
  items: z.infer<typeof itemSchema>[],
  discountValue: number,
  isAmountDiscount: boolean
) {
  const normalized = items.map((it, idx) => {
    const lineTotal = Math.round(it.unit_price_paise * it.quantity);
    return {
      ...it,
      sort_order: idx,
      line_total_paise: lineTotal,
    };
  });
  const subtotalPaise = normalized.reduce((sum, it) => sum + it.line_total_paise, 0);
  const discountPaise = computeDiscountPaise(subtotalPaise, discountValue, isAmountDiscount);
  const totalPaise = Math.max(0, subtotalPaise - discountPaise);
  return { normalized, subtotalPaise, discountPaise, totalPaise };
}

function sanitizeR2FilePart(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_');
}

invoices.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const status = (c.req.query('status') ?? '').trim();
  const includeDeleted = c.req.query('includeDeleted') === 'true';
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 40)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (!includeDeleted) conditions.push('i.deleted_at IS NULL');
  if (status === 'unpaid') {
    conditions.push(`i.status IN ('sent', 'partial') AND i.balance_paise > 0`);
  } else if (status && status !== 'all') {
    conditions.push('i.status = ?');
    params.push(status);
  }
  if (q) {
    conditions.push(
      `(i.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR i.event_name LIKE ? OR i.tag LIKE ?)`
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const where = conditions.length > 0 ? conditions.join(' AND ') : '1=1';

  const [rows, totalRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT i.*, c.name AS client_name, c.phone AS client_phone
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE ${where}
       ORDER BY i.issue_date DESC, i.created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE ${where}`
    )
      .bind(...params)
      .first<{ cnt: number }>(),
  ]);

  return c.json({
    invoices: rows.results ?? [],
    total: Number(totalRow?.cnt ?? 0),
  });
});

invoices.post('/', zValidator('json', invoiceBodySchema), async (c) => {
  const data = c.req.valid('json');
  const issueDate = data.issue_date || todayISO();
  const number =
    data.number && data.number.length > 0
      ? data.number
      : (await allocateSequence(c.env.DB, 'invoice', issueDate)).number;

  const { normalized, subtotalPaise, discountPaise, totalPaise } = computeTotals(
    data.items,
    data.discount_value,
    data.is_amount_discount
  );

  const id = generateId();
  const shareToken = generateToken(16);
  const now = new Date().toISOString();
  const status = data.status === 'draft' ? 'draft' : 'sent';
  const balancePaise = totalPaise;

  await c.env.DB.prepare(
    `INSERT INTO invoices
     (id, client_id, number, status, issue_date, due_date, subtotal_paise, discount_value, is_amount_discount,
      discount_paise, tax_mode, total_paise, deposit_requested_paise, paid_paise, balance_paise,
      tag, event_name, public_notes, private_notes, terms, share_token, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'composition', ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      data.client_id,
      number,
      status,
      issueDate,
      data.due_date || null,
      subtotalPaise,
      data.discount_value,
      data.is_amount_discount ? 1 : 0,
      discountPaise,
      totalPaise,
      data.deposit_requested_paise,
      balancePaise,
      data.tag || null,
      data.event_name || null,
      data.public_notes || null,
      data.private_notes || null,
      data.terms || null,
      shareToken,
      now,
      now
    )
    .run();

  const itemStmts = normalized.map((it) =>
    c.env.DB.prepare(
      `INSERT INTO invoice_items
       (id, invoice_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, hsn_code, tax_rate_bps, line_total_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      it.hsn_code || null,
      it.tax_rate_bps ?? 0,
      it.line_total_paise
    )
  );
  await c.env.DB.batch(itemStmts);

  if (status !== 'draft') {
    const newClientBalance = await recomputeClientBalance(c.env.DB, data.client_id);
    await c.env.DB.prepare(
      `INSERT INTO ledger_entries (id, client_id, entity_type, entity_id, adjustment_paise, balance_after_paise, notes, created_at)
       VALUES (?, ?, 'invoice', ?, ?, ?, ?, ?)`
    )
      .bind(generateId(), data.client_id, id, totalPaise, newClientBalance, `Invoice ${number}`, now)
      .run();
  }

  const invoice = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`).bind(id).first();
  return c.json({ invoice, id }, 201);
});

invoices.get('/:id', async (c) => {
  const id = c.req.param('id');
  const invoice = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`).bind(id).first<any>();
  if (!invoice) {
    return c.json({ error: 'Invoice not found' }, 404);
  }
  const [items, client, contacts, payments, quote, linkedExpenses] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC`)
      .bind(id)
      .all(),
    c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(invoice.client_id).first(),
    c.env.DB.prepare(
      `SELECT * FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC, created_at ASC`
    )
      .bind(invoice.client_id)
      .all(),
    c.env.DB.prepare(
      `SELECT p.*, pa.amount_paise AS allocated_paise
       FROM payment_allocations pa
       JOIN payments p ON p.id = pa.payment_id
       WHERE pa.invoice_id = ? AND pa.deleted_at IS NULL AND p.deleted_at IS NULL
       ORDER BY p.payment_date DESC, p.created_at DESC`
    )
      .bind(id)
      .all(),
    invoice.quote_id
      ? c.env.DB.prepare(`SELECT id, number, issue_date FROM quotes WHERE id = ?`)
          .bind(invoice.quote_id)
          .first()
      : Promise.resolve(null),
    c.env.DB.prepare(
      `SELECT * FROM expenses WHERE invoice_id = ? AND deleted_at IS NULL ORDER BY expense_date DESC, created_at DESC`
    )
      .bind(id)
      .all<any>(),
  ]);

  const expensesList = linkedExpenses.results ?? [];
  const fulfillmentCostPaise = expensesList.reduce(
    (sum: number, e: any) => sum + Number(e.amount_paise ?? 0),
    0
  );

  return c.json({
    invoice,
    items: items.results ?? [],
    client,
    contacts: contacts.results ?? [],
    payments: payments.results ?? [],
    quote,
    expenses: expensesList,
    fulfillment_cost_paise: fulfillmentCostPaise,
  });
});

invoices.patch('/:id', zValidator('json', invoiceBodySchema.partial()), async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`)
    .bind(id)
    .first<any>();
  if (!existing) return c.json({ error: 'Invoice not found' }, 404);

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

    await c.env.DB.prepare(`DELETE FROM invoice_items WHERE invoice_id = ?`).bind(id).run();
    const itemStmts = computed.normalized.map((it) =>
      c.env.DB.prepare(
        `INSERT INTO invoice_items
         (id, invoice_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, hsn_code, tax_rate_bps, line_total_paise)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        it.hsn_code || null,
        it.tax_rate_bps ?? 0,
        it.line_total_paise
      )
    );
    await c.env.DB.batch(itemStmts);
  } else if (data.discount_value !== undefined || data.is_amount_discount !== undefined) {
    discountPaise = computeDiscountPaise(subtotalPaise, discountValue, isAmountDiscount);
    totalPaise = Math.max(0, subtotalPaise - discountPaise);
  }

  const nextStatus = data.status ?? existing.status;
  const nextClientId = data.client_id ?? existing.client_id;

  await c.env.DB.prepare(
    `UPDATE invoices
     SET client_id = ?,
         number = ?,
         status = ?,
         issue_date = ?,
         due_date = ?,
         subtotal_paise = ?,
         discount_value = ?,
         is_amount_discount = ?,
         discount_paise = ?,
         total_paise = ?,
         deposit_requested_paise = ?,
         tag = ?,
         event_name = ?,
         public_notes = ?,
         private_notes = ?,
         terms = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextClientId,
      data.number ?? existing.number,
      nextStatus,
      data.issue_date ?? existing.issue_date,
      data.due_date !== undefined ? data.due_date : existing.due_date,
      subtotalPaise,
      discountValue,
      isAmountDiscount ? 1 : 0,
      discountPaise,
      totalPaise,
      data.deposit_requested_paise ?? existing.deposit_requested_paise,
      data.tag !== undefined ? data.tag : existing.tag,
      data.event_name !== undefined ? data.event_name : existing.event_name,
      data.public_notes !== undefined ? data.public_notes : existing.public_notes,
      data.private_notes !== undefined ? data.private_notes : existing.private_notes,
      data.terms !== undefined ? data.terms : existing.terms,
      now,
      id
    )
    .run();

  await recomputeInvoiceBalances(c.env.DB, [id]);
  await recomputeClientBalance(c.env.DB, nextClientId);
  if (nextClientId !== existing.client_id) {
    await recomputeClientBalance(c.env.DB, existing.client_id);
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`).bind(id).first();
  return c.json({ invoice: updated });
});

invoices.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id, client_id FROM invoices WHERE id = ?`)
    .bind(id)
    .first<{ id: string; client_id: string }>();
  if (!existing) return c.json({ error: 'Invoice not found' }, 404);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE invoices SET deleted_at = ?, status = 'cancelled', updated_at = ? WHERE id = ?`
  )
    .bind(now, now, id)
    .run();
  await recomputeClientBalance(c.env.DB, existing.client_id);
  return c.json({ ok: true });
});

invoices.put('/:id/pdf', async (c) => {
  const id = c.req.param('id');
  const inv = await c.env.DB.prepare(
    `SELECT id, number, issue_date, share_token FROM invoices WHERE id = ?`
  )
    .bind(id)
    .first<{ id: string; number: string; issue_date: string; share_token: string }>();
  if (!inv) return c.json({ error: 'Invoice not found' }, 404);

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 5 || buf.byteLength > 10 * 1024 * 1024) {
    return c.json({ error: 'Invalid PDF size' }, 400);
  }
  const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
  if (head !== '%PDF-') {
    return c.json({ error: 'File must be a valid PDF' }, 400);
  }

  const year = (inv.issue_date || todayISO()).slice(0, 4);
  const key = `pdfs/invoices/${year}/${sanitizeR2FilePart(inv.number)}.pdf`;
  await c.env.STORAGE.put(key, buf, {
    httpMetadata: {
      contentType: 'application/pdf',
      contentDisposition: `inline; filename="${sanitizeR2FilePart(inv.number)}.pdf"`,
    },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE invoices SET pdf_r2_key = ?, pdf_generated_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(key, now, now, id)
    .run();

  return c.json({
    pdf_r2_key: key,
    pdf_generated_at: now,
    pdf_url: `/p/i/${inv.share_token}/pdf`,
  });
});

invoices.post(
  '/:id/payments',
  zValidator(
    'json',
    z.object({
      amount_paise: z.number().int().positive(),
      payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      mode: z.enum(['upi', 'cash', 'bank_transfer', 'card', 'other']).default('upi'),
      reference: z.string().trim().max(120).optional().nullable(),
      notes: z.string().max(1000).optional().nullable(),
    })
  ),
  async (c) => {
    const id = c.req.param('id');
    const inv = await c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`)
      .bind(id)
      .first<any>();
    if (!inv || inv.deleted_at) {
      return c.json({ error: 'Invoice not found' }, 404);
    }

    const data = c.req.valid('json');
    const paymentDate = data.payment_date || todayISO();
    const seq = await allocateSequence(c.env.DB, 'payment', paymentDate);
    const paymentId = generateId();
    const allocId = generateId();
    const shareToken = generateToken(16);
    const now = new Date().toISOString();
    const appliedPaise = Math.min(data.amount_paise, Math.max(0, inv.balance_paise || inv.total_paise));

    await c.env.DB.prepare(
      `INSERT INTO payments
       (id, client_id, number, amount_paise, applied_paise, payment_date, mode, reference, notes, share_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        paymentId,
        inv.client_id,
        seq.number,
        data.amount_paise,
        appliedPaise,
        paymentDate,
        data.mode,
        data.reference || null,
        data.notes || null,
        shareToken,
        now,
        now
      )
      .run();

    await c.env.DB.prepare(
      `INSERT INTO payment_allocations (id, payment_id, invoice_id, amount_paise, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(allocId, paymentId, id, data.amount_paise, now)
      .run();

    // Ensure invoice leaves draft when paid
    if (inv.status === 'draft') {
      await c.env.DB.prepare(`UPDATE invoices SET status = 'sent' WHERE id = ?`).bind(id).run();
    }

    await recomputeInvoiceBalances(c.env.DB, [id]);
    const newClientBalance = await recomputeClientBalance(c.env.DB, inv.client_id);

    await c.env.DB.prepare(
      `INSERT INTO ledger_entries (id, client_id, entity_type, entity_id, adjustment_paise, balance_after_paise, notes, created_at)
       VALUES (?, ?, 'payment', ?, ?, ?, ?, ?)`
    )
      .bind(
        generateId(),
        inv.client_id,
        paymentId,
        -data.amount_paise,
        newClientBalance,
        `Payment ${seq.number} for ${inv.number}`,
        now
      )
      .run();

    const [payment, updatedInvoice, client] = await Promise.all([
      c.env.DB.prepare(`SELECT * FROM payments WHERE id = ?`).bind(paymentId).first(),
      c.env.DB.prepare(`SELECT * FROM invoices WHERE id = ?`).bind(id).first(),
      c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(inv.client_id).first(),
    ]);

    return c.json({ payment, invoice: updatedInvoice, client }, 201);
  }
);

export default invoices;
