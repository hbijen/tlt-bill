import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';
import { logAudit } from '../lib/audit';
import { recomputeClientBalance, recomputeInvoiceBalances } from '../lib/balances';
import { todayISO } from '../../shared/format';

const payments = new Hono<AppEnv>();

payments.use('*', requireAuth);

function sanitizeR2FilePart(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_');
}

payments.get('/', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const mode = (c.req.query('mode') ?? '').trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));

  const conditions = ['p.deleted_at IS NULL'];
  const params: unknown[] = [];
  if (mode && mode !== 'all') {
    conditions.push('p.mode = ?');
    params.push(mode);
  }
  if (q) {
    conditions.push(`(p.number LIKE ? OR c.name LIKE ? OR c.phone LIKE ? OR p.reference LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = conditions.join(' AND ');

  const [rows, totalRes] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT p.id, p.client_id, p.number, p.amount_paise, p.payment_date, p.mode, p.reference,
              p.share_token, p.receipt_r2_key,
              c.name AS client_name,
              c.phone AS client_phone,
              (SELECT GROUP_CONCAT(i.number, ', ')
               FROM payment_allocations pa
               JOIN invoices i ON i.id = pa.invoice_id
               WHERE pa.payment_id = p.id AND pa.deleted_at IS NULL) AS invoice_numbers
       FROM payments p
       JOIN clients c ON c.id = p.client_id
       WHERE ${where}
       ORDER BY p.payment_date DESC, p.created_at DESC
       LIMIT ? OFFSET ?`
    ).bind(...params, limit, offset),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM payments p JOIN clients c ON c.id = p.client_id WHERE ${where}`
    ).bind(...params),
  ]);

  const totalRow = totalRes?.results?.[0] as { cnt: number } | undefined;
  return c.json({
    payments: rows?.results ?? [],
    total: Number(totalRow?.cnt ?? 0),
  });
});

payments.get('/:id', async (c) => {
  const id = c.req.param('id');
  const payment = await c.env.DB.prepare(
    `SELECT * FROM payments WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<any>();
  if (!payment) return c.json({ error: 'Payment not found' }, 404);

  const [clientRes, allocationsRes] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`).bind(payment.client_id),
    c.env.DB.prepare(
      `SELECT pa.id, pa.amount_paise AS allocated_paise,
              i.id AS invoice_id, i.number AS invoice_number, i.issue_date, i.total_paise,
              i.paid_paise, i.balance_paise, i.status
       FROM payment_allocations pa
       JOIN invoices i ON i.id = pa.invoice_id
       WHERE pa.payment_id = ? AND pa.deleted_at IS NULL`
    ).bind(id),
  ]);

  return c.json({
    payment,
    client: clientRes?.results?.[0] ?? null,
    contacts: [],
    allocations: allocationsRes?.results ?? [],
  });
});

payments.put('/:id/receipt-pdf', async (c) => {
  const id = c.req.param('id');
  const pay = await c.env.DB.prepare(
    `SELECT id, number, payment_date, share_token FROM payments WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string; number: string; payment_date: string; share_token: string }>();
  if (!pay) return c.json({ error: 'Payment not found' }, 404);

  const buf = await c.req.arrayBuffer();
  if (buf.byteLength < 5 || buf.byteLength > 10 * 1024 * 1024) {
    return c.json({ error: 'Invalid PDF size' }, 400);
  }
  const head = new TextDecoder().decode(new Uint8Array(buf.slice(0, 5)));
  if (head !== '%PDF-') return c.json({ error: 'File must be a valid PDF' }, 400);

  const year = (pay.payment_date || todayISO()).slice(0, 4);
  const key = `pdfs/receipts/${year}/RCP-${sanitizeR2FilePart(pay.number)}.pdf`;
  await c.env.STORAGE.put(key, buf, {
    httpMetadata: {
      contentType: 'application/pdf',
      contentDisposition: `inline; filename="RCP-${sanitizeR2FilePart(pay.number)}.pdf"`,
    },
  });

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE payments SET receipt_r2_key = ?, receipt_generated_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(key, now, now, id)
    .run();

  return c.json({
    receipt_r2_key: key,
    receipt_generated_at: now,
    receipt_url: `/p/r/${pay.share_token}/pdf`,
  });
});

payments.delete('/:id', requireAdminOrSuperadmin, async (c) => {
  const id = c.req.param('id');
  const pay = await c.env.DB.prepare(
    `SELECT id, client_id, number FROM payments WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .first<{ id: string; client_id: string; number: string }>();
  if (!pay) return c.json({ error: 'Payment not found' }, 404);

  const allocs = await c.env.DB.prepare(
    `SELECT invoice_id FROM payment_allocations WHERE payment_id = ? AND deleted_at IS NULL`
  )
    .bind(id)
    .all<{ invoice_id: string }>();
  const invoiceIds = (allocs.results ?? []).map((a) => a.invoice_id);

  const now = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE payments SET deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run();
  await c.env.DB.prepare(
    `UPDATE payment_allocations SET deleted_at = ? WHERE payment_id = ?`
  )
    .bind(now, id)
    .run();

  if (invoiceIds.length > 0) {
    await recomputeInvoiceBalances(c.env.DB, invoiceIds);
  }
  await recomputeClientBalance(c.env.DB, pay.client_id);
  await logAudit(c.env.DB, c.get('user'), {
    action: 'payment.delete',
    entityType: 'payment',
    entityId: id,
    summary: `Voided receipt RCP-${pay.number}`,
  });

  return c.json({ ok: true });
});

export default payments;
