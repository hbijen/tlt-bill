import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { requireAuth, requireSuperadmin } from '../middleware/auth';
import { runBackupToR2 } from '../lib/backup';

const backups = new Hono<AppEnv>();

backups.use('*', requireAuth, requireSuperadmin);

backups.get('/', async (c) => {
  const [listed, settingsRow] = await Promise.all([
    c.env.STORAGE.list({
      prefix: 'backups/',
      limit: 100,
      include: ['customMetadata'],
    }),
    c.env.DB.prepare(
      `SELECT backup_retention_count, last_backup_at, last_backup_checked_at FROM settings WHERE id = 1`
    ).first<{
      backup_retention_count: number | null;
      last_backup_at: string | null;
      last_backup_checked_at: string | null;
    }>(),
  ]);

  const items = (listed.objects ?? [])
    .map((obj) => ({
      key: obj.key,
      size: obj.size,
      uploaded: obj.uploaded.toISOString(),
      trigger: obj.customMetadata?.trigger ?? 'scheduled',
      totalRows: Number(obj.customMetadata?.totalRows ?? 0),
    }))
    .sort((a, b) => {
      const cmp = b.uploaded.localeCompare(a.uploaded);
      if (cmp !== 0) return cmp;
      return b.key.localeCompare(a.key);
    });

  return c.json({
    backups: items,
    meta: {
      backup_retention_count: settingsRow?.backup_retention_count ?? 5,
      last_backup_at: settingsRow?.last_backup_at ?? null,
      last_backup_checked_at: settingsRow?.last_backup_checked_at ?? null,
    },
  });
});

backups.post('/run', async (c) => {
  let body: { force?: boolean; trigger?: 'manual' | 'scheduled' } = {};
  try {
    const text = await c.req.text();
    if (text.trim()) {
      body = JSON.parse(text);
    }
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const trigger = body.trigger === 'scheduled' ? 'scheduled' : 'manual';
  const force = typeof body.force === 'boolean' ? body.force : trigger === 'manual';

  const result = await runBackupToR2(c.env, trigger, c.get('user'), { force });
  return c.json({ backup: result }, result.skipped ? 200 : 201);
});

backups.get('/download', async (c) => {
  const key = (c.req.query('key') ?? '').trim();
  if (!key.startsWith('backups/') || key.includes('..')) {
    return c.json({ error: 'Invalid backup key' }, 400);
  }
  const obj = await c.env.STORAGE.get(key);
  if (!obj) {
    return c.json({ error: 'Backup not found' }, 404);
  }
  const filename = key.split('/').pop() || 'backup.json';
  const headers = new Headers();
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set(
    'content-disposition',
    `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
  );
  headers.set('cache-control', 'no-store');
  return new Response(obj.body, { status: 200, headers });
});

export default backups;
