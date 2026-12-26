import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  CakeSlice,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  LogOut,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import { useLogoutMutation } from '../hooks/useApi';
import type { AuthUser } from '../lib/types';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/quotes', label: 'Quotes', icon: FileSpreadsheet },
  { to: '/payments', label: 'Receipts', icon: CreditCard },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/products', label: 'Menu', icon: CakeSlice },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const logout = useLogoutMutation();

  async function handleLogout() {
    await logout.mutateAsync();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#FAF7F2] text-[#2A1A10]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 bg-[#3B2314] text-[#FAF7F2] border-r border-[#2A1A10]">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          <img
            src="/p/logo"
            alt="TLT"
            className="w-10 h-10 rounded-xl object-cover bg-white/95 p-0.5"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo.png';
            }}
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold leading-tight truncate">
              Twinkle Little Tart
            </p>
            <p className="text-[11px] text-[#E6D5C3] truncate">GST Composition Billing</p>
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
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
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
        </nav>

        <div className="p-3 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{user.label}</p>
            <p className="text-[10px] uppercase tracking-wider text-[#D6BFA8]">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-lg p-2 text-[#E6D5C3] hover:bg-white/10 hover:text-white cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#3B2314] text-white shadow-sm">
        <div className="flex items-center gap-2.5">
          <img
            src="/p/logo"
            alt="TLT"
            className="w-8 h-8 rounded-lg object-cover bg-white p-0.5"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo.png';
            }}
          />
          <span className="font-display text-base font-semibold">Twinkle Little Tart</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => navigate('/invoices/new')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#C65D3B] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Bill
          </button>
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
      <main className="flex-1 md:pl-60 pb-20 md:pb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E6DDD0] grid grid-cols-5 px-1 py-1.5 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        {[
          { to: '/', label: 'Home', icon: Home, end: true },
          { to: '/invoices', label: 'Bills', icon: FileText },
          { to: '/payments', label: 'Receipts', icon: CreditCard },
          { to: '/clients', label: 'Clients', icon: Users },
          { to: '/settings', label: 'More', icon: Settings },
        ].map(({ to, label, icon: Icon, end }) => (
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
      </nav>
    </div>
  );
}
