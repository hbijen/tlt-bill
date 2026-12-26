import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseInsertRows } from './migrate-ninja';

const SQL_BACKUP_PATH =
  process.env.NINJA_SQL_PATH || '/home/user/project/tlt/backup/ninja_2026-12-26_074523.sql';
const TARGET_COMPANY_ID = '1';

function toPaise(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = typeof raw === 'string' ? parseFloat(raw) : raw;
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function queryLocalD1(sql: string): any[] {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'tlt-billing', '--local', '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const parsed = JSON.parse(out);
  return parsed[0]?.results ?? [];
}

function main() {
  console.log('Verifying local D1 against Invoice Ninja SQL dump...');
  const sqlContent = fs.readFileSync(SQL_BACKUP_PATH, 'utf8');

  const ninjaClients = parseInsertRows(sqlContent, 'clients').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const ninjaContacts = parseInsertRows(sqlContent, 'client_contacts').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const ninjaProducts = parseInsertRows(sqlContent, 'products').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const ninjaQuotes = parseInsertRows(sqlContent, 'quotes').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const ninjaInvoices = parseInsertRows(sqlContent, 'invoices').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const ninjaPayments = parseInsertRows(sqlContent, 'payments').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const validPaymentIds = new Set(ninjaPayments.map((p) => p.id!));
  const validInvoiceIds = new Set(ninjaInvoices.map((i) => i.id!));
  const ninjaAllocs = parseInsertRows(sqlContent, 'paymentables').filter(
    (r) =>
      r.paymentable_type === 'invoices' &&
      r.payment_id &&
      r.paymentable_id &&
      validPaymentIds.has(r.payment_id) &&
      validInvoiceIds.has(r.paymentable_id)
  );
  const ninjaLedgers = parseInsertRows(sqlContent, 'company_ledgers').filter((r) => r.company_id === TARGET_COMPANY_ID);

  let expectedInvItems = 0;
  let expectedInvAllPaise = 0;
  let expectedInvActivePaise = 0;
  let expectedInvBalActivePaise = 0;
  for (const inv of ninjaInvoices) {
    const isDeleted = inv.is_deleted === '1' || Boolean(inv.deleted_at);
    const amt = toPaise(inv.amount);
    const bal = toPaise(inv.balance);
    expectedInvAllPaise += amt;
    if (!isDeleted) {
      expectedInvActivePaise += amt;
      expectedInvBalActivePaise += bal;
    }
    try {
      expectedInvItems += JSON.parse(inv.line_items || '[]').length;
    } catch {}
  }

  let expectedPayAllPaise = 0;
  let expectedPayActivePaise = 0;
  for (const p of ninjaPayments) {
    const isDeleted = p.is_deleted === '1' || Boolean(p.deleted_at);
    const amt = toPaise(p.amount);
    expectedPayAllPaise += amt;
    if (!isDeleted) expectedPayActivePaise += amt;
  }

  const d1Counts = queryLocalD1(`
    SELECT
      (SELECT COUNT(*) FROM clients) AS clients,
      (SELECT COUNT(*) FROM client_contacts) AS client_contacts,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM quotes) AS quotes,
      (SELECT COUNT(*) FROM invoices) AS invoices,
      (SELECT COUNT(*) FROM invoice_items) AS invoice_items,
      (SELECT COUNT(*) FROM payments) AS payments,
      (SELECT COUNT(*) FROM payment_allocations) AS payment_allocations,
      (SELECT COUNT(*) FROM ledger_entries) AS ledger_entries,
      (SELECT COUNT(*) FROM users) AS users
  `)[0];

  const d1Totals = queryLocalD1(`
    SELECT
      (SELECT COALESCE(SUM(total_paise), 0) FROM invoices) AS inv_all,
      (SELECT COALESCE(SUM(total_paise), 0) FROM invoices WHERE deleted_at IS NULL) AS inv_active,
      (SELECT COALESCE(SUM(balance_paise), 0) FROM invoices WHERE deleted_at IS NULL) AS inv_bal_active,
      (SELECT COALESCE(SUM(amount_paise), 0) FROM payments) AS pay_all,
      (SELECT COALESCE(SUM(amount_paise), 0) FROM payments WHERE deleted_at IS NULL) AS pay_active
  `)[0];

  const checks: [string, number, number][] = [
    ['clients', ninjaClients.length, Number(d1Counts.clients)],
    ['client_contacts', ninjaContacts.length, Number(d1Counts.client_contacts)],
    ['products', ninjaProducts.length, Number(d1Counts.products)],
    ['quotes', ninjaQuotes.length, Number(d1Counts.quotes)],
    ['invoices', ninjaInvoices.length, Number(d1Counts.invoices)],
    ['invoice_items', expectedInvItems, Number(d1Counts.invoice_items)],
    ['payments', ninjaPayments.length, Number(d1Counts.payments)],
    ['payment_allocations', ninjaAllocs.length, Number(d1Counts.payment_allocations)],
    ['ledger_entries', ninjaLedgers.length, Number(d1Counts.ledger_entries)],
    ['invoices_all_paise', expectedInvAllPaise, Number(d1Totals.inv_all)],
    ['invoices_active_paise', expectedInvActivePaise, Number(d1Totals.inv_active)],
    ['invoice_balance_active_paise', expectedInvBalActivePaise, Number(d1Totals.inv_bal_active)],
    ['payments_all_paise', expectedPayAllPaise, Number(d1Totals.pay_all)],
    ['payments_active_paise', expectedPayActivePaise, Number(d1Totals.pay_active)],
  ];

  let failed = 0;
  for (const [label, exp, got] of checks) {
    const ok = exp === got;
    if (!ok) failed++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(30)} expected=${exp}  actual=${got}`);
  }

  console.log(`  INFO  users (should be 0 before setup) actual=${d1Counts.users}`);

  if (failed > 0) {
    console.error(`\nReconciliation FAILED with ${failed} mismatch(es).`);
    process.exit(1);
  }
  console.log('\nReconciliation PASSED with 0 discrepancies!');
}

main();
