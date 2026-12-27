import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';
import { generateId } from '../lib/crypto';
import { logAudit } from '../lib/audit';
import { isValidPdf, validateRasterImage } from '../lib/upload';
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
  recurring_id: z.string().trim().min(1).optional().nullable(),
  quantity: z.number().positive().optional().nullable(),
  unit: z.string().trim().max(24).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

const recurringBodySchema = z.object({
  title: z.string().trim().min(1).max(160),
  expense_type: z.enum(['ingredient', 'fulfillment', 'operating', 'capital']).default('operating'),
  category: z.string().trim().min(1).max(80),
  vendor_name: z.string().trim().max(120).optional().nullable(),
  default_amount_paise: z.number().int().positive(),
  payment_mode: z.enum(['upi', 'cash', 'bank_transfer', 'card', 'other']).default('upi'),
  day_of_month: z.number().int().min(1).max(28).default(1),
  notes: z.string().max(1000).optional().nullable(),
});

function sanitizeExt(contentType: string): string {
  if (contentType === 'application/pdf') return 'pdf';
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  return 'jpg';
}

function normalizeUnit(
  quantity: number | null,
  unit: string | null
): { baseQty: number; displayUnit: string } | null {
  if (!quantity || !Number.isFinite(quantity) || quantity <= 0) return null;
  const u = (unit ?? '').trim();
  const low = u.toLowerCase();
  if (low === 'g' || low === 'gm' || low === 'gms' || low === 'gram' || low === 'grams') {
    return { baseQty: quantity / 1000, displayUnit: 'kg' };
  }
  if (low === 'ml') {
    return { baseQty: quantity / 1000, displayUnit: 'L' };
  }
  if (low === 'kg' || low === 'kgs') {
    return { baseQty: quantity, displayUnit: 'kg' };
  }
  if (low === 'l' || low === 'ltr' || low === 'litre' || low === 'liter') {
    return { baseQty: quantity, displayUnit: 'L' };
  }
  return { baseQty: quantity, displayUnit: u || 'unit' };
}

expenses.get('/meta', async (c) => {
  const rowsRes = await c.env.DB.prepare(
    `SELECT expense_type, category, title, vendor_name, unit, amount_paise, quantity, expense_date
     FROM expenses
     WHERE deleted_at IS NULL
     ORDER BY expense_date DESC, created_at DESC
     LIMIT 1000`
  ).all<any>();

  const vendorSet = new Set<string>();
  const catMap = new Map<string, { category: string; expense_type: string }>();
  const ingMap = new Map<
    string,
    {
      title: string;
      category: string;
      unit: string | null;
      vendor_name: string | null;
      last_amount_paise: number;
      last_quantity: number | null;
      last_date: string;
      purchase_count: number;
    }
  >();

  for (const r of rowsRes.results ?? []) {
    const v = typeof r.vendor_name === 'string' ? r.vendor_name.trim() : '';
    if (v && vendorSet.size < 100) {
      vendorSet.add(v);
    }

    const cat = typeof r.category === 'string' ? r.category.trim() : '';
    if (cat) {
      const catKey = `${r.expense_type}::${cat}`;
      if (!catMap.has(catKey)) {
        catMap.set(catKey, { category: cat, expense_type: r.expense_type });
      }
    }

    if (r.expense_type === 'ingredient') {
      const key = String(r.title || '').trim().toLowerCase();
      if (!key) continue;
      const existing = ingMap.get(key);
      if (!existing) {
        ingMap.set(key, {
          title: String(r.title).trim(),
          category: r.category,
          unit: r.unit ?? null,
          vendor_name: r.vendor_name ?? null,
          last_amount_paise: Number(r.amount_paise ?? 0),
          last_quantity: r.quantity !== null ? Number(r.quantity) : null,
          last_date: r.expense_date,
          purchase_count: 1,
        });
      } else {
        existing.purchase_count += 1;
      }
    }
  }

  return c.json({
    vendors: Array.from(vendorSet),
    categories: Array.from(catMap.values()).sort((a, b) => a.category.localeCompare(b.category)),
    ingredients: Array.from(ingMap.values()).slice(0, 150),
  });
});

expenses.get('/ingredient-trends', async (c) => {
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const rowsRes = await c.env.DB.prepare(
    `SELECT id, title, category, vendor_name, amount_paise, quantity, unit, expense_date, created_at
     FROM expenses
     WHERE deleted_at IS NULL AND expense_type = 'ingredient'
     ORDER BY expense_date DESC, created_at DESC
     LIMIT 2000`
  ).all<any>();

  const groups = new Map<
    string,
    {
      name: string;
      category: string;
      displayUnit: string | null;
      purchaseCount: number;
      totalSpentPaise: number;
      latestDate: string;
      lastVendor: string | null;
      lastUnit: string | null;
      lastQty: number | null;
      lastAmountPaise: number;
      unitPrices: { date: string; unitPricePaise: number; displayUnit: string }[];
      history: {
        id: string;
        date: string;
        vendor_name: string | null;
        amount_paise: number;
        quantity: number | null;
        unit: string | null;
        unitPricePaise: number | null;
        displayUnit: string | null;
      }[];
    }
  >();

  for (const r of rowsRes.results ?? []) {
    const rawName = String(r.title || '').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    if (q && !key.includes(q) && !String(r.category || '').toLowerCase().includes(q) && !String(r.vendor_name || '').toLowerCase().includes(q)) {
      continue;
    }

    const amt = Number(r.amount_paise ?? 0);
    const qty = r.quantity !== null && r.quantity !== undefined ? Number(r.quantity) : null;
    const norm = normalizeUnit(qty, r.unit ?? null);
    const unitPricePaise = norm ? Math.round(amt / norm.baseQty) : null;

    let g = groups.get(key);
    if (!g) {
      g = {
        name: rawName,
        category: r.category,
        displayUnit: norm?.displayUnit ?? null,
        purchaseCount: 0,
        totalSpentPaise: 0,
        latestDate: r.expense_date,
        lastVendor: r.vendor_name ?? null,
        lastUnit: r.unit ?? null,
        lastQty: qty,
        lastAmountPaise: amt,
        unitPrices: [],
        history: [],
      };
      groups.set(key, g);
    }

    g.purchaseCount += 1;
    g.totalSpentPaise += amt;
    if (unitPricePaise !== null && norm) {
      if (!g.displayUnit) g.displayUnit = norm.displayUnit;
      if (norm.displayUnit === g.displayUnit) {
        g.unitPrices.push({
          date: r.expense_date,
          unitPricePaise,
          displayUnit: norm.displayUnit,
        });
      }
    }
    if (g.history.length < 10) {
      g.history.push({
        id: r.id,
        date: r.expense_date,
        vendor_name: r.vendor_name ?? null,
        amount_paise: amt,
        quantity: qty,
        unit: r.unit ?? null,
        unitPricePaise,
        displayUnit: norm?.displayUnit ?? null,
      });
    }
  }

  const trends = Array.from(groups.values())
    .sort((a, b) => b.latestDate.localeCompare(a.latestDate))
    .map((g) => {
      const prices = g.unitPrices.map((p) => p.unitPricePaise);
      const latestUnitPricePaise = prices.length > 0 ? prices[0] : null;
      const previousUnitPricePaise = prices.length > 1 ? prices[1] : null;
      const minUnitPricePaise = prices.length > 0 ? Math.min(...prices) : null;
      const maxUnitPricePaise = prices.length > 0 ? Math.max(...prices) : null;
      const changePct =
        latestUnitPricePaise !== null && previousUnitPricePaise !== null && previousUnitPricePaise > 0
          ? Math.round(((latestUnitPricePaise - previousUnitPricePaise) / previousUnitPricePaise) * 1000) / 10
          : null;

      return {
        name: g.name,
        category: g.category,
        displayUnit: g.displayUnit,
        purchaseCount: g.purchaseCount,
        totalSpentPaise: g.totalSpentPaise,
        latestDate: g.latestDate,
        lastVendor: g.lastVendor,
        lastUnit: g.lastUnit,
        lastQty: g.lastQty,
        lastAmountPaise: g.lastAmountPaise,
        latestUnitPricePaise,
        previousUnitPricePaise,
        minUnitPricePaise,
        maxUnitPricePaise,
        changePct,
        history: g.history,
      };
    });

  return c.json({ trends });
});

expenses.get('/recurring', async (c) => {
  const monthPrefix = todayISO().slice(0, 7);
  const [templatesRes, loggedRes] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT * FROM recurring_expenses WHERE is_active = 1 ORDER BY day_of_month ASC, LOWER(title) ASC`
    ),
    c.env.DB.prepare(
      `SELECT id, recurring_id, amount_paise, expense_date
       FROM expenses
       WHERE deleted_at IS NULL AND recurring_id IS NOT NULL AND substr(expense_date, 1, 7) = ?`
    ).bind(monthPrefix),
  ]);

  const loggedMap = new Map<string, { id: string; amount_paise: number; expense_date: string }>();
  for (const l of loggedRes.results ?? []) {
    if (l.recurring_id && !loggedMap.has(l.recurring_id)) {
      loggedMap.set(l.recurring_id, {
        id: l.id,
        amount_paise: Number(l.amount_paise ?? 0),
        expense_date: l.expense_date,
      });
    }
  }

  const recurring = (templatesRes.results ?? []).map((t: any) => {
    const logged = loggedMap.get(t.id);
    return {
      ...t,
      loggedThisMonth: Boolean(logged),
      thisMonthExpenseId: logged?.id ?? null,
      thisMonthAmountPaise: logged?.amount_paise ?? null,
      thisMonthDate: logged?.expense_date ?? null,
    };
  });

  return c.json({ month: monthPrefix, recurring });
});

expenses.post('/recurring', requireAdminOrSuperadmin, zValidator('json', recurringBodySchema), async (c) => {
  const data = c.req.valid('json');
  const id = generateId();
  const now = new Date().toISOString();
  const item = await c.env.DB.prepare(
    `INSERT INTO recurring_expenses
     (id, title, expense_type, category, vendor_name, default_amount_paise, payment_mode, day_of_month, notes, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
     RETURNING *`
  )
    .bind(
      id,
      data.title,
      data.expense_type,
      data.category,
      data.vendor_name || null,
      data.default_amount_paise,
      data.payment_mode,
      data.day_of_month,
      data.notes || null,
      now,
      now
    )
    .first();

  await logAudit(c.env.DB, c.get('user'), {
    action: 'recurring_expense.create',
    entityType: 'expense',
    entityId: id,
    summary: `Added monthly fixed bill "${data.title}" (₹${(data.default_amount_paise / 100).toFixed(2)})`,
  });

  return c.json({ recurring: item }, 201);
});

expenses.delete('/recurring/:id', requireAdminOrSuperadmin, async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT title FROM recurring_expenses WHERE id = ?`)
    .bind(id)
    .first<{ title: string }>();
  await c.env.DB.prepare(`UPDATE recurring_expenses SET is_active = 0, updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), id)
    .run();
  await logAudit(c.env.DB, c.get('user'), {
    action: 'recurring_expense.delete',
    entityType: 'expense',
    entityId: id,
    summary: `Removed monthly fixed bill "${row?.title ?? id}"`,
  });
  return c.json({ ok: true });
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

  const hasTypeFilter = Boolean(type && type !== 'all');
  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `SELECT e.id, e.expense_type, e.category, e.title, e.vendor_name, e.amount_paise,
              e.expense_date, e.payment_mode, e.reference, e.invoice_id, e.recurring_id,
              e.quantity, e.unit, e.notes, e.receipt_r2_key, e.receipt_content_type,
              e.created_by_label,
              i.number AS invoice_number,
              cl.name AS client_name
       FROM expenses e
       LEFT JOIN invoices i ON i.id = e.invoice_id
       LEFT JOIN clients cl ON cl.id = i.client_id
       WHERE ${listWhere}
       ORDER BY e.expense_date DESC, e.created_at DESC
       LIMIT ? OFFSET ?`
    ).bind(...listParams, limit, offset),
    c.env.DB.prepare(
      `SELECT
         COUNT(*) AS total_cnt,
         COALESCE(SUM(CASE WHEN e.expense_type = 'ingredient' THEN e.amount_paise ELSE 0 END), 0) AS ingredient_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'fulfillment' THEN e.amount_paise ELSE 0 END), 0) AS fulfillment_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'operating' THEN e.amount_paise ELSE 0 END), 0) AS operating_paise,
         COALESCE(SUM(CASE WHEN e.expense_type = 'capital' THEN e.amount_paise ELSE 0 END), 0) AS capital_paise,
         COALESCE(SUM(CASE WHEN LOWER(e.category) = 'electricity' THEN e.amount_paise ELSE 0 END), 0) AS electricity_paise,
         COALESCE(SUM(e.amount_paise), 0) AS total_paise
       FROM expenses e
       WHERE ${baseWhere}`
    ).bind(...baseParams),
  ];

  if (hasTypeFilter) {
    stmts.push(
      c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM expenses e WHERE ${listWhere}`).bind(
        ...listParams
      )
    );
  }

  const batchRes = await c.env.DB.batch(stmts);
  const rowsRes = batchRes[0];
  const summaryRow = (batchRes[1]?.results?.[0] as {
    total_cnt: number;
    ingredient_paise: number;
    fulfillment_paise: number;
    operating_paise: number;
    capital_paise: number;
    electricity_paise: number;
    total_paise: number;
  } | undefined) ?? null;
  const totalCount = hasTypeFilter
    ? Number((batchRes[2]?.results?.[0] as { cnt: number } | undefined)?.cnt ?? 0)
    : Number(summaryRow?.total_cnt ?? 0);

  const ingredientPaise = Number(summaryRow?.ingredient_paise ?? 0);
  const fulfillmentPaise = Number(summaryRow?.fulfillment_paise ?? 0);
  const operatingPaise = Number(summaryRow?.operating_paise ?? 0);
  const capitalPaise = Number(summaryRow?.capital_paise ?? 0);
  const electricityPaise = Number(summaryRow?.electricity_paise ?? 0);

  return c.json({
    expenses: rowsRes?.results ?? [],
    total: totalCount,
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
  const actor = c.get('user');

  const expense = await c.env.DB.prepare(
    `INSERT INTO expenses
     (id, expense_type, category, title, vendor_name, amount_paise, expense_date, payment_mode,
      reference, invoice_id, recurring_id, quantity, unit, notes, created_by_id, created_by_label, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      data.recurring_id || null,
      data.quantity ?? null,
      data.unit || null,
      data.notes || null,
      actor.id,
      actor.label,
      now,
      now
    )
    .first();

  await logAudit(c.env.DB, actor, {
    action: 'expense.create',
    entityType: 'expense',
    entityId: id,
    summary: `Logged ${data.expense_type} "${data.title}" (₹${(data.amount_paise / 100).toFixed(2)})`,
  });

  return c.json({ expense }, 201);
});

expenses.patch('/:id', zValidator('json', expenseBodySchema.partial()), async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user');
  const existing = await c.env.DB.prepare(
    `SELECT id, title, created_by_id FROM expenses WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string; title: string; created_by_id: string | null }>();
  if (!existing) return c.json({ error: 'Expense not found' }, 404);
  if (actor.role === 'staff' && existing.created_by_id !== actor.id) {
    return c.json({ error: 'Staff can only edit expenses they logged' }, 403);
  }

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
    'recurring_id',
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

  await logAudit(c.env.DB, c.get('user'), {
    action: 'expense.update',
    entityType: 'expense',
    entityId: id,
    summary: `Updated expense "${data.title ?? existing.title}"`,
  });

  return c.json({ expense });
});

expenses.delete('/:id', requireAdminOrSuperadmin, async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT title FROM expenses WHERE id = ?`)
    .bind(id)
    .first<{ title: string }>();
  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  await logAudit(c.env.DB, c.get('user'), {
    action: 'expense.delete',
    entityType: 'expense',
    entityId: id,
    summary: `Deleted expense "${row?.title ?? id}"`,
  });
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

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 5 || buf.byteLength > 8 * 1024 * 1024) {
    return c.json({ error: 'Receipt must be between 5 bytes and 8 MB' }, 400);
  }

  let detectedContentType: string;
  let ext: string;
  if (isValidPdf(buf)) {
    detectedContentType = 'application/pdf';
    ext = 'pdf';
  } else {
    const img = validateRasterImage(buf);
    if (!img) {
      return c.json({ error: 'Receipt must be a valid PNG, JPEG, WebP image or PDF' }, 400);
    }
    detectedContentType = img.contentType;
    ext = img.ext;
  }

  const year = (exp.expense_date || todayISO()).slice(0, 4);
  const key = `receipts/expenses/${year}/${id}.${ext}`;

  await c.env.STORAGE.put(key, buf, {
    httpMetadata: {
      contentType: detectedContentType,
      contentDisposition: `inline; filename="expense-${id}.${ext}"`,
    },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE expenses SET receipt_r2_key = ?, receipt_content_type = ?, updated_at = ? WHERE id = ?`
  )
    .bind(key, detectedContentType, now, id)
    .run();

  return c.json({
    receipt_r2_key: key,
    receipt_content_type: detectedContentType,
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

  const mime = exp.receipt_content_type || 'application/octet-stream';
  const headers = new Headers();
  headers.set('content-type', mime);
  headers.set('content-disposition', 'inline');
  headers.set('x-content-type-options', 'nosniff');
  headers.set(
    'content-security-policy',
    mime === 'application/pdf'
      ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
      : "default-src 'none'; sandbox"
  );
  headers.set('cache-control', 'private, max-age=300');
  return new Response(obj.body, { status: 200, headers });
});

export default expenses;
