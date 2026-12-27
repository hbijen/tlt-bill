import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStatus } from './hooks/useApi';
import { Layout } from './components/Layout';

const SetupPage = lazy(() => import('./pages/SetupPage').then((m) => ({ default: m.SetupPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const PinGatePage = lazy(() => import('./pages/PinGatePage').then((m) => ({ default: m.PinGatePage })));
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const InvoicesPage = lazy(() =>
  import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage }))
);
const InvoiceFormPage = lazy(() =>
  import('./pages/InvoiceFormPage').then((m) => ({ default: m.InvoiceFormPage }))
);
const InvoiceDetailPage = lazy(() =>
  import('./pages/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage }))
);
const QuotesPage = lazy(() => import('./pages/QuotesPage').then((m) => ({ default: m.QuotesPage })));
const QuoteFormPage = lazy(() =>
  import('./pages/QuoteFormPage').then((m) => ({ default: m.QuoteFormPage }))
);
const QuoteDetailPage = lazy(() =>
  import('./pages/QuoteDetailPage').then((m) => ({ default: m.QuoteDetailPage }))
);
const PaymentsPage = lazy(() =>
  import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage }))
);
const PaymentDetailPage = lazy(() =>
  import('./pages/PaymentDetailPage').then((m) => ({ default: m.PaymentDetailPage }))
);
const ExpensesPage = lazy(() =>
  import('./pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const ClientsPage = lazy(() =>
  import('./pages/ClientsPage').then((m) => ({ default: m.ClientsPage }))
);
const ClientDetailPage = lazy(() =>
  import('./pages/ClientDetailPage').then((m) => ({ default: m.ClientDetailPage }))
);
const ProductsPage = lazy(() =>
  import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function PageLoader() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-[#7C6A5C] gap-2">
      <Loader2 className="w-5 h-5 animate-spin text-[#C65D3B]" />
      <span className="text-sm font-medium">Loading...</span>
    </div>
  );
}

export function App() {
  const { data, isLoading } = useAuthStatus();
  const branding = data?.branding;

  useEffect(() => {
    const title = branding?.app_name || branding?.business_name;
    if (title) {
      document.title = title;
    }
  }, [branding?.app_name, branding?.business_name]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] text-[#7C6A5C] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#C65D3B]" />
        <span className="text-sm font-medium">Loading...</span>
      </div>
    );
  }

  if (data?.needsSetup) {
    return (
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/setup" element={<SetupPage branding={branding} />} />
            <Route path="*" element={<Navigate to="/setup" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  if (!data?.authenticated || !data.user) {
    return (
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/login" element={<LoginPage branding={branding} />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  if (data.pinState === 'setup_required') {
    return (
      <Suspense fallback={<PageLoader />}>
        <PinGatePage mode="setup" user={data.user} branding={branding} />
      </Suspense>
    );
  }

  if (data.pinState === 'pin_required') {
    return (
      <Suspense fallback={<PageLoader />}>
        <PinGatePage mode="verify" user={data.user} branding={branding} />
      </Suspense>
    );
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<Layout user={data.user} />}>
            <Route path="/" element={<DashboardPage user={data.user} />} />
            <Route path="/invoices" element={<InvoicesPage />} />
            <Route path="/invoices/new" element={<InvoiceFormPage />} />
            <Route path="/invoices/:id" element={<InvoiceDetailPage user={data.user} />} />
            <Route path="/invoices/:id/edit" element={<InvoiceFormPage />} />
            <Route path="/quotes" element={<QuotesPage />} />
            <Route path="/quotes/new" element={<QuoteFormPage />} />
            <Route path="/quotes/:id" element={<QuoteDetailPage user={data.user} />} />
            <Route path="/quotes/:id/edit" element={<QuoteFormPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/payments/:id" element={<PaymentDetailPage user={data.user} />} />
            <Route path="/expenses" element={<ExpensesPage user={data.user} />} />
            <Route
              path="/reports"
              element={
                data.user.role === 'staff' ? <Navigate to="/" replace /> : <ReportsPage />
              }
            />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/clients/:id" element={<ClientDetailPage />} />
            <Route path="/products" element={<ProductsPage user={data.user} />} />
            <Route path="/settings" element={<SettingsPage user={data.user} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
