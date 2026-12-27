/**
 * Recomputes invoice paid/balance/status from active payment_allocations,
 * and recomputes client balance_paise & paid_to_date_paise from active records.
 */
export async function recomputeInvoiceBalances(
  db: D1Database,
  invoiceIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(new Set(invoiceIds.filter(Boolean)));
  const now = new Date().toISOString();

  for (const invoiceId of uniqueIds) {
    const inv = await db
      .prepare(
        `SELECT id, total_paise, status, deleted_at
         FROM invoices
         WHERE id = ?`
      )
      .bind(invoiceId)
      .first<{ id: string; total_paise: number; status: string; deleted_at: string | null }>();

    if (!inv) continue;

    const alloc = await db
      .prepare(
        `SELECT COALESCE(SUM(pa.amount_paise), 0) AS paid_paise
         FROM payment_allocations pa
         JOIN payments p ON p.id = pa.payment_id
         WHERE pa.invoice_id = ?
           AND pa.deleted_at IS NULL
           AND p.deleted_at IS NULL`
      )
      .bind(invoiceId)
      .first<{ paid_paise: number }>();

    const paidPaise = Number(alloc?.paid_paise ?? 0);
    const balancePaise = Math.max(0, inv.total_paise - paidPaise);

    let nextStatus = inv.status;
    if (inv.status !== 'cancelled') {
      if (paidPaise >= inv.total_paise && inv.total_paise > 0) {
        nextStatus = 'paid';
      } else if (paidPaise > 0 && paidPaise < inv.total_paise) {
        nextStatus = 'partial';
      } else if (paidPaise === 0 && (inv.status === 'paid' || inv.status === 'partial')) {
        nextStatus = 'sent';
      }
    }

    await db
      .prepare(
        `UPDATE invoices
         SET paid_paise = ?,
             balance_paise = ?,
             status = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(paidPaise, balancePaise, nextStatus, now, invoiceId)
      .run();
  }
}

export async function recomputeClientBalance(db: D1Database, clientId: string): Promise<number> {
  const now = new Date().toISOString();
  const [invRes, payRes] = await db.batch([
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status NOT IN ('draft', 'cancelled') THEN balance_paise ELSE 0 END), 0) AS balance_paise,
           COUNT(*) AS invoice_count
         FROM invoices
         WHERE client_id = ?
           AND deleted_at IS NULL`
      )
      .bind(clientId),
    db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) AS paid_paise
         FROM payments
         WHERE client_id = ?
           AND deleted_at IS NULL`
      )
      .bind(clientId),
  ]);

  const invSum = invRes?.results?.[0] as { balance_paise: number; invoice_count: number } | undefined;
  const paySum = payRes?.results?.[0] as { paid_paise: number } | undefined;
  const balancePaise = Number(invSum?.balance_paise ?? 0);
  const invoiceCount = Number(invSum?.invoice_count ?? 0);
  const paidToDatePaise = Number(paySum?.paid_paise ?? 0);

  await db
    .prepare(
      `UPDATE clients
       SET balance_paise = ?,
           paid_to_date_paise = ?,
           invoice_count = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(balancePaise, paidToDatePaise, invoiceCount, now, clientId)
    .run();

  return balancePaise;
}
