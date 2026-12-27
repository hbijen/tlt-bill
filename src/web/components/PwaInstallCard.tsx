import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { useSettings } from '../hooks/useApi';

const DISMISS_KEY = 'tlt_pwa_banner_dismissed';

export function PwaInstallCard({ variant = 'banner' }: { variant?: 'banner' | 'settings' }) {
  const { isStandalone, isIos, canPromptInstall, promptInstall } = usePwaInstall();
  const { data: settingsData } = useSettings();
  const appName =
    settingsData?.settings?.app_name || settingsData?.settings?.business_name || 'App';
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(DISMISS_KEY) === '1';
  });

  if (isStandalone) {
    if (variant === 'settings') {
      return (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-xs text-emerald-800">
          <Smartphone className="w-5 h-5 shrink-0 text-emerald-700" />
          <p className="font-semibold">{appName} is installed on this device.</p>
        </div>
      );
    }
    return null;
  }

  if (variant === 'banner') {
    if (dismissed || (!canPromptInstall && !isIos)) return null;

    const handleDismiss = () => {
      setDismissed(true);
      try {
        localStorage.setItem(DISMISS_KEY, '1');
      } catch {}
    };

    return (
      <div className="mb-4 rounded-2xl bg-white border border-[#E6DDD0] shadow-xs px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/icons/icon-192.png"
            alt={appName}
            className="w-10 h-10 rounded-xl border border-[#E6DDD0] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#3B2314] truncate">Install {appName}</p>
            {canPromptInstall ? (
              <p className="text-xs text-[#7C6A5C]">Add to your home screen for 1-tap access.</p>
            ) : (
              <p className="text-xs text-[#7C6A5C] flex items-center flex-wrap gap-1">
                In Safari, tap <Share className="w-3.5 h-3.5 inline text-[#3B2314]" /> then{' '}
                <strong>Add to Home Screen</strong>.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canPromptInstall && (
            <button
              type="button"
              onClick={() => promptInstall()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Install
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-[#7C6A5C] hover:bg-[#F1ECE3] cursor-pointer"
            aria-label="Dismiss install banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Settings panel variant
  return (
    <section className="rounded-2xl bg-white border border-[#E6DDD0] p-5 space-y-3">
      <div className="flex items-center gap-3">
        <img
          src="/icons/icon-192.png"
          alt={appName}
          className="w-11 h-11 rounded-xl border border-[#E6DDD0]"
        />
        <div>
          <h2 className="font-display text-base font-semibold text-[#3B2314]">
            Install App (Android &amp; iPhone)
          </h2>
          <p className="text-xs text-[#7C6A5C]">
            Use {appName} full-screen from your phone home screen
          </p>
        </div>
      </div>

      {canPromptInstall ? (
        <button
          type="button"
          onClick={() => promptInstall()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C65D3B] hover:bg-[#A94B2D] text-white px-4 py-2.5 text-sm font-semibold cursor-pointer"
        >
          <Download className="w-4 h-4" /> Install {appName}
        </button>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#5B3A26]">
          <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3">
            <p className="font-bold text-[#3B2314] mb-1">Android (Chrome)</p>
            <p>
              Tap the <strong>⋮ menu</strong> → <strong>Install app</strong> (or{' '}
              <strong>Add to Home screen</strong>).
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] p-3">
            <p className="font-bold text-[#3B2314] mb-1">iPhone / iPad (Safari)</p>
            <p className="flex items-center flex-wrap gap-1">
              Tap <strong>Share</strong> <Share className="w-3.5 h-3.5 inline" /> →{' '}
              <strong>Add to Home Screen</strong> → <strong>Add</strong>.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
