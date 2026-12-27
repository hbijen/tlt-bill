import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __tltInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__tltInstallPrompt ?? null;
  });
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as any).standalone)
    );
  });

  const isIos =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onMqChange = () =>
      setIsStandalone(mq.matches || Boolean((window.navigator as any).standalone));
    mq.addEventListener?.('change', onMqChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__tltInstallPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onPromptReady = () => {
      if (window.__tltInstallPrompt) {
        setDeferredPrompt(window.__tltInstallPrompt);
      }
    };
    const onAppInstalled = () => {
      window.__tltInstallPrompt = null;
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    // Catch prompt captured before this hook mounted (e.g. during /login or auth loading)
    if (window.__tltInstallPrompt && !deferredPrompt) {
      setDeferredPrompt(window.__tltInstallPrompt);
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('tlt:install-prompt-ready', onPromptReady);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mq.removeEventListener?.('change', onMqChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('tlt:install-prompt-ready', onPromptReady);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  async function promptInstall(): Promise<boolean> {
    const promptEvent = deferredPrompt ?? window.__tltInstallPrompt ?? null;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    window.__tltInstallPrompt = null;
    setDeferredPrompt(null);
    return outcome === 'accepted';
  }

  return {
    isStandalone,
    isIos,
    canPromptInstall: Boolean(deferredPrompt ?? (typeof window !== 'undefined' && window.__tltInstallPrompt)),
    promptInstall,
  };
}
