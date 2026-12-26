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
  const monthStart = `${today.slice(0, 7)}-01`;
  const fy = currentIndianFYRange(today);

  const [
    monthRev,
    fyRev,
    allTimeRev,
    unpaidStats,
    counts,
    unpaidList,
    recentInvoices,
    recentPayments,
    monthExp,
    fyExp,
  ] = await Promise.all([
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS cnt
         FROM payments
         WHERE deleted_at IS NULL AND payment_date >= ? AND payment_date <= ?`
      )
        .bind(monthStart, today)
        .first<{ total_paise: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS cnt
         FROM payments
         WHERE deleted_at IS NULL AND payment_date >= ? AND payment_date <= ?`
      )
        .bind(fy.start, fy.end)
        .first<{ total_paise: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS cnt
         FROM payments
         WHERE deleted_at IS NULL`
      ).first<{ total_paise: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT COALESCE(SUM(balance_paise), 0) AS total_paise, COUNT(*) AS cnt
         FROM invoices
         WHERE deleted_at IS NULL AND status IN ('sent', 'partial') AND balance_paise > 0`
      ).first<{ total_paise: number; cnt: number }>(),
      c.env.DB.prepare(
        `SELECT
           (SELECT COUNT(*) FROM invoices WHERE deleted_at IS NULL) AS invoices,
           (SELECT COUNT(*) FROM quotes WHERE deleted_at IS NULL AND status IN ('draft', 'sent', 'approved')) AS open_quotes,
           (SELECT COUNT(*) FROM clients WHERE deleted_at IS NULL) AS clients,
           (SELECT COUNT(*) FROM products WHERE deleted_at IS NULL) AS products`
      ).first<{ invoices: number; open_quotes: number; clients: number; products: number }>(),
      c.env.DB.prepare(
        `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.paid_paise, i.balance_paise,
                i.event_name, i.share_token, i.pdf_r2_key,
                c.id AS client_id, c.name AS client_name, c.phone AS client_phone
         FROM invoices i
         JOIN clients c ON c.id = i.client_id
         WHERE i.deleted_at IS NULL AND i.status IN ('sent', 'partial') AND i.balance_paise > 0
         ORDER BY i.issue_date DESC
         LIMIT 15`
      ).all(),
      c.env.DB.prepare(
        `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.balance_paise,
                i.event_name, i.share_token, i.pdf_r2_key,
                c.name AS client_name, c.phone AS client_phone
         FROM invoices i
         JOIN clients c ON c.id = i.client_id
         WHERE i.deleted_at IS NULL
         ORDER BY i.issue_date DESC, i.created_at DESC
         LIMIT 8`
      ).all(),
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
         LIMIT 8`
      ).all(),
      c.env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN expense_type = 'ingredient' THEN amount_paise ELSE 0 END), 0) AS ingredient_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'fulfillment' THEN amount_paise ELSE 0 END), 0) AS fulfillment_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'operating' THEN amount_paise ELSE 0 END), 0) AS operating_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'capital' THEN amount_paise ELSE 0 END), 0) AS capital_paise,
           COALESCE(SUM(CASE WHEN LOWER(category) = 'electricity' THEN amount_paise ELSE 0 END), 0) AS electricity_paise,
           COALESCE(SUM(amount_paise), 0) AS total_paise
         FROM expenses
         WHERE deleted_at IS NULL AND expense_date >= ? AND expense_date <= ?`
      )
        .bind(monthStart, today)
        .first<any>(),
      c.env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN expense_type = 'ingredient' THEN amount_paise ELSE 0 END), 0) AS ingredient_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'fulfillment' THEN amount_paise ELSE 0 END), 0) AS fulfillment_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'operating' THEN amount_paise ELSE 0 END), 0) AS operating_paise,
           COALESCE(SUM(CASE WHEN expense_type = 'capital' THEN amount_paise ELSE 0 END), 0) AS capital_paise,
           COALESCE(SUM(CASE WHEN LOWER(category) = 'electricity' THEN amount_paise ELSE 0 END), 0) AS electricity_paise,
           COALESCE(SUM(amount_paise), 0) AS total_paise
         FROM expenses
         WHERE deleted_at IS NULL AND expense_date >= ? AND expense_date <= ?`
      )
        .bind(fy.start, fy.end)
        .first<any>(),
    ]);

  const mapExp = (row: any) => {
    const ingredientPaise = Number(row?.ingredient_paise ?? 0);
    const fulfillmentPaise = Number(row?.fulfillment_paise ?? 0);
    const operatingPaise = Number(row?.operating_paise ?? 0);
    const capitalPaise = Number(row?.capital_paise ?? 0);
    const electricityPaise = Number(row?.electricity_paise ?? 0);
    const operatingCostTotalPaise = ingredientPaise + fulfillmentPaise + operatingPaise;
    return {
      ingredientPaise,
      fulfillmentPaise,
      operatingPaise,
      electricityPaise,
      capitalPaise,
      operatingCostTotalPaise,
      totalPaise: Number(row?.total_paise ?? 0),
    };
  };

  const thisMonthExp = mapExp(monthExp);
  const fyExpMapped = mapExp(fyExp);
  const thisMonthRevPaise = Number(monthRev?.total_paise ?? 0);
  const fyRevPaise = Number(fyRev?.total_paise ?? 0);

  return c.json({
    fyLabel: fy.label,
    revenue: {
      thisMonthPaise: thisMonthRevPaise,
      thisMonthCount: Number(monthRev?.cnt ?? 0),
      fyPaise: fyRevPaise,
      fyCount: Number(fyRev?.cnt ?? 0),
      allTimePaise: Number(allTimeRev?.total_paise ?? 0),
      allTimeCount: Number(allTimeRev?.cnt ?? 0),
    },
    expenses: {
      thisMonth: thisMonthExp,
      fy: fyExpMapped,
    },
    profit: {
      thisMonthOperatingPaise: thisMonthRevPaise - thisMonthExp.operatingCostTotalPaise,
      fyOperatingPaise: fyRevPaise - fyExpMapped.operatingCostTotalPaise,
      thisMonthNetCashPaise: thisMonthRevPaise - thisMonthExp.totalPaise,
      fyNetCashPaise: fyRevPaise - fyExpMapped.totalPaise,
    },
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
    unpaidInvoices: unpaidList.results ?? [],
    recentInvoices: recentInvoices.results ?? [],
    recentPayments: recentPayments.results ?? [],
  });
});

export default dashboard;
