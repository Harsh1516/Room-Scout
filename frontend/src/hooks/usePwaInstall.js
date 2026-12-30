import { useState, useEffect, useCallback } from 'react';
import { toast } from '../context/ToastContext';

const INSTALLED_STORAGE_KEY = 'stayin_pwa_installed';

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isIOS;
}

export function initPwaInstallListener() {
  if (typeof window === 'undefined' || window.__stayinPwaListenerBound) return;
  window.__stayinPwaListenerBound = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__stayinDeferredInstallPrompt = e;
    try {
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('stayin_pwa_state_change'));
  });

  window.addEventListener('appinstalled', () => {
    window.__stayinDeferredInstallPrompt = null;
    try {
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('stayin_pwa_state_change'));
  });
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(() =>
    typeof window !== 'undefined' ? window.__stayinDeferredInstallPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState(() => {
    if (isRunningStandalone()) return true;
    try {
      return localStorage.getItem(INSTALLED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    initPwaInstallListener();

    const sync = () => {
      const promptEvt = window.__stayinDeferredInstallPrompt || null;
      setDeferredPrompt(promptEvt);
      if (isRunningStandalone()) {
        setIsInstalled(true);
        return;
      }
      if (promptEvt) {
        setIsInstalled(false);
        return;
      }
      try {
        setIsInstalled(localStorage.getItem(INSTALLED_STORAGE_KEY) === '1');
      } catch {
        setIsInstalled(false);
      }
    };

    sync();
    window.addEventListener('stayin_pwa_state_change', sync);

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = () => sync();
    mq?.addEventListener?.('change', onDisplayChange);

    // Check Chrome's getInstalledRelatedApps if available
    if (typeof navigator !== 'undefined' && typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            try {
              localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
            } catch {
              /* ignore */
            }
            setIsInstalled(true);
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('stayin_pwa_state_change', sync);
      mq?.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    const promptEvt = window.__stayinDeferredInstallPrompt || deferredPrompt;
    if (promptEvt) {
      try {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        if (choice?.outcome === 'accepted') {
          window.__stayinDeferredInstallPrompt = null;
          setDeferredPrompt(null);
          try {
            localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
          } catch {
            /* ignore */
          }
          setIsInstalled(true);
        }
        return;
      } catch {
        /* fallback to instructions below */
      }
    }

    if (isIosSafari()) {
      toast.info('Tap the Share icon at the bottom and select "Add to Home Screen" to install Stay In.');
    } else {
      toast.info('Open your browser menu (⋮) and tap "Install app" or "Add to Home screen".');
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    hasNativePrompt: Boolean(deferredPrompt),
    triggerInstall,
  };
}
