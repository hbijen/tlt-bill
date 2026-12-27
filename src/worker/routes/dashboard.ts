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
  const user = c.get('user');
  const isStaff = user.role === 'staff';

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(balance_paise), 0) AS total_paise, COUNT(*) AS cnt
       FROM invoices
       WHERE deleted_at IS NULL AND status IN ('sent', 'partial') AND balance_paise > 0`
    ),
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
       WHERE i.deleted_at IS NULL AND i.status IN ('sent', 'partial') AND i.balance_paise > 0
       ORDER BY i.issue_date DESC
       LIMIT 15`
    ),
    c.env.DB.prepare(
      `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.balance_paise,
              i.event_name, i.share_token, i.pdf_r2_key,
              c.name AS client_name, c.phone AS client_phone
       FROM invoices i
       JOIN clients c ON c.id = i.client_id
       WHERE i.deleted_at IS NULL
       ORDER BY i.issue_date DESC, i.created_at DESC
       LIMIT 8`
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
       LIMIT 8`
    ),
  ];

  if (!isStaff) {
    const expStart = monthStart < fy.start ? monthStart : fy.start;
    const expEnd = today > fy.end ? today : fy.end;

    // 1 combined scan of payments (month + FY + all-time)
    stmts.push(
      c.env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN payment_date >= ? AND payment_date <= ? THEN amount_paise ELSE 0 END), 0) AS month_paise,
           COUNT(CASE WHEN payment_date >= ? AND payment_date <= ? THEN 1 END) AS month_cnt,
           COALESCE(SUM(CASE WHEN payment_date >= ? AND payment_date <= ? THEN amount_paise ELSE 0 END), 0) AS fy_paise,
           COUNT(CASE WHEN payment_date >= ? AND payment_date <= ? THEN 1 END) AS fy_cnt,
           COALESCE(SUM(amount_paise), 0) AS all_paise,
           COUNT(*) AS all_cnt
         FROM payments
         WHERE deleted_at IS NULL`
      ).bind(monthStart, today, monthStart, today, fy.start, fy.end, fy.start, fy.end)
    );

    // 1 combined scan of expenses spanning min(monthStart, fy.start) .. max(today, fy.end)
    stmts.push(
      c.env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'ingredient' THEN amount_paise ELSE 0 END), 0) AS m_ingredient_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'fulfillment' THEN amount_paise ELSE 0 END), 0) AS m_fulfillment_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'operating' THEN amount_paise ELSE 0 END), 0) AS m_operating_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'capital' THEN amount_paise ELSE 0 END), 0) AS m_capital_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND LOWER(category) = 'electricity' THEN amount_paise ELSE 0 END), 0) AS m_electricity_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN amount_paise ELSE 0 END), 0) AS m_total_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'ingredient' THEN amount_paise ELSE 0 END), 0) AS fy_ingredient_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'fulfillment' THEN amount_paise ELSE 0 END), 0) AS fy_fulfillment_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'operating' THEN amount_paise ELSE 0 END), 0) AS fy_operating_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND expense_type = 'capital' THEN amount_paise ELSE 0 END), 0) AS fy_capital_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? AND LOWER(category) = 'electricity' THEN amount_paise ELSE 0 END), 0) AS fy_electricity_paise,
           COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN amount_paise ELSE 0 END), 0) AS fy_total_paise
         FROM expenses
         WHERE deleted_at IS NULL AND expense_date >= ? AND expense_date <= ?`
      ).bind(
        monthStart, today,
        monthStart, today,
        monthStart, today,
        monthStart, today,
        monthStart, today,
        monthStart, today,
        fy.start, fy.end,
        fy.start, fy.end,
        fy.start, fy.end,
        fy.start, fy.end,
        fy.start, fy.end,
        fy.start, fy.end,
        expStart, expEnd
      )
    );
  }

  const results = await c.env.DB.batch(stmts);
  const unpaidStats = (results[0]?.results?.[0] as { total_paise: number; cnt: number } | undefined) ?? null;
  const counts = (results[1]?.results?.[0] as { invoices: number; open_quotes: number; clients: number; products: number } | undefined) ?? null;
  const unpaidList = results[2]?.results ?? [];
  const recentInvoices = results[3]?.results ?? [];
  const recentPayments = results[4]?.results ?? [];
  const revRow = !isStaff ? (results[5]?.results?.[0] as any) : null;
  const expRow = !isStaff ? (results[6]?.results?.[0] as any) : null;

  const mapExp = (row: any, prefix: 'm_' | 'fy_') => {
    const ingredientPaise = Number(row?.[`${prefix}ingredient_paise`] ?? 0);
    const fulfillmentPaise = Number(row?.[`${prefix}fulfillment_paise`] ?? 0);
    const operatingPaise = Number(row?.[`${prefix}operating_paise`] ?? 0);
    const capitalPaise = Number(row?.[`${prefix}capital_paise`] ?? 0);
    const electricityPaise = Number(row?.[`${prefix}electricity_paise`] ?? 0);
    const operatingCostTotalPaise = ingredientPaise + fulfillmentPaise + operatingPaise;
    return {
      ingredientPaise,
      fulfillmentPaise,
      operatingPaise,
      electricityPaise,
      capitalPaise,
      operatingCostTotalPaise,
      totalPaise: Number(row?.[`${prefix}total_paise`] ?? 0),
    };
  };

  const thisMonthExp = mapExp(expRow, 'm_');
  const fyExpMapped = mapExp(expRow, 'fy_');
  const thisMonthRevPaise = Number(revRow?.month_paise ?? 0);
  const fyRevPaise = Number(revRow?.fy_paise ?? 0);

  return c.json({
    restricted: isStaff,
    fyLabel: fy.label,
    revenue: {
      thisMonthPaise: isStaff ? 0 : thisMonthRevPaise,
      thisMonthCount: isStaff ? 0 : Number(revRow?.month_cnt ?? 0),
      fyPaise: isStaff ? 0 : fyRevPaise,
      fyCount: isStaff ? 0 : Number(revRow?.fy_cnt ?? 0),
      allTimePaise: isStaff ? 0 : Number(revRow?.all_paise ?? 0),
      allTimeCount: isStaff ? 0 : Number(revRow?.all_cnt ?? 0),
    },
    expenses: isStaff
      ? null
      : {
          thisMonth: thisMonthExp,
          fy: fyExpMapped,
        },
    profit: isStaff
      ? null
      : {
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
    unpaidInvoices: unpaidList,
    recentInvoices,
    recentPayments,
  });
});

export default dashboard;
