import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAuth } from '../middleware/auth';
import { todayISO } from '../../shared/format';

const dashboard = new Hono<AppEnv>();

dashboard.use('*', requireAuth);

function currentIndianFYRange(today: string): { start: string; end: string; label: string } {
  const [yStr, mStr] = today.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return {
    start: `${startYear}-04-01`,
    end: `${endYear}-03-31`,
    label: `FY ${startYear}-${String(endYear).slice(-2)}`,
  };
}

dashboard.get('/', async (c) => {
  const today = todayISO();
  const fy = currentIndianFYRange(today);

  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(balance_paise), 0) AS total_paise, COUNT(*) AS cnt
       FROM invoices
       WHERE deleted_at IS NULL
         AND status IN ('sent', 'partial')
         AND balance_paise > 0
         AND issue_date >= ?
         AND issue_date <= ?`
    ).bind(fy.start, fy.end),
    c.env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM invoices WHERE deleted_at IS NULL) AS invoices,
         (SELECT COUNT(*) FROM quotes WHERE deleted_at IS NULL AND status IN ('draft', 'sent', 'approved')) AS open_quotes,
         (SELECT COUNT(*) FROM clients WHERE deleted_at IS NULL) AS clients,
         (SELECT COUNT(*) FROM products WHERE deleted_at IS NULL) AS products`
    ),
    c.env.DB.prepare(
      `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.paid_paise, i.balance_paise,
              i.event_name, i.share_token, i.pdf_r2_key,
              c.id AS client_id, c.name AS client_name, c.phone AS client_phone
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE i.deleted_at IS NULL
         AND i.status IN ('sent', 'partial')
         AND i.balance_paise > 0
         AND i.issue_date >= ?
         AND i.issue_date <= ?
       ORDER BY i.issue_date DESC
       LIMIT 25`
    ).bind(fy.start, fy.end),
    c.env.DB.prepare(
      `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.balance_paise,
              i.event_name, i.share_token, i.pdf_r2_key,
              c.name AS client_name, c.phone AS client_phone
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE i.deleted_at IS NULL
       ORDER BY i.issue_date DESC, i.created_at DESC
       LIMIT 5`
    ),
    c.env.DB.prepare(
      `SELECT p.id, p.number, p.amount_paise, p.payment_date, p.mode, p.reference,
              p.share_token, p.receipt_r2_key,
              c.name AS client_name, c.phone AS client_phone,
              (SELECT GROUP_CONCAT(i.number, ', ')
               FROM payment_allocations pa
               JOIN invoices i ON i.id = pa.invoice_id
               WHERE pa.payment_id = p.id AND pa.deleted_at IS NULL) AS invoice_numbers
       FROM payments p
       JOIN clients c ON c.id = p.client_id
       WHERE p.deleted_at IS NULL
       ORDER BY p.payment_date DESC, p.created_at DESC
       LIMIT 5`
    ),
  ]);

  const unpaidStats = (results[0]?.results?.[0] as { total_paise: number; cnt: number } | undefined) ?? null;
  const counts = (results[1]?.results?.[0] as { invoices: number; open_quotes: number; clients: number; products: number } | undefined) ?? null;
  const unpaidList = results[2]?.results ?? [];
  const recentInvoices = results[3]?.results ?? [];
  const recentPayments = results[4]?.results ?? [];

  return c.json({
    fyLabel: fy.label,
    outstanding: {
      totalPaise: Number(unpaidStats?.total_paise ?? 0),
      count: Number(unpaidStats?.cnt ?? 0),
    },
    counts: {
      invoices: Number(counts?.invoices ?? 0),
      openQuotes: Number(counts?.open_quotes ?? 0),
      clients: Number(counts?.clients ?? 0),
      products: Number(counts?.products ?? 0),
    },
    unpaidInvoices: unpaidList,
    recentInvoices,
    recentPayments,
  });
});

export default dashboard;
