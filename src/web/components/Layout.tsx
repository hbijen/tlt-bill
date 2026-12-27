import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CakeSlice,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  Lock,
  LogOut,
  MoreHorizontal,
  Plus,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useLockPinMutation, useLogoutMutation, useSettings } from '../hooks/useApi';
import { PwaInstallCard } from './PwaInstallCard';
import type { AuthUser } from '../lib/types';

const MAIN_NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/invoices', label: 'Bills', icon: FileText },
  { to: '/expenses', label: 'Expenses', icon: Wallet },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
];

const MORE_NAV = [
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/payments', label: 'Receipts', icon: CreditCard },
  { to: '/quotes', label: 'Quotes', icon: FileSpreadsheet },
  { to: '/products', label: 'Menu / Catalog', icon: CakeSlice },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MORE_PATHS = MORE_NAV.map((item) => item.to);

export function Layout({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useLogoutMutation();
  const lockPin = useLockPinMutation();
  const { data: settingsData } = useSettings();
  const businessName = settingsData?.settings?.business_name || 'Billing';
  const tagline = settingsData?.settings?.tagline || 'GST Billing & Expenses';
  const logoSrc = settingsData?.settings?.logo_r2_key
    ? `/p/logo?v=${encodeURIComponent(settingsData.settings.logo_r2_key)}`
    : null;
  const logoInitial = businessName.trim().charAt(0).toUpperCase() || 'B';

  const isStaff = user.role === 'staff';
  const visibleMainNav = isStaff ? MAIN_NAV.filter((i) => i.to !== '/reports') : MAIN_NAV;
  const isOnMoreRoute = MORE_PATHS.some(
    (p) => location.pathname === p || location.pathname.startsWith(p + '/')
  );

  const [desktopMoreOpen, setDesktopMoreOpen] = useState(isOnMoreRoute);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (isOnMoreRoute) setDesktopMoreOpen(true);
  }, [isOnMoreRoute]);

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [location.pathname]);

  async function handleLogout() {
    await logout.mutateAsync();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#FAF7F2] text-[#2A1A10]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 bg-[#3B2314] text-[#FAF7F2] border-r border-[#2A1A10]">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={businessName}
              className="w-10 h-10 rounded-xl object-cover bg-white/95 p-0.5"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-white/95 text-[#3B2314] font-display font-bold text-lg flex items-center justify-center shrink-0">
              {logoInitial}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold leading-tight truncate">
              {businessName}
            </p>
            <p className="text-[11px] text-[#E6D5C3] truncate">{tagline}</p>
          </div>
        </div>

        <div className="p-3">
          <button
            onClick={() => navigate('/invoices/new')}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white py-2.5 px-3 text-sm font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Bill
          </button>
        </div>

        <nav className="flex-1 px-3 py-1 space-y-0.5 overflow-y-auto">
          {visibleMainNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-[#E6D5C3] hover:bg-white/8 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </NavLink>
          ))}

          {/* More collapsible group */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setDesktopMoreOpen((o) => !o)}
              className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition cursor-pointer ${
                isOnMoreRoute && !desktopMoreOpen
                  ? 'bg-white/15 text-white'
                  : 'text-[#E6D5C3] hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <MoreHorizontal className="w-4 h-4 shrink-0" />
                More
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${desktopMoreOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {desktopMoreOpen && (
              <div className="mt-0.5 ml-3 pl-3 border-l border-white/15 space-y-0.5">
                {MORE_NAV.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'text-[#E6D5C3] hover:bg-white/8 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="p-3 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{user.label}</p>
            <p className="text-[10px] uppercase tracking-wider text-[#D6BFA8]">{user.role}</p>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            {user.role !== 'superadmin' && (
              <button
                onClick={() => lockPin.mutate()}
                className="rounded-lg p-2 text-[#E6D5C3] hover:bg-white/10 hover:text-white cursor-pointer"
                title="Lock with PIN"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={handleLogout}
              className="rounded-lg p-2 text-[#E6D5C3] hover:bg-white/10 hover:text-white cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-[#3B2314] text-white shadow-sm">
        <div className="flex items-center gap-2.5">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={businessName}
              className="w-8 h-8 rounded-lg object-cover bg-white p-0.5"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-white text-[#3B2314] font-display font-bold text-sm flex items-center justify-center shrink-0">
              {logoInitial}
            </div>
          )}
          <span className="font-display text-base font-semibold truncate">{businessName}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => navigate('/invoices/new')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#C65D3B] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Bill
          </button>
          {user.role !== 'superadmin' && (
            <button
              onClick={() => lockPin.mutate()}
              className="rounded-lg p-1.5 text-[#E6D5C3] hover:bg-white/10 cursor-pointer"
              title="Lock with PIN"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={handleLogout}
            className="rounded-lg p-1.5 text-[#E6D5C3] hover:bg-white/10 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-60 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          <PwaInstallCard variant="banner" />
          <Outlet />
        </div>
      </main>

      {/* Mobile More Menu Sheet */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white border-t border-[#E6DDD0] shadow-2xl pb-[calc(5rem+env(safe-area-inset-bottom))] pt-2 px-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-3 border-b border-[#F1ECE3]">
              <p className="font-display text-base font-semibold text-[#3B2314]">More</p>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#F1ECE3] text-[#7C6A5C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-2 grid grid-cols-1 divide-y divide-[#F1ECE3]">
              {MORE_NAV.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3.5 px-2 py-3.5 rounded-xl text-sm font-semibold transition ${
                      isActive ? 'text-[#C65D3B] bg-[#FAF7F2]' : 'text-[#2A1A10] hover:bg-[#FAF7F2]'
                    }`
                  }
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-[#3B2314]" />
                  </span>
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E6DDD0] grid ${
          isStaff ? 'grid-cols-4' : 'grid-cols-5'
        } px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]`}
      >
        {visibleMainNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold ${
                isActive ? 'text-[#C65D3B]' : 'text-[#7C6A5C]'
              }`
            }
          >
            <Icon className="w-5 h-5" />
            {label}
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMobileMoreOpen((o) => !o)}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            mobileMoreOpen || isOnMoreRoute ? 'text-[#C65D3B]' : 'text-[#7C6A5C]'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          More
        </button>
      </nav>
    </div>
  );
}
