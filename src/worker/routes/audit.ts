import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAdminOrSuperadmin, requireAuth } from '../middleware/auth';

const audit = new Hono<AppEnv>();

audit.use('*', requireAuth, requireAdminOrSuperadmin);

audit.get('/', async (c) => {
  const entityType = (c.req.query('entityType') ?? '').trim();
  const q = (c.req.query('q') ?? '').trim();
  const limit = Math.min(250, Math.max(1, Number(c.req.query('limit') ?? 100)));

  const conds: string[] = [];
  const params: unknown[] = [];
  if (entityType && entityType !== 'all') {
    conds.push('entity_type = ?');
    params.push(entityType);
  }
  if (q) {
    conds.push('(summary LIKE ? OR actor_label LIKE ? OR action LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = await c.env.DB.prepare(
    `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC LIMIT ?`
  )
    .bind(...params, limit)
    .all();

  return c.json({ logs: rows.results ?? [] });
});

export default audit;
