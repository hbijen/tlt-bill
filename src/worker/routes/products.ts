import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { generateId } from '../lib/crypto';

const products = new Hono<AppEnv>();

products.use('*', requireAuth);

products.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const tag = (c.req.query('tag') ?? '').trim();
  const params: unknown[] = [];
  let where = 'deleted_at IS NULL';
  if (q) {
    where += ` AND (name LIKE ? OR notes LIKE ? OR tag LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (tag) {
    where += ` AND LOWER(tag) = LOWER(?)`;
    params.push(tag);
  }

  if (!q && !tag) {
    const res = await c.env.DB.prepare(
      `SELECT id, name, notes, price_paise, default_qty, tag, hsn_code
       FROM products WHERE ${where} ORDER BY name ASC`
    )
      .bind(...params)
      .all<{ id: string; name: string; notes: string | null; price_paise: number; default_qty: number; tag: string | null; hsn_code: string | null }>();
    const list = res.results ?? [];
    const tagSet = new Set<string>();
    for (const p of list) {
      if (p.tag && p.tag.trim()) tagSet.add(p.tag.trim());
    }
    const sortedTags = Array.from(tagSet).sort((a, b) => a.localeCompare(b));
    return c.json({ products: list, tags: sortedTags });
  }

  const [rows, tagsRes] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT id, name, notes, price_paise, default_qty, tag, hsn_code
       FROM products WHERE ${where} ORDER BY name ASC`
    ).bind(...params),
    c.env.DB.prepare(
      `SELECT DISTINCT tag FROM products WHERE deleted_at IS NULL AND tag IS NOT NULL AND tag != '' ORDER BY tag ASC`
    ),
  ]);

  return c.json({
    products: rows?.results ?? [],
    tags: ((tagsRes?.results ?? []) as { tag: string }[]).map((t) => t.tag),
  });
});

const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  notes: z.string().max(1000).optional().nullable(),
  price_paise: z.number().int().min(0),
  default_qty: z.number().positive().default(1),
  tag: z.string().trim().max(60).optional().nullable(),
  hsn_code: z.string().trim().max(20).optional().nullable(),
});

products.post('/', zValidator('json', productSchema), async (c) => {
  const data = c.req.valid('json');
  const id = generateId();
  const now = new Date().toISOString();
  const product = await c.env.DB.prepare(
    `INSERT INTO products (id, name, notes, price_paise, default_qty, tag, hsn_code, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING *`
  )
    .bind(
      id,
      data.name,
      data.notes || null,
      data.price_paise,
      data.default_qty,
      data.tag || null,
      data.hsn_code || null,
      now,
      now
    )
    .first();

  return c.json({ product }, 201);
});

products.patch('/:id', zValidator('json', productSchema.partial()), async (c) => {
  const id = c.req.param('id');
  const data = c.req.valid('json');
  const exists = await c.env.DB.prepare(
    `SELECT id FROM products WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first();
  if (!exists) return c.json({ error: 'Product not found' }, 404);

  const fields: (keyof typeof data)[] = [
    'name',
    'notes',
    'price_paise',
    'default_qty',
    'tag',
    'hsn_code',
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

  const product = await c.env.DB.prepare(
    `UPDATE products SET ${sets.join(', ')} WHERE id = ? RETURNING *`
  )
    .bind(...vals)
    .first();

  return c.json({ product });
});

products.delete('/:id', requireAdminOrSuperadmin, async (c) => {
  const id = c.req.param('id');
  const now = new Date().toISOString();
  const row = await c.env.DB.prepare(
    `SELECT name FROM products WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ name: string }>();
  if (!row) return c.json({ error: 'Product not found' }, 404);
  await c.env.DB.prepare(`UPDATE products SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  await logAudit(c.env.DB, c.get('user'), {
    action: 'product.delete',
    entityType: 'product',
    entityId: id,
    summary: `Deleted menu item ${row?.name ?? id}`,
  });
  return c.json({ ok: true });
});

export default products;
