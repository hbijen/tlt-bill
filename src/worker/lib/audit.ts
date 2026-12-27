import type { AuthUser } from '../types';
import { generateId } from './crypto';

export async function logAudit(
  db: D1Database,
  actor: AuthUser | null | undefined,
  entry: {
    action: string;
    entityType: 'invoice' | 'quote' | 'payment' | 'expense' | 'client' | 'product' | 'user' | 'session' | 'settings' | 'backup';
    entityId?: string | null;
    summary: string;
  }
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (id, actor_user_id, actor_label, actor_role, action, entity_type, entity_id, summary, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE COALESCE((SELECT audit_retention_months FROM settings WHERE id = 1), 6) != 0`
      )
      .bind(
        generateId(),
        actor?.id ?? null,
        actor?.label ?? 'System',
        actor?.role ?? 'system',
        entry.action,
        entry.entityType,
        entry.entityId ?? null,
        entry.summary.slice(0, 300),
        new Date().toISOString()
      )
      .run();
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}
