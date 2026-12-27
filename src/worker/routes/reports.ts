import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';

const reports = new Hono<AppEnv>();

reports.use('*', requireAuth, requireAdminOrSuperadmin);

function isIsoDate(v: string | undefined): v is string {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
}

function buildDateFilter(col: string, from: string, to: string): { sql: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];
  if (from) {
    parts.push(`${col} >= ?`);
    params.push(from);
  }
  if (to) {
    parts.push(`${col} <= ?`);
    params.push(to);
  }
  return { sql: parts.length ? ' AND ' + parts.join(' AND ') : '', params };
}

function getIndianQuarter(isoDate: string): string {
  const [yStr, mStr] = isoDate.slice(0, 7).split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return 'Unknown';
  if (m >= 4 && m <= 6) return `FY ${y}-${String(y + 1).slice(-2)} Q1 (Apr–Jun)`;
  if (m >= 7 && m <= 9) return `FY ${y}-${String(y + 1).slice(-2)} Q2 (Jul–Sep)`;
  if (m >= 10 && m <= 12) return `FY ${y}-${String(y + 1).slice(-2)} Q3 (Oct–Dec)`;
  return `FY ${y - 1}-${String(y).slice(-2)} Q4 (Jan–Mar)`;
}

function quarterSortKey(isoDate: string): number {
  const [yStr, mStr] = isoDate.slice(0, 7).split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const fyStart = m >= 4 ? y : y - 1;
  const qNum = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 && m <= 12 ? 3 : 4;
  return fyStart * 10 + qNum;
}

function csvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  let s = String(val);
  // Prevent spreadsheet formula injection (Excel / Sheets / LibreOffice)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

reports.get('/', async (c) => {
  const rawFrom = c.req.query('from')?.trim();
  const rawTo = c.req.query('to')?.trim();
  const from = isIsoDate(rawFrom) ? rawFrom : '';
  const to = isIsoDate(rawTo) ? rawTo : '';

  const invDate = buildDateFilter('i.issue_date', from, to);
  const payDate = buildDateFilter('p.payment_date', from, to);
  const expDate = buildDateFilter('e.expense_date', from, to);

  const [
    payModes,
    expCategories,
    monthlyInv,
    monthlyPay,
    monthlyExp,
    topItems,
    topClients,
  ] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT p.mode, COUNT(*) AS count, COALESCE(SUM(p.amount_paise), 0) AS total_paise
       FROM payments p
       WHERE p.deleted_at IS NULL${payDate.sql}
       GROUP BY p.mode
       ORDER BY total_paise DESC`
    ).bind(...payDate.params),
    c.env.DB.prepare(
      `SELECT e.expense_type, e.category, COUNT(*) AS count, COALESCE(SUM(e.amount_paise), 0) AS total_paise
       FROM expenses e
       WHERE e.deleted_at IS NULL${expDate.sql}
       GROUP BY e.expense_type, e.category
       ORDER BY total_paise DESC`
    ).bind(...expDate.params),
    c.env.DB.prepare(
      `SELECT substr(i.issue_date, 1, 7) AS month,
              COUNT(*) AS invoice_count,
              COALESCE(SUM(i.total_paise), 0) AS billed_paise,
              COALESCE(SUM(i.discount_paise), 0) AS discount_paise,
              COALESCE(SUM(i.balance_paise), 0) AS outstanding_paise
       FROM invoices i
       WHERE i.deleted_at IS NULL AND i.status NOT IN ('draft', 'cancelled')${invDate.sql}
       GROUP BY month
       ORDER BY month DESC`
    ).bind(...invDate.params),
    c.env.DB.prepare(
      `SELECT substr(p.payment_date, 1, 7) AS month,
              COALESCE(SUM(p.amount_paise), 0) AS collected_paise
       FROM payments p
       WHERE p.deleted_at IS NULL${payDate.sql}
       GROUP BY month
       ORDER BY month DESC`
    ).bind(...payDate.params),
    c.env.DB.prepare(
      `SELECT substr(e.expense_date, 1, 7) AS month,
              COALESCE(SUM(CASE WHEN e.expense_type = 'ingredient' THEN e.amount_paise ELSE 0 END), 0) AS ingredient_paise,
              COALESCE(SUM(CASE WHEN e.expense_type = 'fulfillment' THEN e.amount_paise ELSE 0 END), 0) AS fulfillment_paise,
              COALESCE(SUM(CASE WHEN e.expense_type = 'operating' THEN e.amount_paise ELSE 0 END), 0) AS operating_paise,
              COALESCE(SUM(CASE WHEN e.expense_type = 'capital' THEN e.amount_paise ELSE 0 END), 0) AS capital_paise
       FROM expenses e
       WHERE e.deleted_at IS NULL${expDate.sql}
       GROUP BY month
       ORDER BY month DESC`
    ).bind(...expDate.params),
    c.env.DB.prepare(
      `SELECT ii.name,
              ROUND(SUM(ii.quantity), 2) AS total_qty,
              COALESCE(SUM(ii.line_total_paise), 0) AS total_paise,
              COUNT(DISTINCT ii.invoice_id) AS order_count
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.deleted_at IS NULL AND i.status NOT IN ('draft', 'cancelled')${invDate.sql}
       GROUP BY LOWER(TRIM(ii.name))
       ORDER BY total_paise DESC
       LIMIT 15`
    ).bind(...invDate.params),
    c.env.DB.prepare(
      `SELECT cl.id AS client_id,
              cl.name AS client_name,
              cl.phone AS client_phone,
              COUNT(*) AS invoice_count,
              COALESCE(SUM(i.total_paise), 0) AS total_paise,
              COALESCE(SUM(i.balance_paise), 0) AS balance_paise
       FROM invoices i
       JOIN clients cl ON cl.id = i.client_id
       WHERE i.deleted_at IS NULL AND i.status NOT IN ('draft', 'cancelled')${invDate.sql}
       GROUP BY cl.id
       ORDER BY total_paise DESC
       LIMIT 15`
    ).bind(...invDate.params),
  ]);

  // Derive summaries in JS from grouped results (eliminates 3 full-table scans)
  let invoiceCount = 0;
  let billedPaise = 0;
  let discountPaise = 0;
  let outstandingPaise = 0;
  for (const r of (monthlyInv.results ?? []) as any[]) {
    invoiceCount += Number(r.invoice_count ?? 0);
    billedPaise += Number(r.billed_paise ?? 0);
    discountPaise += Number(r.discount_paise ?? 0);
    outstandingPaise += Number(r.outstanding_paise ?? 0);
  }

  let paymentCount = 0;
  let collectedPaise = 0;
  for (const r of (payModes.results ?? []) as any[]) {
    paymentCount += Number(r.count ?? 0);
    collectedPaise += Number(r.total_paise ?? 0);
  }

  let ingredientPaise = 0;
  let fulfillmentPaise = 0;
  let operatingPaise = 0;
  let capitalPaise = 0;
  let electricityPaise = 0;
  let totalExpPaise = 0;
  for (const r of (expCategories.results ?? []) as any[]) {
    const amt = Number(r.total_paise ?? 0);
    totalExpPaise += amt;
    if (r.expense_type === 'ingredient') ingredientPaise += amt;
    else if (r.expense_type === 'fulfillment') fulfillmentPaise += amt;
    else if (r.expense_type === 'operating') operatingPaise += amt;
    else if (r.expense_type === 'capital') capitalPaise += amt;
    if (String(r.category ?? '').toLowerCase() === 'electricity') electricityPaise += amt;
  }

  // Merge monthly series
  const monthMap = new Map<
    string,
    {
      month: string;
      invoiceCount: number;
      billedPaise: number;
      collectedPaise: number;
      ingredientPaise: number;
      fulfillmentPaise: number;
      operatingPaise: number;
      capitalPaise: number;
    }
  >();

  const ensureMonth = (m: string) => {
    let row = monthMap.get(m);
    if (!row) {
      row = {
        month: m,
        invoiceCount: 0,
        billedPaise: 0,
        collectedPaise: 0,
        ingredientPaise: 0,
        fulfillmentPaise: 0,
        operatingPaise: 0,
        capitalPaise: 0,
      };
      monthMap.set(m, row);
    }
    return row;
  };

  const quarterMap = new Map<string, { label: string; sortKey: number; invoiceCount: number; turnoverPaise: number }>();

  for (const r of (monthlyInv.results ?? []) as any[]) {
    const m = ensureMonth(r.month);
    m.invoiceCount = Number(r.invoice_count ?? 0);
    m.billedPaise = Number(r.billed_paise ?? 0);

    const qLabel = getIndianQuarter(`${r.month}-01`);
    const qKey = quarterSortKey(`${r.month}-01`);
    const q = quarterMap.get(qLabel) ?? { label: qLabel, sortKey: qKey, invoiceCount: 0, turnoverPaise: 0 };
    q.invoiceCount += m.invoiceCount;
    q.turnoverPaise += m.billedPaise;
    quarterMap.set(qLabel, q);
  }
  for (const r of (monthlyPay.results ?? []) as any[]) {
    const m = ensureMonth(r.month);
    m.collectedPaise = Number(r.collected_paise ?? 0);
  }
  for (const r of (monthlyExp.results ?? []) as any[]) {
    const m = ensureMonth(r.month);
    m.ingredientPaise = Number(r.ingredient_paise ?? 0);
    m.fulfillmentPaise = Number(r.fulfillment_paise ?? 0);
    m.operatingPaise = Number(r.operating_paise ?? 0);
    m.capitalPaise = Number(r.capital_paise ?? 0);
  }

  const monthly = Array.from(monthMap.values())
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((m) => ({
      ...m,
      operatingCostTotalPaise: m.ingredientPaise + m.fulfillmentPaise + m.operatingPaise,
      operatingProfitPaise:
        m.collectedPaise - (m.ingredientPaise + m.fulfillmentPaise + m.operatingPaise),
    }));

  const quarterlyTurnover = Array.from(quarterMap.values())
    .sort((a, b) => b.sortKey - a.sortKey)
    .map(({ label, invoiceCount, turnoverPaise }) => ({ label, invoiceCount, turnoverPaise }));

  const operatingTotalPaise = ingredientPaise + fulfillmentPaise + operatingPaise;
  const operatingProfitPaise = collectedPaise - operatingTotalPaise;
  const netCashFlowPaise = collectedPaise - totalExpPaise;
  const operatingMarginPct =
    collectedPaise > 0 ? Math.round((operatingProfitPaise / collectedPaise) * 1000) / 10 : 0;

  return c.json({
    range: { from: from || null, to: to || null },
    summary: {
      invoiceCount,
      billedPaise,
      discountPaise,
      outstandingPaise,
      paymentCount,
      collectedPaise,
      ingredientPaise,
      fulfillmentPaise,
      operatingPaise,
      electricityPaise,
      capitalPaise,
      operatingTotalPaise,
      totalExpensesPaise: totalExpPaise,
      operatingProfitPaise,
      netCashFlowPaise,
      operatingMarginPct,
    },
    monthly,
    quarterlyTurnover,
    expensesByCategory: (expCategories.results ?? []).map((r: any) => ({
      expense_type: r.expense_type,
      category: r.category,
      count: Number(r.count ?? 0),
      totalPaise: Number(r.total_paise ?? 0),
    })),
    paymentModes: (payModes.results ?? []).map((r: any) => ({
      mode: r.mode,
      count: Number(r.count ?? 0),
      totalPaise: Number(r.total_paise ?? 0),
    })),
    topItems: (topItems.results ?? []).map((r: any) => ({
      name: r.name,
      totalQty: Number(r.total_qty ?? 0),
      totalPaise: Number(r.total_paise ?? 0),
      orderCount: Number(r.order_count ?? 0),
    })),
    topClients: (topClients.results ?? []).map((r: any) => ({
      client_id: r.client_id,
      client_name: r.client_name,
      client_phone: r.client_phone,
      invoiceCount: Number(r.invoice_count ?? 0),
      totalPaise: Number(r.total_paise ?? 0),
      balancePaise: Number(r.balance_paise ?? 0),
    })),
  });
});

reports.get('/pending', async (c) => {
  const rawFrom = c.req.query('from')?.trim();
  const rawTo = c.req.query('to')?.trim();
  const from = isIsoDate(rawFrom) ? rawFrom : '';
  const to = isIsoDate(rawTo) ? rawTo : '';
  const invDate = buildDateFilter('i.issue_date', from, to);

  const rowsRes = await c.env.DB.prepare(
    `SELECT i.id, i.number, i.status, i.issue_date, i.total_paise, i.paid_paise, i.balance_paise,
            i.event_name, i.share_token, i.pdf_r2_key,
            c.id AS client_id, c.name AS client_name, c.phone AS client_phone
     FROM invoices i
     JOIN clients c ON c.id = i.client_id
     WHERE i.deleted_at IS NULL AND i.status IN ('sent', 'partial') AND i.balance_paise > 0${invDate.sql}
     ORDER BY i.issue_date DESC, i.created_at DESC
     LIMIT 500`
  )
    .bind(...invDate.params)
    .all<any>();

  const invoices = rowsRes.results ?? [];
  let totalPendingPaise = 0;
  let totalBilledPaise = 0;
  for (const inv of invoices) {
    totalPendingPaise += Number(inv.balance_paise ?? 0);
    totalBilledPaise += Number(inv.total_paise ?? 0);
  }

  return c.json({
    range: { from: from || null, to: to || null },
    summary: {
      count: invoices.length,
      totalPendingPaise,
      totalBilledPaise,
    },
    invoices,
  });
});

reports.get('/export', async (c) => {
  const kind = (c.req.query('kind') ?? 'invoices').trim();
  const rawFrom = c.req.query('from')?.trim();
  const rawTo = c.req.query('to')?.trim();
  const from = isIsoDate(rawFrom) ? rawFrom : '';
  const to = isIsoDate(rawTo) ? rawTo : '';
  const rangeTag = from || to ? `${from || 'start'}-to-${to || 'now'}` : 'all-time';

  let csv = '';
  let filename = `billing-${kind}-${rangeTag}.csv`;

  if (kind === 'invoices' || kind === 'pending') {
    const f = buildDateFilter('i.issue_date', from, to);
    const pendingSql =
      kind === 'pending'
        ? " AND i.status IN ('sent', 'partial') AND i.balance_paise > 0"
        : '';
    const rows = await c.env.DB.prepare(
      `SELECT i.number, i.issue_date, i.status, cl.name AS client_name, cl.phone AS client_phone,
              i.subtotal_paise, i.discount_paise, i.total_paise, i.paid_paise, i.balance_paise,
              i.event_name, i.tag
       FROM invoices i
       JOIN clients cl ON cl.id = i.client_id
       WHERE i.deleted_at IS NULL${pendingSql}${f.sql}
       ORDER BY i.issue_date DESC, i.number DESC`
    )
      .bind(...f.params)
      .all<any>();
    csv = toCsv(
      ['Number', 'Date', 'Status', 'Client', 'Phone', 'Subtotal (INR)', 'Discount (INR)', 'Total (INR)', 'Paid (INR)', 'Balance (INR)', 'Event', 'Tag'],
      (rows.results ?? []).map((r) => [
        r.number,
        r.issue_date,
        r.status,
        r.client_name,
        r.client_phone ?? '',
        (r.subtotal_paise / 100).toFixed(2),
        (r.discount_paise / 100).toFixed(2),
        (r.total_paise / 100).toFixed(2),
        (r.paid_paise / 100).toFixed(2),
        (r.balance_paise / 100).toFixed(2),
        r.event_name ?? '',
        r.tag ?? '',
      ])
    );
  } else if (kind === 'payments') {
    const f = buildDateFilter('p.payment_date', from, to);
    const rows = await c.env.DB.prepare(
      `SELECT p.number, p.payment_date, cl.name AS client_name, cl.phone AS client_phone,
              p.amount_paise, p.mode, p.reference, p.notes,
              (SELECT GROUP_CONCAT(i.number, '; ')
               FROM payment_allocations pa
               JOIN invoices i ON i.id = pa.invoice_id
               WHERE pa.payment_id = p.id AND pa.deleted_at IS NULL) AS invoices
       FROM payments p
       JOIN clients cl ON cl.id = p.client_id
       WHERE p.deleted_at IS NULL${f.sql}
       ORDER BY p.payment_date DESC, p.number DESC`
    )
      .bind(...f.params)
      .all<any>();
    csv = toCsv(
      ['Receipt #', 'Date', 'Client', 'Phone', 'Amount (INR)', 'Mode', 'Reference', 'Invoices', 'Notes'],
      (rows.results ?? []).map((r) => [
        `RCP-${r.number}`,
        r.payment_date,
        r.client_name,
        r.client_phone ?? '',
        (r.amount_paise / 100).toFixed(2),
        r.mode,
        r.reference ?? '',
        r.invoices ?? '',
        r.notes ?? '',
      ])
    );
  } else if (kind === 'expenses') {
    const f = buildDateFilter('e.expense_date', from, to);
    const rows = await c.env.DB.prepare(
      `SELECT e.expense_date, e.expense_type, e.category, e.title, e.quantity, e.unit,
              e.vendor_name, e.amount_paise, e.payment_mode, e.reference,
              i.number AS invoice_number, e.notes
       FROM expenses e
       LEFT JOIN invoices i ON i.id = e.invoice_id
       WHERE e.deleted_at IS NULL${f.sql}
       ORDER BY e.expense_date DESC, e.created_at DESC`
    )
      .bind(...f.params)
      .all<any>();
    csv = toCsv(
      ['Date', 'Type', 'Category', 'Item / Title', 'Qty', 'Unit', 'Vendor', 'Amount (INR)', 'Mode', 'Reference', 'Linked Invoice', 'Notes'],
      (rows.results ?? []).map((r) => [
        r.expense_date,
        r.expense_type,
        r.category,
        r.title,
        r.quantity ?? '',
        r.unit ?? '',
        r.vendor_name ?? '',
        (r.amount_paise / 100).toFixed(2),
        r.payment_mode,
        r.reference ?? '',
        r.invoice_number ?? '',
        r.notes ?? '',
      ])
    );
  } else {
    return c.json({ error: 'Invalid export kind' }, 400);
  }

  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
    },
  });
});

export default reports;
