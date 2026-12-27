import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, KeyRound, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { useSetupMutation } from '../hooks/useApi';
import type { PublicBranding } from '../lib/types';

function generate32CharSecret(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join('');
}

export function SetupPage({ branding }: { branding?: PublicBranding }) {
  const businessName = branding?.business_name || 'Billing';
  const logoSrc = branding?.logo_r2_key
    ? `/p/logo?v=${encodeURIComponent(branding.logo_r2_key)}`
    : null;
  const logoInitial = businessName.trim().charAt(0).toUpperCase() || 'B';
  const navigate = useNavigate();
  const setup = useSetupMutation();
  const [label, setLabel] = useState('Owner');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleGenerate() {
    setCode(generate32CharSecret());
    setCopied(false);
    setConfirmed(false);
  }

  async function handleCopy() {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (code.length !== 32) {
      setError('Superadmin secret code must be exactly 32 characters.');
      return;
    }
    if (!confirmed) {
      setError('Please confirm that you have saved your 32-character code safely.');
      return;
    }
    try {
      await setup.mutateAsync({ label: label.trim() || 'Owner', code });
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Setup failed');
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white border border-[#E6DDD0] shadow-xl shadow-[#3B2314]/5 overflow-hidden">
        <div className="bg-[#3B2314] text-[#FAF7F2] px-6 py-6 text-center">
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
          <p className="text-xs text-[#E6D5C3] mt-1">First-time Superadmin Setup</p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 flex gap-2.5 text-xs text-amber-900">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <p>
              Set a <strong>32-character</strong> master code for the superadmin account. This is
              stored only as a PBKDF2 hash and cannot be recovered if lost. Save it in a password
              manager now.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5B3A26] mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#5B3A26]">
                32-Character Superadmin Code ({code.length}/32)
              </label>
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#C65D3B] hover:text-[#A94B2D] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Generate
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={32}
                placeholder="Click Generate or enter 32 chars"
                className="flex-1 min-w-0 rounded-xl border border-[#E6DDD0] bg-[#FAF7F2] px-3 py-2.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#C65D3B]/30"
                required
              />
              <button
                type="button"
                onClick={handleCopy}
                disabled={!code}
                className="rounded-xl border border-[#E6DDD0] px-3 py-2 text-[#5B3A26] hover:bg-[#F1ECE3] cursor-pointer disabled:opacity-40"
                title="Copy code"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#5B3A26] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 rounded accent-[#C65D3B]"
            />
            <span>I have safely saved my 32-character superadmin code.</span>
          </label>

          {error && <p className="text-xs text-rose-600">{error}</p>}

          <button
            type="submit"
            disabled={setup.isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#3B2314] hover:bg-[#5B3A26] text-white py-3 text-sm font-semibold transition cursor-pointer disabled:opacity-60"
          >
            {setup.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            Complete Setup & Sign In
          </button>
        </form>
      </div>
    </div>
  );
}
