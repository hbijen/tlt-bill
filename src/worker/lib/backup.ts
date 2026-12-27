import type { AuthUser, Env } from '../types';
import { logAudit } from './audit';

const BACKUP_TABLES = [
  'settings',
  'users',
  'invite_codes',
  'clients',
  'client_contacts',
  'products',
  'quotes',
  'quote_items',
  'invoices',
  'invoice_items',
  'payments',
  'payment_allocations',
  'ledger_entries',
  'expenses',
  'recurring_expenses',
  'audit_logs',
] as const;

export interface BackupRunOptions {
  force?: boolean;
}

export type BackupResult =
  | {
      skipped: true;
      reason: string;
      dataVersion: number;
      checkedAt: string;
      auditPrunedCount: number;
    }
  | {
      skipped: false;
      key: string;
      size: number;
      createdAt: string;
      trigger: 'scheduled' | 'manual';
      totalRows: number;
      counts: Record<string, number>;
      prunedCount: number;
      auditPrunedCount: number;
      dataVersion: number;
      retentionCount: number;
    };

function clampRetentionCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(100, Math.floor(n)));
}

function clampAuditRetentionMonths(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 6;
  const intVal = Math.trunc(n);
  if (intVal <= -1) return -1;
  if (intVal === 0) return 0;
  return Math.min(120, intVal);
}

export async function runBackupToR2(
  env: Env,
  trigger: 'scheduled' | 'manual',
  actor?: AuthUser,
  options?: BackupRunOptions
): Promise<BackupResult> {
  const now = new Date();
  const createdAt = now.toISOString();

  // Single 1-row check — zero table scans on unchanged days
  const settingsRow = await env.DB.prepare(
    `SELECT backup_retention_count, data_version, last_backup_version, audit_retention_months
     FROM settings WHERE id = 1`
  ).first<{
    backup_retention_count: number | null;
    data_version: number | null;
    last_backup_version: number | null;
    audit_retention_months: number | null;
  }>();

  const retentionCount = clampRetentionCount(settingsRow?.backup_retention_count ?? 5);
  const dataVersion = Number(settingsRow?.data_version ?? 1);
  const lastBackupVersion = Number(settingsRow?.last_backup_version ?? 0);
  const auditRetentionMonths = clampAuditRetentionMonths(
    settingsRow?.audit_retention_months ?? 6
  );

  // On daily cron tick, clean up old audit logs (if configured > 0), expired rate limits, and old revoked sessions
  let auditPrunedCount = 0;
  if (trigger === 'scheduled') {
    try {
      const cleanupStmts: D1PreparedStatement[] = [];
      let auditStmtIndex = -1;

      if (auditRetentionMonths > 0) {
        const cutoff = new Date(now);
        cutoff.setUTCMonth(cutoff.getUTCMonth() - auditRetentionMonths);
        auditStmtIndex = cleanupStmts.length;
        cleanupStmts.push(
          env.DB.prepare(`DELETE FROM audit_logs WHERE created_at < ?`).bind(cutoff.toISOString())
        );
      }

      const rateLimitCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
      cleanupStmts.push(
        env.DB.prepare(
          `DELETE FROM login_rate_limits
           WHERE (locked_until IS NULL AND window_start < ?)
              OR (locked_until IS NOT NULL AND locked_until < ?)`
        ).bind(rateLimitCutoff, createdAt)
      );

      const revokedSessionCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      cleanupStmts.push(
        env.DB.prepare(
          `DELETE FROM sessions WHERE revoked_at IS NOT NULL AND revoked_at < ?`
        ).bind(revokedSessionCutoff)
      );

      const cleanupResults = await env.DB.batch(cleanupStmts);
      if (auditStmtIndex >= 0) {
        auditPrunedCount = Number(cleanupResults[auditStmtIndex]?.meta?.changes ?? 0);
      }
    } catch (err) {
      console.error('Scheduled cleanup failed:', err);
    }
  }

  if (trigger === 'scheduled' && !options?.force && dataVersion <= lastBackupVersion) {
    await env.DB.prepare(`UPDATE settings SET last_backup_checked_at = ? WHERE id = 1`)
      .bind(createdAt)
      .run();

    return {
      skipped: true,
      reason: 'No changes since last backup',
      dataVersion,
      checkedAt: createdAt,
      auditPrunedCount,
    };
  }

  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  let totalRows = 0;

  for (const tbl of BACKUP_TABLES) {
    const res = await env.DB.prepare(`SELECT * FROM ${tbl}`).all();
    const rows = res.results ?? [];
    tables[tbl] = rows;
    counts[tbl] = rows.length;
    totalRows += rows.length;
  }

  const datePart = createdAt.slice(0, 10);
  const stamp = createdAt.replace(/[:.]/g, '-');
  const key = `backups/${datePart}/d1-backup-${stamp}.json`;

  const payload = JSON.stringify({
    version: 1,
    createdAt,
    trigger,
    dataVersion,
    counts,
    totalRows,
    tables,
  });

  const bodyBytes = new TextEncoder().encode(payload);
  await env.STORAGE.put(key, bodyBytes, {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8',
      contentDisposition: `attachment; filename="d1-backup-${stamp}.json"`,
    },
    customMetadata: {
      trigger,
      createdAt,
      totalRows: String(totalRows),
      dataVersion: String(dataVersion),
    },
  });

  // Prune backups beyond retentionCount (keep newest N snapshots)
  let prunedCount = 0;
  try {
    const listLimit = Math.min(500, Math.max(50, retentionCount + 25));
    const listed = await env.STORAGE.list({ prefix: 'backups/', limit: listLimit });
    const byKey = new Map<string, number>();
    for (const obj of listed.objects ?? []) {
      byKey.set(obj.key, obj.uploaded.getTime());
    }
    if (!byKey.has(key)) {
      byKey.set(key, now.getTime());
    }
    const sorted = Array.from(byKey.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return b[0].localeCompare(a[0]);
    });
    const toDelete = sorted.slice(retentionCount).map(([k]) => k);
    if (toDelete.length > 0) {
      await env.STORAGE.delete(toDelete);
      prunedCount = toDelete.length;
    }
  } catch (err) {
    console.error('Backup pruning failed:', err);
  }

  // Write the dataVersion captured before export so mid-backup writes stay ahead
  await env.DB.prepare(
    `UPDATE settings SET last_backup_version = ?, last_backup_at = ?, last_backup_checked_at = ? WHERE id = 1`
  )
    .bind(dataVersion, createdAt, createdAt)
    .run();

  await logAudit(env.DB, actor ?? null, {
    action: 'backup.create',
    entityType: 'backup',
    entityId: key,
    summary: `Created ${trigger} D1 backup (${totalRows} rows, v${dataVersion}${prunedCount ? `, pruned ${prunedCount} old` : ''})`,
  });

  return {
    skipped: false,
    key,
    size: bodyBytes.byteLength,
    createdAt,
    trigger,
    totalRows,
    counts,
    prunedCount,
    auditPrunedCount,
    dataVersion,
    retentionCount,
  };
}

const RESTORE_INSERT_ORDER = [
  'settings',
  'users',
  'invite_codes',
  'clients',
  'client_contacts',
  'products',
  'quotes',
  'quote_items',
  'invoices',
  'invoice_items',
  'payments',
  'payment_allocations',
  'ledger_entries',
  'recurring_expenses',
  'expenses',
  'audit_logs',
] as const;

const RESTORE_DELETE_ORDER = [
  'audit_logs',
  'expenses',
  'recurring_expenses',
  'ledger_entries',
  'payment_allocations',
  'payments',
  'invoice_items',
  'invoices',
  'quote_items',
  'quotes',
  'products',
  'client_contacts',
  'clients',
  'invite_codes',
  'sessions',
  'users',
  'settings',
] as const;

const VALID_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface RestoreResult {
  key: string;
  totalRows: number;
  counts: Record<string, number>;
  keptCurrentOwnerPassword: boolean;
  restoredOwnerLabel: string;
}

export class RestoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function restoreBackupFromR2(
  env: Env,
  key: string,
  actor: AuthUser,
  sessionId: string,
  options?: { keepCurrentOwnerPassword?: boolean }
): Promise<RestoreResult> {
  if (!key || !key.startsWith('backups/') || key.includes('..')) {
    throw new RestoreError('Invalid backup key', 400);
  }

  const obj = await env.STORAGE.get(key);
  if (!obj) {
    throw new RestoreError('Backup file not found in R2', 404);
  }

  let parsed: { tables?: Record<string, unknown> };
  try {
    parsed = JSON.parse(await obj.text());
  } catch {
    throw new RestoreError('Backup file is not valid JSON', 400);
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.tables || typeof parsed.tables !== 'object') {
    throw new RestoreError('Backup JSON is missing "tables" payload', 400);
  }

  const tablesData = parsed.tables;
  const rawUsers = Array.isArray(tablesData.users) ? (tablesData.users as Record<string, unknown>[]) : [];
  const restoredOwnerRaw = rawUsers.find((u) => u && u.role === 'superadmin');
  if (!restoredOwnerRaw || typeof restoredOwnerRaw.id !== 'string' || !restoredOwnerRaw.id) {
    throw new RestoreError('Backup is missing a valid Owner (superadmin) account', 400);
  }

  // Capture current active session & current Owner password hash BEFORE wiping tables
  const [currentSession, currentOwner, ...pragmaResults] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`).bind(sessionId),
    env.DB.prepare(`SELECT id, code_hash FROM users WHERE id = ?`).bind(actor.id),
    ...RESTORE_INSERT_ORDER.map((t) => env.DB.prepare(`PRAGMA table_info(${t})`)),
  ]);

  const sessionRow = (currentSession?.results?.[0] ?? null) as Record<string, unknown> | null;
  const currentOwnerRow = (currentOwner?.results?.[0] ?? null) as { id: string; code_hash: string | null } | null;

  const liveColumnsByTable = new Map<string, Set<string>>();
  RESTORE_INSERT_ORDER.forEach((tbl, idx) => {
    const cols = new Set<string>();
    const rows = (pragmaResults[idx]?.results ?? []) as { name?: string }[];
    for (const r of rows) {
      if (r.name && VALID_IDENT.test(r.name)) cols.add(r.name);
    }
    liveColumnsByTable.set(tbl, cols);
  });

  // Also capture live columns for sessions so re-linking works cleanly
  const sessColsRes = await env.DB.prepare(`PRAGMA table_info(sessions)`).all<{ name?: string }>();
  const sessCols = new Set<string>();
  for (const r of sessColsRes.results ?? []) {
    if (r.name && VALID_IDENT.test(r.name)) sessCols.add(r.name);
  }

  const keepCurrentOwnerPassword = Boolean(
    options?.keepCurrentOwnerPassword && currentOwnerRow?.code_hash
  );

  // Step A: Wipe all tables in child -> parent order
  await env.DB.batch(RESTORE_DELETE_ORDER.map((tbl) => env.DB.prepare(`DELETE FROM ${tbl}`)));

  // Helper to build chunked INSERT statements filtered to live columns
  const insertRows = async (
    tbl: string,
    rows: Record<string, unknown>[],
    allowedCols: Set<string>
  ): Promise<number> => {
    const stmts: D1PreparedStatement[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const cols = Object.keys(row).filter((k) => allowedCols.has(k));
      if (cols.length === 0) continue;
      const placeholders = cols.map(() => '?').join(', ');
      const values = cols.map((k) => (row[k] === undefined ? null : row[k]));
      stmts.push(
        env.DB.prepare(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`).bind(
          ...values
        )
      );
    }
    const CHUNK = 50;
    for (let i = 0; i < stmts.length; i += CHUNK) {
      await env.DB.batch(stmts.slice(i, i + CHUNK));
    }
    return stmts.length;
  };

  // Step B: Re-insert tables in parent -> child order
  const counts: Record<string, number> = {};
  let totalRows = 0;
  for (const tbl of RESTORE_INSERT_ORDER) {
    const rawList = Array.isArray(tablesData[tbl])
      ? (tablesData[tbl] as Record<string, unknown>[])
      : [];
    const rowsToInsert =
      tbl === 'users' && keepCurrentOwnerPassword && currentOwnerRow?.code_hash
        ? rawList.map((u) =>
            u && u.id === restoredOwnerRaw.id
              ? { ...u, code_hash: currentOwnerRow.code_hash }
              : u
          )
        : rawList;

    const inserted = await insertRows(tbl, rowsToInsert, liveColumnsByTable.get(tbl) ?? new Set());
    counts[tbl] = inserted;
    totalRows += inserted;

    // Immediately re-link the caller's active session to the restored Owner ID
    if (tbl === 'users' && sessionRow) {
      await insertRows(
        'sessions',
        [{ ...sessionRow, user_id: restoredOwnerRaw.id, revoked_at: null }],
        sessCols
      );
    }
  }

  // Step C: Sync last_backup_version = data_version so the next cron won't redundantly re-backup
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE settings SET last_backup_version = data_version, last_backup_at = ?, last_backup_checked_at = ? WHERE id = 1`
  )
    .bind(now, now)
    .run();

  const restoredOwnerLabel = String(restoredOwnerRaw.label ?? actor.label ?? 'Owner');
  await logAudit(
    env.DB,
    { id: restoredOwnerRaw.id, label: restoredOwnerLabel, role: 'superadmin' },
    {
      action: 'backup.restore',
      entityType: 'backup',
      entityId: key,
      summary: `Restored D1 backup (${totalRows} rows${keepCurrentOwnerPassword ? ', kept current Owner password' : ', restored original Owner password'})`,
    }
  );

  return {
    key,
    totalRows,
    counts,
    keptCurrentOwnerPassword: keepCurrentOwnerPassword,
    restoredOwnerLabel,
  };
}
