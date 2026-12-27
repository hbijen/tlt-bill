import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Loader2 } from 'lucide-react';
import { useLoginMutation } from '../hooks/useApi';
import type { PublicBranding } from '../lib/types';

export function LoginPage({ branding }: { branding?: PublicBranding }) {
  const businessName = branding?.business_name || 'Billing';
  const logoSrc = branding?.logo_r2_key
    ? `/p/logo?v=${encodeURIComponent(branding.logo_r2_key)}`
    : null;
  const logoInitial = businessName.trim().charAt(0).toUpperCase() || 'B';
  const navigate = useNavigate();
  const login = useLoginMutation();
  const [code, setCode] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await login.mutateAsync({
        code: code.trim(),
        deviceLabel: deviceLabel.trim() || undefined,
      });
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Invalid or already-used code');
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-[#E6DDD0] shadow-xl shadow-[#3B2314]/5 overflow-hidden">
        <div className="bg-[#3B2314] text-[#FAF7F2] px-6 py-7 text-center">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={businessName}
              className="w-16 h-16 rounded-2xl mx-auto bg-white p-1 mb-3 shadow"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl mx-auto bg-white text-[#3B2314] font-display font-bold text-2xl flex items-center justify-center mb-3 shadow">
              {logoInitial}
            </div>
          )}
          <h1 className="font-display text-2xl font-semibold">{businessName}</h1>
          <p className="text-xs text-[#E6D5C3] mt-1">Sign in with your access code</p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              One-Time Invite Code or Superadmin Code
            </label>
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter invite or master code"
              autoFocus
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              Device Name (optional)
            </label>
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="e.g. Bakery Phone"
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
            />
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <button
            type="submit"
            disabled={login.isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white py-3 text-sm font-semibold transition cursor-pointer disabled:opacity-60"
          >
            {login.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            Sign In
          </button>

          <p className="text-[11px] text-center text-[#7C6A5C]">
            Sessions stay active until you log out or are unused for 6 months.
          </p>
        </form>
      </div>
    </div>
  );
}
