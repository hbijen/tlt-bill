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
