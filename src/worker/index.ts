import { Hono } from 'hono';
import type { AppEnv } from './types';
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
import publicRoutes from './routes/public';

const app = new Hono<AppEnv>();

app.onError((err, c) => {
  console.error('Unhandled worker error:', err);
  const message = err?.message || 'Internal server error';
  if (message.includes('UNIQUE constraint failed')) {
    return c.json({ error: 'A record with that unique number or code already exists.' }, 409);
  }
  return c.json({ error: message }, 500);
});

app.get('/api/health', (c) => c.json({ ok: true, service: 'tlt-billing' }));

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

app.route('/p', publicRoutes);

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Frontend assets not built yet. Run Vite dev server on :5173.', 404);
});

export default app;
