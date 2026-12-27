import { Hono } from 'hono';
import type { AppEnv, Env } from './types';
import { runBackupToR2 } from './lib/backup';
import authRoutes from './routes/auth';
import settingsRoutes from './routes/settings';
import dashboardRoutes from './routes/dashboard';
import clientRoutes from './routes/clients';
import productRoutes from './routes/products';
import invoiceRoutes from './routes/invoices';
import quoteRoutes from './routes/quotes';
import paymentRoutes from './routes/payments';
import expenseRoutes from './routes/expenses';
import reportRoutes from './routes/reports';
import auditRoutes from './routes/audit';
import backupRoutes from './routes/backups';
import publicRoutes from './routes/public';

const app = new Hono<AppEnv>();

// Global security headers
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  try {
    if (new URL(c.req.url).protocol === 'https:') {
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
  } catch {
    // Ignore URL parse issues
  }
});

// Same-origin CSRF check on state-changing API requests
app.use('/api/*', async (c, next) => {
  const method = c.req.method;
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    const reqOrigin = c.req.header('origin');
    const referer = c.req.header('referer');
    const source = reqOrigin || referer;
    if (source) {
      let sourceOrigin: string | null = null;
      try {
        sourceOrigin = new URL(source).origin;
      } catch {
        return c.json({ error: 'Cross-origin request blocked' }, 403);
      }
      const expectedOrigin = new URL(c.req.url).origin;
      if (sourceOrigin !== expectedOrigin) {
        return c.json({ error: 'Cross-origin request blocked' }, 403);
      }
    }
  }
  await next();
});

app.onError((err, c) => {
  console.error('Unhandled worker error:', err);
  const message = err?.message || '';
  if (message.includes('UNIQUE constraint failed')) {
    return c.json({ error: 'A record with that unique number or code already exists.' }, 409);
  }
  return c.json({ error: 'Internal server error' }, 500);
});

app.get('/api/health', (c) => c.json({ ok: true, service: 'billing' }));

app.route('/api/auth', authRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/clients', clientRoutes);
app.route('/api/products', productRoutes);
app.route('/api/invoices', invoiceRoutes);
app.route('/api/quotes', quoteRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/expenses', expenseRoutes);
app.route('/api/reports', reportRoutes);
app.route('/api/audit', auditRoutes);
app.route('/api/backups', backupRoutes);

app.route('/p', publicRoutes);

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Frontend assets not built yet. Run Vite dev server on :5173.', 404);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runBackupToR2(env, 'scheduled'));
  },
};
