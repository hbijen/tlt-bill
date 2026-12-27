import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Loader2, Lock, LogOut } from 'lucide-react';
import { useLogoutMutation, useSetupPinMutation, useVerifyPinMutation } from '../hooks/useApi';
import type { AuthUser, PublicBranding } from '../lib/types';

interface PinGatePageProps {
  mode: 'setup' | 'verify';
  user: AuthUser;
  branding?: PublicBranding;
}

export function PinGatePage({ mode, user, branding }: PinGatePageProps) {
  const appName = branding?.app_name || branding?.business_name || 'the app';
  const [step, setStep] = useState<'create' | 'confirm'>('create');
  const [firstPin, setFirstPin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const setupPin = useSetupPinMutation();
  const verifyPin = useVerifyPinMutation();
  const logout = useLogoutMutation();

  const busy = setupPin.isPending || verifyPin.isPending;

  const submitPin = useCallback(
    async (entered: string) => {
      setError(null);
      if (mode === 'setup') {
        if (step === 'create') {
          setFirstPin(entered);
          setPin('');
          setStep('confirm');
          return;
        }
        if (entered !== firstPin) {
          setError('PINs did not match. Try again.');
          setPin('');
          setFirstPin('');
          setStep('create');
          return;
        }
        try {
          await setupPin.mutateAsync(entered);
        } catch (err: any) {
          setError(err?.message || 'Could not save PIN');
          setPin('');
          setFirstPin('');
          setStep('create');
        }
      } else {
        try {
          await verifyPin.mutateAsync(entered);
        } catch (err: any) {
          setError(err?.message || 'Wrong PIN');
          setPin('');
        }
      }
    },
    [mode, step, firstPin, setupPin, verifyPin]
  );

  const appendDigit = useCallback(
    (d: string) => {
      if (busy || pin.length >= 4) return;
      setError(null);
      const next = pin + d;
      setPin(next);
      if (next.length === 4) {
        setTimeout(() => submitPin(next), 80);
      }
    },
    [busy, pin, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (busy) return;
    setPin((p) => p.slice(0, -1));
  }, [busy]);

  const handleClear = useCallback(() => {
    if (busy) return;
    setPin('');
    setError(null);
  }, [busy]);

  // Support physical keyboards on desktop/tablets
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, handleBackspace, handleClear]);

  const heading =
    mode === 'setup'
      ? step === 'create'
        ? 'Create 4-Digit PIN'
        : 'Confirm 4-Digit PIN'
      : 'Enter 4-Digit PIN';

  const subtitle =
    mode === 'setup'
      ? step === 'create'
        ? `Set a quick unlock PIN for ${user.label}`
        : 'Re-enter the same 4 digits to confirm'
      : `Welcome back, ${user.label}`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-4 py-8">
      <div className="w-full max-w-xs rounded-3xl bg-white border border-[#E6DDD0] shadow-xl shadow-[#3B2314]/5 overflow-hidden">
        <div className="bg-[#3B2314] text-[#FAF7F2] px-6 py-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/15 mx-auto flex items-center justify-center mb-3">
            <Lock className="w-6 h-6 text-[#FAF7F2]" />
          </div>
          <h1 className="font-display text-xl font-semibold">{heading}</h1>
          <p className="text-xs text-[#E6D5C3] mt-1">{subtitle}</p>
        </div>

        <div className="p-6 space-y-5">
          {/* PIN dots */}
          <div className="flex items-center justify-center gap-4 py-1">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`w-4 h-4 rounded-full border-2 transition-all ${
                  i < pin.length
                    ? 'bg-[#C65D3B] border-[#C65D3B] scale-110'
                    : 'bg-transparent border-[#D6CBB9]'
                }`}
              />
            ))}
          </div>

          {error ? (
            <p className="text-xs text-center font-medium text-rose-600 min-h-[18px]">{error}</p>
          ) : busy ? (
            <p className="text-xs text-center text-[#7C6A5C] flex items-center justify-center gap-1.5 min-h-[18px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking...
            </p>
          ) : (
            <p className="text-[11px] text-center text-[#7C6A5C] min-h-[18px]">
              {mode === 'setup'
                ? `Asked each time you open ${appName}`
                : 'Required to unlock this device'}
            </p>
          )}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={busy}
                onClick={() => appendDigit(digit)}
                className="h-14 rounded-2xl bg-[#FAF7F2] hover:bg-[#F1ECE3] active:bg-[#E6DDD0] border border-[#E6DDD0] text-xl font-bold text-[#3B2314] tabular-nums transition cursor-pointer disabled:opacity-50"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              disabled={busy}
              onClick={handleClear}
              className="h-14 rounded-2xl bg-white hover:bg-[#F1ECE3] border border-[#E6DDD0] text-xs font-semibold text-[#7C6A5C] transition cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => appendDigit('0')}
              className="h-14 rounded-2xl bg-[#FAF7F2] hover:bg-[#F1ECE3] active:bg-[#E6DDD0] border border-[#E6DDD0] text-xl font-bold text-[#3B2314] tabular-nums transition cursor-pointer disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleBackspace}
              aria-label="Backspace"
              className="h-14 rounded-2xl bg-white hover:bg-[#F1ECE3] border border-[#E6DDD0] flex items-center justify-center text-[#5B3A26] transition cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => logout.mutate()}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#7C6A5C] hover:text-rose-600 pt-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out of this device
          </button>
        </div>
      </div>
    </div>
  );
}
