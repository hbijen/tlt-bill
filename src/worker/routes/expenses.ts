import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAuth } from '../middleware/auth';
import { generateId } from '../lib/crypto';
import { todayISO } from '../../shared/format';

const expenses = new Hono<AppEnv>();

expenses.use('*', requireAuth);

const expenseBodySchema = z.object({
  expense_type: z.enum(['ingredient', 'fulfillment', 'operating', 'capital']),
  category: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  vendor_name: z.string().trim().max(120).optional().nullable(),
  amount_paise: z.number().int().positive(),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_mode: z.enum(['upi', 'cash', 'bank_transfer', 'card', 'other']).default('upi'),
  reference: z.string().trim().max(120).optional().nullable(),
  invoice_id: z.string().trim().min(1).optional().nullable(),
  quantity: z.number().positive().optional().nullable(),
  unit: z.string().trim().max(24).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

function sanitizeExt(contentType: string): string {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  return 'jpg';
}

expenses.get('/meta', async (c) => {
  const [vendorsRes, categoriesRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT vendor_name, MAX(expense_date) AS last_date
       FROM expenses
       WHERE deleted_at IS NULL AND vendor_name IS NOT NULL AND vendor_name != ''
       GROUP BY vendor_name
       ORDER BY last_date DESC
       LIMIT 100`
    ).all<{ vendor_name: string }>(),
    c.env.DB.prepare(
      `SELECT DISTINCT category, expense_type
       FROM expenses
       WHERE deleted_at IS NULL
       ORDER BY category ASC`
    ).all<{ category: string; expense_type: string }>(),
  ]);

  return c.json({
    vendors: (vendorsRes.results ?? []).map((v) => v.vendor_name),
    categories: categoriesRes.results ?? [],
  });
});

expenses.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const type = (c.req.query('type') ?? 'all').trim();
  const category = (c.req.query('category') ?? '').trim();
  const from = (c.req.query('from') ?? '').trim();
  const to = (c.req.query('to') ?? '').trim();
  const invoiceId = (c.req.query('invoiceId') ?? '').trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 60)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));

  const baseConds = ['e.deleted_at IS NULL'];
  const baseParams: unknown[] = [];

  if (from) {
    baseConds.push('e.expense_date >= ?');
    baseParams.push(from);
  }
  if (to) {
    baseConds.push('e.expense_date <= ?');
    baseParams.push(to);
  }
  if (invoiceId) {
    baseConds.push('e.invoice_id = ?');
    baseParams.push(invoiceId);
  }
  if (category) {
    baseConds.push('LOWER(e.category) = LOWER(?)');
    baseParams.push(category);
  }
  if (q) {
    baseConds.push(
      `(e.title LIKE ? OR e.vendor_name LIKE ? OR e.category LIKE ? OR e.reference LIKE ? OR e.notes LIKE ?)`
    );
    const like = `%${q}%`;
    baseParams.push(like, like, like, like, like);
  }

  const listConds = [...baseConds];
  const listParams = [...baseParams];
  if (type && type !== 'all') {
    listConds.push('e.expense_type = ?');
    listParams.push(type);
  }

  const baseWhere = baseConds.join(' AND ');
  const listWhere = listConds.join(' AND ');

  const [rowsRes, countRow, summaryRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT e.*,
              i.number AS invoice_number,
              cl.name AS client_name
       FROM expenses e
       LEFT JOIN invoices i ON i.id = e.invoice_id
       LEFT JOIN clients cl ON cl.id = i.client_id
       WHERE ${listWhere}
       ORDER BY e.expense_date DESC, e.created_at DESC
       LIMIT ? OFFSET ?`
    )
      .bind(...listParams, limit, offset)
      .all(),
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM expenses e WHERE ${listWhere}`)
      .bind(...listParams)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN e.expense_type = 'ingredient' THEN e.amount_paise ELSE 0 END), 0) AS ingredient_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'fulfillment' THEN e.amount_paise ELSE 0 END), 0) AS fulfillment_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'operating' THEN e.amount_paise ELSE 0 END), 0) AS operating_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'capital' THEN e.amount_paise ELSE 0 END), 0) AS capital_paise,
         COALESCE(SUM(CASE WHEN LOWER(e.category) = 'electricity' THEN e.amount_paise ELSE 0 END), 0) AS electricity_paise,
         COALESCE(SUM(e.amount_paise), 0) AS total_paise
       FROM expenses e
       WHERE ${baseWhere}`
    )
      .bind(...baseParams)
      .first<{
        ingredient_paise: number;
        fulfillment_paise: number;
        operating_paise: number;
        capital_paise: number;
        electricity_paise: number;
        total_paise: number;
      }>(),
  ]);

  const ingredientPaise = Number(summaryRow?.ingredient_paise ?? 0);
  const fulfillmentPaise = Number(summaryRow?.fulfillment_paise ?? 0);
  const operatingPaise = Number(summaryRow?.operating_paise ?? 0);
  const capitalPaise = Number(summaryRow?.capital_paise ?? 0);
  const electricityPaise = Number(summaryRow?.electricity_paise ?? 0);

  return c.json({
    expenses: rowsRes.results ?? [],
    total: Number(countRow?.cnt ?? 0),
    summary: {
      ingredientPaise,
      fulfillmentPaise,
      operatingPaise,
      capitalPaise,
      electricityPaise,
      operatingTotalPaise: ingredientPaise + fulfillmentPaise + operatingPaise,
      totalPaise: Number(summaryRow?.total_paise ?? 0),
    },
  });
});

expenses.post('/', zValidator('json', expenseBodySchema), async (c) => {
  const data = c.req.valid('json');
  const id = generateId();
  const now = new Date().toISOString();

  const expense = await c.env.DB.prepare(
    `INSERT INTO expenses
     (id, expense_type, category, title, vendor_name, amount_paise, expense_date, payment_mode,
      reference, invoice_id, quantity, unit, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING *`
  )
    .bind(
      id,
      data.expense_type,
      data.category,
      data.title,
      data.vendor_name || null,
      data.amount_paise,
      data.expense_date,
      data.payment_mode,
      data.reference || null,
      data.invoice_id || null,
      data.quantity ?? null,
      data.unit || null,
      data.notes || null,
      now,
      now
    )
    .first();

  return c.json({ expense }, 201);
});

expenses.patch('/:id', zValidator('json', expenseBodySchema.partial()), async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM expenses WHERE id = ? AND deleted_at IS NULL`)
    .bind(id)
    .first();
  if (!existing) return c.json({ error: 'Expense not found' }, 404);

  const data = c.req.valid('json');
  const fields: (keyof typeof data)[] = [
    'expense_type',
    'category',
    'title',
    'vendor_name',
    'amount_paise',
    'expense_date',
    'payment_mode',
    'reference',
    'invoice_id',
    'quantity',
    'unit',
    'notes',
  ];
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const f of fields) {
    if (f in data) {
      sets.push(`${f} = ?`);
      vals.push(data[f] === '' ? null : data[f]);
    }
  }
  sets.push('updated_at = ?');
  vals.push(new Date().toISOString(), id);

  const expense = await c.env.DB.prepare(
    `UPDATE expenses SET ${sets.join(', ')} WHERE id = ? RETURNING *`
  )
    .bind(...vals)
    .first();

  return c.json({ expense });
});

expenses.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  return c.json({ ok: true });
});

expenses.put('/:id/receipt', async (c) => {
  const id = c.req.param('id');
  const exp = await c.env.DB.prepare(
    `SELECT id, expense_date FROM expenses WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string; expense_date: string }>();
  if (!exp) return c.json({ error: 'Expense not found' }, 404);

  const contentType = (c.req.header('content-type') || '').split(';')[0].trim();
  const isAllowed = contentType.startsWith('image/') || contentType === 'application/pdf';
  if (!isAllowed) {
    return c.json({ error: 'Receipt must be an image or PDF' }, 400);
  }

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 5 || buf.byteLength > 8 * 1024 * 1024) {
    return c.json({ error: 'Receipt must be between 5 bytes and 8 MB' }, 400);
  }

  if (contentType === 'application/pdf') {
    const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
    if (head !== '%PDF-') return c.json({ error: 'Invalid PDF file' }, 400);
  }

  const year = (exp.expense_date || todayISO()).slice(0, 4);
  const ext = sanitizeExt(contentType);
  const key = `receipts/expenses/${year}/${id}.${ext}`;

  await c.env.STORAGE.put(key, buf, {
    httpMetadata: {
      contentType,
      contentDisposition: `inline; filename="expense-${id}.${ext}"`,
    },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE expenses SET receipt_r2_key = ?, receipt_content_type = ?, updated_at = ? WHERE id = ?`
  )
    .bind(key, contentType, now, id)
    .run();

  return c.json({
    receipt_r2_key: key,
    receipt_content_type: contentType,
    receipt_url: `/api/expenses/${id}/receipt`,
  });
});

expenses.get('/:id/receipt', async (c) => {
  const id = c.req.param('id');
  const exp = await c.env.DB.prepare(
    `SELECT receipt_r2_key, receipt_content_type FROM expenses WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ receipt_r2_key: string | null; receipt_content_type: string | null }>();
  if (!exp?.receipt_r2_key) return c.text('Receipt not found', 404);

  const obj = await c.env.STORAGE.get(exp.receipt_r2_key);
  if (!obj) return c.text('Receipt file missing in storage', 404);

  const headers = new Headers();
  headers.set('content-type', exp.receipt_content_type || 'application/octet-stream');
  headers.set('content-disposition', 'inline');
  headers.set('cache-control', 'private, max-age=300');
  return new Response(obj.body, { status: 200, headers });
});

export default expenses;
