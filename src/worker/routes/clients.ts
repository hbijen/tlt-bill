import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { AppEnv } from '../types';
import { requireAuth } from '../middleware/auth';
import { generateId } from '../lib/crypto';
import { allocateSequence } from '../lib/numbering';

const clients = new Hono<AppEnv>();

clients.use('*', requireAuth);

clients.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));

  const params: unknown[] = [];
  let where = 'c.deleted_at IS NULL';
  if (q) {
    where += ` AND (c.name LIKE ? OR c.phone LIKE ? OR c.number LIKE ? OR c.email LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const [rows, totalRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM invoices i WHERE i.client_id = c.id AND i.deleted_at IS NULL) AS invoice_count
       FROM clients c
       WHERE ${where}
       ORDER BY c.updated_at DESC, c.name ASC
       LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all(),
    c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM clients c WHERE ${where}`)
      .bind(...params)
      .first<{ cnt: number }>(),
  ]);

  return c.json({
    clients: rows.results ?? [],
    total: Number(totalRow?.cnt ?? 0),
  });
});

const contactSchema = z.object({
  id: z.string().optional(),
  first_name: z.string().trim().max(100).optional().nullable(),
  last_name: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  is_primary: z.boolean().optional(),
});

const clientCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  address1: z.string().trim().max(240).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  postal_code: z.string().trim().max(20).optional().nullable(),
  gstin: z.string().trim().max(32).optional().nullable(),
  private_notes: z.string().max(1000).optional().nullable(),
  contacts: z.array(contactSchema).optional(),
});

clients.post('/', zValidator('json', clientCreateSchema), async (c) => {
  const data = c.req.valid('json');
  const id = generateId();
  const now = new Date().toISOString();
  const seq = await allocateSequence(c.env.DB, 'client');

  await c.env.DB.prepare(
    `INSERT INTO clients
     (id, number, name, phone, email, address1, city, state, postal_code, gstin, private_notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      seq.number,
      data.name,
      data.phone || null,
      data.email || null,
      data.address1 || null,
      data.city || null,
      data.state || null,
      data.postal_code || null,
      data.gstin || null,
      data.private_notes || null,
      now,
      now
    )
    .run();

  const contactsToInsert =
    data.contacts && data.contacts.length > 0
      ? data.contacts
      : [
          {
            first_name: data.name,
            last_name: null,
            phone: data.phone || null,
            email: data.email || null,
            is_primary: true,
          },
        ];

  for (const ct of contactsToInsert) {
    await c.env.DB.prepare(
      `INSERT INTO client_contacts (id, client_id, first_name, last_name, phone, email, is_primary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        generateId(),
        id,
        ct.first_name || null,
        ct.last_name || null,
        ct.phone || null,
        ct.email || null,
        ct.is_primary ? 1 : 0,
        now,
        now
      )
      .run();
  }

  const client = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(id).first();
  return c.json({ client }, 201);
});

clients.get('/:id', async (c) => {
  const id = c.req.param('id');
  const client = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(id).first();
  if (!client) {
    return c.json({ error: 'Client not found' }, 404);
  }

  const [contacts, invoices, quotes, payments, ledger] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC, created_at ASC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT id, number, status, issue_date, total_paise, paid_paise, balance_paise, event_name, tag, share_token, pdf_r2_key
       FROM invoices WHERE client_id = ? AND deleted_at IS NULL ORDER BY issue_date DESC, created_at DESC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT id, number, status, issue_date, total_paise, deposit_requested_paise, converted_invoice_id, share_token, pdf_r2_key
       FROM quotes WHERE client_id = ? AND deleted_at IS NULL ORDER BY issue_date DESC, created_at DESC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT p.id, p.number, p.amount_paise, p.payment_date, p.mode, p.reference, p.share_token, p.receipt_r2_key,
              (SELECT GROUP_CONCAT(i.number, ', ')
               FROM payment_allocations pa
               JOIN invoices i ON i.id = pa.invoice_id
               WHERE pa.payment_id = p.id AND pa.deleted_at IS NULL) AS invoice_numbers
       FROM payments p
       WHERE p.client_id = ? AND p.deleted_at IS NULL
       ORDER BY p.payment_date DESC, p.created_at DESC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT * FROM ledger_entries WHERE client_id = ? ORDER BY created_at DESC LIMIT 100`
    )
      .bind(id)
      .all(),
  ]);

  return c.json({
    client,
    contacts: contacts.results ?? [],
    invoices: invoices.results ?? [],
    quotes: quotes.results ?? [],
    payments: payments.results ?? [],
    ledger: ledger.results ?? [],
  });
});

clients.patch('/:id', zValidator('json', clientCreateSchema.partial()), async (c) => {
  const id = c.req.param('id');
  const data = c.req.valid('json');
  const exists = await c.env.DB.prepare(`SELECT id FROM clients WHERE id = ?`).bind(id).first();
  if (!exists) return c.json({ error: 'Client not found' }, 404);

  const fields: (keyof typeof data)[] = [
    'name',
    'phone',
    'email',
    'address1',
    'city',
    'state',
    'postal_code',
    'gstin',
    'private_notes',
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
  const now = new Date().toISOString();
  vals.push(now, id);

  const client = await c.env.DB.prepare(
    `UPDATE clients SET ${sets.join(', ')} WHERE id = ? RETURNING *`
  )
    .bind(...vals)
    .first();

  if (data.contacts) {
    await c.env.DB.prepare(`DELETE FROM client_contacts WHERE client_id = ?`).bind(id).run();
    for (const ct of data.contacts) {
      await c.env.DB.prepare(
        `INSERT INTO client_contacts (id, client_id, first_name, last_name, phone, email, is_primary, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          ct.id || generateId(),
          id,
          ct.first_name || null,
          ct.last_name || null,
          ct.phone || null,
          ct.email || null,
          ct.is_primary ? 1 : 0,
          now,
          now
        )
        .run();
    }
  }

  return c.json({ client });
});

clients.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE clients SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  return c.json({ ok: true });
});

export default clients;
