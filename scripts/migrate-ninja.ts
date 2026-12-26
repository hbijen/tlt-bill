import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const SQL_BACKUP_PATH =
  process.env.NINJA_SQL_PATH || '/home/user/project/tlt/backup/ninja_2026-12-26_074523.sql';
const OUT_DIR = path.resolve(process.cwd(), 'migrations_data/chunks');
const MANIFEST_PATH = path.resolve(process.cwd(), 'migrations_data/manifest.json');
const TARGET_COMPANY_ID = '1';
const CHUNK_SIZE = 350;

// Deterministic ID & token helpers for idempotent re-runs
function detId(prefix: string, legacyId: string | number): string {
  return `${prefix}_${legacyId}`;
}

function detShareToken(prefix: string, legacyId: string | number): string {
  return crypto
    .createHash('sha256')
    .update(`tlt-ninja-share:${prefix}:${legacyId}`)
    .digest('hex')
    .slice(0, 32);
}

function sqlVal(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '0';
    return String(v);
  }
  return `'${v.replace(/'/g, "''")}'`;
}

function toPaise(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  const n = typeof raw === 'string' ? parseFloat(raw) : raw;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function parseTableColumns(content: string, tableName: string): string[] {
  const re = new RegExp(`CREATE TABLE \`${tableName}\` \\(([\\s\\S]*?)\\) ENGINE=`);
  const m = content.match(re);
  if (!m) return [];
  const cols: string[] = [];
  for (const line of m[1].split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('`')) {
      cols.push(trimmed.split('`')[1]);
    }
  }
  return cols;
}

export function parseInsertRows(content: string, tableName: string): Record<string, string | null>[] {
  const cols = parseTableColumns(content, tableName);
  if (cols.length === 0) return [];
  const rows: Record<string, string | null>[] = [];
  const marker = `INSERT INTO \`${tableName}\` VALUES`;
  let pos = 0;

  while (true) {
    const idx = content.indexOf(marker, pos);
    if (idx === -1) break;
    let i = idx + marker.length;
    const n = content.length;

    while (i < n) {
      while (i < n && (content[i] === ' ' || content[i] === '\t' || content[i] === '\r' || content[i] === '\n' || content[i] === ',')) {
        i++;
      }
      if (i >= n || content[i] === ';') {
        i++;
        break;
      }
      if (content[i] !== '(') break;
      i++;
      const vals: (string | null)[] = [];

      while (i < n) {
        while (i < n && (content[i] === ' ' || content[i] === '\t' || content[i] === '\r' || content[i] === '\n')) {
          i++;
        }
        if (content[i] === "'") {
          i++;
          let s = '';
          while (i < n) {
            const ch = content[i];
            if (ch === '\\') {
              i++;
              if (i < n) {
                const esc = content[i];
                if (esc === 'n') s += '\n';
                else if (esc === 'r') s += '\r';
                else if (esc === 't') s += '\t';
                else if (esc === '\\') s += '\\';
                else if (esc === "'") s += "'";
                else if (esc === '"') s += '"';
                else if (esc === '0') s += '';
                else s += esc;
                i++;
              }
            } else if (ch === "'") {
              i++;
              break;
            } else {
              s += ch;
              i++;
            }
          }
          vals.push(s);
        } else {
          let j = i;
          while (j < n && content[j] !== ',' && content[j] !== ')') j++;
          const tok = content.slice(i, j).trim();
          vals.push(tok === 'NULL' ? null : tok);
          i = j;
        }
        while (i < n && (content[i] === ' ' || content[i] === '\t' || content[i] === '\r' || content[i] === '\n')) {
          i++;
        }
        if (i < n && content[i] === ',') {
          i++;
        } else if (i < n && content[i] === ')') {
          i++;
          break;
        }
      }

      const rec: Record<string, string | null> = {};
      for (let c = 0; c < cols.length; c++) {
        rec[cols[c]] = c < vals.length ? vals[c] : null;
      }
      rows.push(rec);
    }
    pos = i;
  }

  return rows;
}

function mapInvoiceStatus(statusId: string | null, isDeleted: boolean, balancePaise: number, paidPaise: number): string {
  if (isDeleted) return 'cancelled';
  switch (statusId) {
    case '1':
      return 'draft';
    case '2':
      return balancePaise <= 0 && paidPaise > 0 ? 'paid' : 'sent';
    case '3':
      return 'partial';
    case '4':
      return 'paid';
    case '5':
    case '6':
      return 'cancelled';
    default:
      return balancePaise <= 0 ? 'paid' : 'sent';
  }
}

function mapQuoteStatus(statusId: string | null, isDeleted: boolean, hasInvoice: boolean): string {
  if (isDeleted) return 'cancelled';
  if (hasInvoice || statusId === '4') return 'converted';
  switch (statusId) {
    case '1':
      return 'draft';
    case '2':
      return 'sent';
    case '3':
      return 'approved';
    case '-1':
    case '-2':
      return 'cancelled';
    default:
      return 'draft';
  }
}

function run() {
  console.log(`Reading backup: ${SQL_BACKUP_PATH}`);
  const sqlContent = fs.readFileSync(SQL_BACKUP_PATH, 'utf8');

  const companies = parseInsertRows(sqlContent, 'companies').filter((r) => r.id === TARGET_COMPANY_ID);
  const company = companies[0];
  if (!company) {
    throw new Error(`Company id=${TARGET_COMPANY_ID} not found in SQL dump`);
  }
  const companySettings = JSON.parse(company.settings || '{}');

  const clients = parseInsertRows(sqlContent, 'clients').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const contacts = parseInsertRows(sqlContent, 'client_contacts').filter(
    (r) => r.company_id === TARGET_COMPANY_ID
  );
  const products = parseInsertRows(sqlContent, 'products').filter(
    (r) => r.company_id === TARGET_COMPANY_ID
  );
  const quotes = parseInsertRows(sqlContent, 'quotes').filter((r) => r.company_id === TARGET_COMPANY_ID);
  const invoices = parseInsertRows(sqlContent, 'invoices').filter(
    (r) => r.company_id === TARGET_COMPANY_ID
  );
  const payments = parseInsertRows(sqlContent, 'payments').filter(
    (r) => r.company_id === TARGET_COMPANY_ID
  );
  const validPaymentIds = new Set(payments.map((p) => p.id!));
  const validInvoiceIds = new Set(invoices.map((i) => i.id!));
  const paymentables = parseInsertRows(sqlContent, 'paymentables').filter(
    (r) =>
      r.paymentable_type === 'invoices' &&
      r.payment_id &&
      r.paymentable_id &&
      validPaymentIds.has(r.payment_id) &&
      validInvoiceIds.has(r.paymentable_id)
  );
  const ledgers = parseInsertRows(sqlContent, 'company_ledgers').filter(
    (r) => r.company_id === TARGET_COMPANY_ID
  );

  // Build map: quote legacy_id -> invoice legacy_id (from quotes.invoice_id)
  const quoteToInvoice = new Map<string, string>();
  const invoiceToQuote = new Map<string, string>();
  for (const qt of quotes) {
    if (qt.invoice_id && validInvoiceIds.has(qt.invoice_id)) {
      quoteToInvoice.set(qt.id!, qt.invoice_id);
      invoiceToQuote.set(qt.invoice_id, qt.id!);
    }
  }

  // Build product lookup by lowercase name
  const productByName = new Map<string, string>();
  for (const p of products) {
    if (p.product_key) productByName.set(p.product_key.trim().toLowerCase(), detId('prod', p.id!));
  }

  // Clean GSTIN prefix if present ("GST: 14AMIPK7007K1Z1" -> "14AMIPK7007K1Z1")
  const rawGstin = String(companySettings.vat_number || '14AMIPK7007K1Z1');
  const gstin = rawGstin.replace(/^GST\s*:\s*/i, '').trim();

  // Compute primary phone per client from client_contacts when clients.phone is missing
  const fallbackPhoneByClient = new Map<string, string>();
  for (const ct of contacts) {
    if (ct.client_id && ct.phone && !fallbackPhoneByClient.has(ct.client_id)) {
      fallbackPhoneByClient.set(ct.client_id, ct.phone.trim());
    }
  }

  const statements: string[] = [];

  // 1. Settings
  const nowIso = new Date().toISOString();
  statements.push(
    `UPDATE settings SET ` +
      `business_name = ${sqlVal(companySettings.name || 'TWINKLE LITTLE TART')}, ` +
      `address1 = ${sqlVal(companySettings.address1 || 'Lalambung Takhellambam Leikai')}, ` +
      `address2 = ${sqlVal(companySettings.address2 || '')}, ` +
      `city = ${sqlVal(companySettings.city || 'Imphal')}, ` +
      `state = ${sqlVal(companySettings.state || 'Manipur')}, ` +
      `state_code = '14', ` +
      `postal_code = ${sqlVal(companySettings.postal_code || '795001')}, ` +
      `country = 'India', ` +
      `phone = ${sqlVal(companySettings.phone || '+918974824127')}, ` +
      `email = ${sqlVal(companySettings.email || '')}, ` +
      `website = ${sqlVal(companySettings.website || '')}, ` +
      `gstin = ${sqlVal(gstin)}, ` +
      `gst_regime = 'composition', ` +
      `invoice_number_pattern = ${sqlVal(companySettings.invoice_number_pattern || 'TLT{$year}{$counter}{$date:d}')}, ` +
      `invoice_number_counter = ${Number(companySettings.invoice_number_counter || 1062)}, ` +
      `quote_number_counter = ${Number(companySettings.quote_number_counter || 36)}, ` +
      `payment_number_counter = ${Number(companySettings.payment_number_counter || 1072)}, ` +
      `client_number_counter = ${Number(companySettings.client_number_counter || 272)}, ` +
      `updated_at = ${sqlVal(nowIso)} ` +
      `WHERE id = 1;`
  );

  // 2. Clients
  for (const c of clients) {
    const id = detId('cli', c.id!);
    const phone = (c.phone && c.phone.trim()) || fallbackPhoneByClient.get(c.id!) || null;
    const isDeleted = c.is_deleted === '1' || Boolean(c.deleted_at);
    const createdAt = c.created_at || nowIso;
    const updatedAt = c.updated_at || createdAt;
    statements.push(
      `INSERT OR IGNORE INTO clients ` +
        `(id, legacy_id, number, name, phone, email, address1, city, state, postal_code, gstin, private_notes, balance_paise, paid_to_date_paise, deleted_at, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(c.id)}, ${sqlVal(c.number || c.id!)}, ${sqlVal(c.name || 'Unnamed Client')}, ` +
        `${sqlVal(phone)}, NULL, ${sqlVal(c.address1 || null)}, ${sqlVal(c.city || null)}, ` +
        `${sqlVal(c.state || null)}, ${sqlVal(c.postal_code || null)}, ${sqlVal(c.vat_number || null)}, ` +
        `${sqlVal(c.private_notes || null)}, ${toPaise(c.balance)}, ${toPaise(c.paid_to_date)}, ` +
        `${sqlVal(isDeleted ? c.deleted_at || updatedAt : null)}, ${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );
  }

  // 3. Client Contacts
  for (const ct of contacts) {
    const id = detId('ctc', ct.id!);
    const createdAt = ct.created_at || nowIso;
    const updatedAt = ct.updated_at || createdAt;
    statements.push(
      `INSERT OR IGNORE INTO client_contacts ` +
        `(id, legacy_id, client_id, first_name, last_name, phone, email, is_primary, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(ct.id)}, ${sqlVal(detId('cli', ct.client_id!))}, ` +
        `${sqlVal(ct.first_name || null)}, ${sqlVal(ct.last_name || null)}, ` +
        `${sqlVal(ct.phone || null)}, ${sqlVal(ct.email || null)}, ${ct.is_primary === '1' ? 1 : 0}, ` +
        `${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );
  }

  // 4. Products
  for (const p of products) {
    const id = detId('prod', p.id!);
    const isDeleted = p.is_deleted === '1' || Boolean(p.deleted_at);
    const createdAt = p.created_at || nowIso;
    const updatedAt = p.updated_at || createdAt;
    const qty = parseFloat(p.quantity || '1');
    statements.push(
      `INSERT OR IGNORE INTO products ` +
        `(id, legacy_id, name, notes, price_paise, default_qty, tag, hsn_code, deleted_at, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(p.id)}, ${sqlVal(p.product_key || 'Item')}, ${sqlVal(p.notes || null)}, ` +
        `${toPaise(p.price)}, ${Number.isFinite(qty) && qty > 0 ? qty : 1}, ${sqlVal(p.custom_value1 || null)}, NULL, ` +
        `${sqlVal(isDeleted ? p.deleted_at || updatedAt : null)}, ${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );
  }

  // 5. Quotes & quote_items (insert converted_invoice_id after invoices)
  let quoteItemCount = 0;
  for (const qt of quotes) {
    const id = detId('qt', qt.id!);
    const isDeleted = qt.is_deleted === '1' || Boolean(qt.deleted_at);
    const convertedInvLegacy = quoteToInvoice.get(qt.id!) ?? null;
    const status = mapQuoteStatus(qt.status_id, isDeleted, Boolean(convertedInvLegacy));
    let rawItems: any[] = [];
    try {
      rawItems = JSON.parse(qt.line_items || '[]');
    } catch {
      rawItems = [];
    }
    const subtotalPaise = rawItems.reduce(
      (sum, it) => sum + toPaise(it.line_total ?? Number(it.cost || 0) * Number(it.quantity || 0)),
      0
    );
    const discountValue = parseFloat(qt.discount || '0') || 0;
    const isAmountDisc = qt.is_amount_discount === '1' ? 1 : 0;
    const totalPaise = toPaise(qt.amount);
    const discountPaise = Math.max(0, subtotalPaise - totalPaise);
    const createdAt = qt.created_at || nowIso;
    const updatedAt = qt.updated_at || createdAt;
    const issueDate = (qt.date || createdAt).slice(0, 10);

    statements.push(
      `INSERT OR IGNORE INTO quotes ` +
        `(id, legacy_id, client_id, converted_invoice_id, number, status, issue_date, valid_until, subtotal_paise, discount_value, is_amount_discount, discount_paise, total_paise, deposit_requested_paise, public_notes, private_notes, terms, share_token, deleted_at, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(qt.id)}, ${sqlVal(detId('cli', qt.client_id!))}, ` +
        `${convertedInvLegacy ? sqlVal(detId('inv', convertedInvLegacy)) : 'NULL'}, ` +
        `${sqlVal(qt.number || qt.id!)}, ${sqlVal(status)}, ${sqlVal(issueDate)}, ` +
        `${sqlVal(qt.due_date ? qt.due_date.slice(0, 10) : null)}, ${subtotalPaise}, ${discountValue}, ${isAmountDisc}, ` +
        `${discountPaise}, ${totalPaise}, ${toPaise(qt.partial)}, ` +
        `${sqlVal(qt.public_notes || null)}, ${sqlVal(qt.private_notes || null)}, ${sqlVal(qt.terms || null)}, ` +
        `${sqlVal(detShareToken('q', qt.id!))}, ${sqlVal(isDeleted ? qt.deleted_at || updatedAt : null)}, ` +
        `${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );

    rawItems.forEach((it, idx) => {
      quoteItemCount++;
      const qiId = `${id}_i${idx}`;
      const name = String(it.product_key || 'Item');
      const prodId = productByName.get(name.trim().toLowerCase()) ?? null;
      const unitPaise = toPaise(it.cost);
      const qty = parseFloat(String(it.quantity ?? 1)) || 0;
      const lineTotal = toPaise(it.line_total ?? Number(it.cost || 0) * qty);
      statements.push(
        `INSERT OR IGNORE INTO quote_items ` +
          `(id, quote_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, line_total_paise) VALUES (` +
          `${sqlVal(qiId)}, ${sqlVal(id)}, ${sqlVal(prodId)}, ${idx}, ${sqlVal(name)}, ${sqlVal(it.notes || null)}, ` +
          `${unitPaise}, ${qty}, ${sqlVal(it.custom_value1 || null)}, ${lineTotal});`
      );
    });
  }

  // 6. Invoices & invoice_items
  let invoiceItemCount = 0;
  let totalInvoicePaiseAll = 0;
  let totalInvoicePaiseActive = 0;
  let totalBalancePaiseActive = 0;
  for (const inv of invoices) {
    const id = detId('inv', inv.id!);
    const isDeleted = inv.is_deleted === '1' || Boolean(inv.deleted_at);
    const totalPaise = toPaise(inv.amount);
    const balancePaise = toPaise(inv.balance);
    const paidPaise =
      inv.paid_to_date !== null && inv.paid_to_date !== undefined && inv.paid_to_date !== ''
        ? toPaise(inv.paid_to_date)
        : Math.max(0, totalPaise - balancePaise);

    totalInvoicePaiseAll += totalPaise;
    if (!isDeleted) {
      totalInvoicePaiseActive += totalPaise;
      totalBalancePaiseActive += balancePaise;
    }

    const status = mapInvoiceStatus(inv.status_id, isDeleted, balancePaise, paidPaise);
    let rawItems: any[] = [];
    try {
      rawItems = JSON.parse(inv.line_items || '[]');
    } catch {
      rawItems = [];
    }
    const subtotalPaise = rawItems.reduce(
      (sum, it) => sum + toPaise(it.line_total ?? Number(it.cost || 0) * Number(it.quantity || 0)),
      0
    );
    const discountValue = parseFloat(inv.discount || '0') || 0;
    const isAmountDisc = inv.is_amount_discount === '1' ? 1 : 0;
    const discountPaise = Math.max(0, subtotalPaise - totalPaise);
    const linkedQuoteLegacy = invoiceToQuote.get(inv.id!) ?? null;
    const createdAt = inv.created_at || nowIso;
    const updatedAt = inv.updated_at || createdAt;
    const issueDate = (inv.date || createdAt).slice(0, 10);

    statements.push(
      `INSERT OR IGNORE INTO invoices ` +
        `(id, legacy_id, client_id, quote_id, number, status, issue_date, due_date, subtotal_paise, discount_value, is_amount_discount, discount_paise, tax_mode, total_paise, deposit_requested_paise, paid_paise, balance_paise, tag, event_name, public_notes, private_notes, terms, share_token, deleted_at, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(inv.id)}, ${sqlVal(detId('cli', inv.client_id!))}, ` +
        `${linkedQuoteLegacy ? sqlVal(detId('qt', linkedQuoteLegacy)) : 'NULL'}, ` +
        `${sqlVal(inv.number || inv.id!)}, ${sqlVal(status)}, ${sqlVal(issueDate)}, ` +
        `${sqlVal(inv.due_date ? inv.due_date.slice(0, 10) : null)}, ${subtotalPaise}, ${discountValue}, ${isAmountDisc}, ` +
        `${discountPaise}, 'composition', ${totalPaise}, ${toPaise(inv.partial)}, ${paidPaise}, ${balancePaise}, ` +
        `${sqlVal(inv.custom_value1 || null)}, ${sqlVal(inv.custom_value2 || null)}, ` +
        `${sqlVal(inv.public_notes || null)}, ${sqlVal(inv.private_notes || null)}, ${sqlVal(inv.terms || null)}, ` +
        `${sqlVal(detShareToken('i', inv.id!))}, ${sqlVal(isDeleted ? inv.deleted_at || updatedAt : null)}, ` +
        `${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );

    rawItems.forEach((it, idx) => {
      invoiceItemCount++;
      const iiId = `${id}_i${idx}`;
      const name = String(it.product_key || 'Item');
      const prodId = productByName.get(name.trim().toLowerCase()) ?? null;
      const unitPaise = toPaise(it.cost);
      const qty = parseFloat(String(it.quantity ?? 1)) || 0;
      const lineTotal = toPaise(it.line_total ?? Number(it.cost || 0) * qty);
      statements.push(
        `INSERT OR IGNORE INTO invoice_items ` +
          `(id, invoice_id, product_id, sort_order, name, notes, unit_price_paise, quantity, tag, hsn_code, tax_rate_bps, line_total_paise) VALUES (` +
          `${sqlVal(iiId)}, ${sqlVal(id)}, ${sqlVal(prodId)}, ${idx}, ${sqlVal(name)}, ${sqlVal(it.notes || null)}, ` +
          `${unitPaise}, ${qty}, ${sqlVal(it.custom_value1 || null)}, NULL, 0, ${lineTotal});`
      );
    });
  }

  // 7. Payments
  let totalPaymentPaiseAll = 0;
  let totalPaymentPaiseActive = 0;
  for (const p of payments) {
    const id = detId('pay', p.id!);
    const isDeleted = p.is_deleted === '1' || Boolean(p.deleted_at);
    const amountPaise = toPaise(p.amount);
    totalPaymentPaiseAll += amountPaise;
    if (!isDeleted) totalPaymentPaiseActive += amountPaise;
    const createdAt = p.created_at || nowIso;
    const updatedAt = p.updated_at || createdAt;
    const payDate = (p.date || createdAt).slice(0, 10);
    const mode = p.type_id === '2' ? 'cash' : 'other';

    statements.push(
      `INSERT OR IGNORE INTO payments ` +
        `(id, legacy_id, client_id, number, amount_paise, applied_paise, payment_date, mode, reference, notes, share_token, deleted_at, created_at, updated_at) VALUES (` +
        `${sqlVal(id)}, ${Number(p.id)}, ${sqlVal(detId('cli', p.client_id!))}, ${sqlVal(p.number || p.id!)}, ` +
        `${amountPaise}, ${toPaise(p.applied)}, ${sqlVal(payDate)}, ${sqlVal(mode)}, ` +
        `${sqlVal(p.transaction_reference || null)}, ${sqlVal(p.private_notes || null)}, ` +
        `${sqlVal(detShareToken('r', p.id!))}, ${sqlVal(isDeleted ? p.deleted_at || updatedAt : null)}, ` +
        `${sqlVal(createdAt)}, ${sqlVal(updatedAt)});`
    );
  }

  // 8. Payment allocations
  for (const pa of paymentables) {
    const id = detId('pa', pa.id!);
    statements.push(
      `INSERT OR IGNORE INTO payment_allocations ` +
        `(id, legacy_id, payment_id, invoice_id, amount_paise, deleted_at, created_at) VALUES (` +
        `${sqlVal(id)}, ${Number(pa.id)}, ${sqlVal(detId('pay', pa.payment_id!))}, ` +
        `${sqlVal(detId('inv', pa.paymentable_id!))}, ${toPaise(pa.amount)}, ` +
        `${sqlVal(pa.deleted_at || null)}, ${sqlVal(pa.created_at || nowIso)});`
    );
  }

  // 9. Ledger entries
  for (const l of ledgers) {
    const id = detId('led', l.id!);
    const rawType = (l.company_ledgerable_type || '').toLowerCase();
    const entityType = rawType.includes('invoice')
      ? 'invoice'
      : rawType.includes('payment')
        ? 'payment'
        : rawType.includes('credit')
          ? 'credit'
          : 'other';
    const entityId =
      entityType === 'invoice'
        ? detId('inv', l.company_ledgerable_id || '0')
        : entityType === 'payment'
          ? detId('pay', l.company_ledgerable_id || '0')
          : String(l.company_ledgerable_id || '');
    statements.push(
      `INSERT OR IGNORE INTO ledger_entries ` +
        `(id, legacy_id, client_id, entity_type, entity_id, adjustment_paise, balance_after_paise, notes, created_at) VALUES (` +
        `${sqlVal(id)}, ${Number(l.id)}, ${sqlVal(detId('cli', l.client_id!))}, ` +
        `${sqlVal(entityType)}, ${sqlVal(entityId)}, ${toPaise(l.adjustment)}, ${toPaise(l.balance)}, ` +
        `${sqlVal(l.notes || null)}, ${sqlVal(l.created_at || nowIso)});`
    );
  }

  // Write chunks
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const chunkFiles: string[] = [];
  for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
    const slice = statements.slice(i, i + CHUNK_SIZE);
    const chunkIdx = String(chunkFiles.length + 1).padStart(3, '0');
    const filename = `chunk_${chunkIdx}.sql`;
    const fullPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(fullPath, slice.join('\n') + '\n', 'utf8');
    chunkFiles.push(fullPath);
  }

  const manifest = {
    source: SQL_BACKUP_PATH,
    generatedAt: nowIso,
    counts: {
      clients: clients.length,
      client_contacts: contacts.length,
      products: products.length,
      quotes: quotes.length,
      quote_items: quoteItemCount,
      invoices: invoices.length,
      invoice_items: invoiceItemCount,
      payments: payments.length,
      payment_allocations: paymentables.length,
      ledger_entries: ledgers.length,
    },
    totals_paise: {
      invoices_all: totalInvoicePaiseAll,
      invoices_active: totalInvoicePaiseActive,
      invoice_balance_active: totalBalancePaiseActive,
      payments_all: totalPaymentPaiseAll,
      payments_active: totalPaymentPaiseActive,
    },
    chunks: chunkFiles.map((f) => path.basename(f)),
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');

  console.log('Generated SQL chunks:', chunkFiles.length, 'total statements:', statements.length);
  console.log('Counts:', manifest.counts);
  console.log('Totals (paise):', manifest.totals_paise);

  if (process.argv.includes('--apply-local')) {
    console.log('\nApplying chunks to local D1 (tlt-billing)...');
    for (let idx = 0; idx < chunkFiles.length; idx++) {
      const file = chunkFiles[idx];
      process.stdout.write(`  [${idx + 1}/${chunkFiles.length}] ${path.basename(file)}... `);
      execFileSync('npx', ['wrangler', 'd1', 'execute', 'tlt-billing', '--local', '--file', file], {
        stdio: 'pipe',
      });
      console.log('OK');
    }
    console.log('Local D1 import complete!');
  }
}

// Run only when executed directly
if (process.argv[1] && process.argv[1].includes('migrate-ninja')) {
  run();
}
