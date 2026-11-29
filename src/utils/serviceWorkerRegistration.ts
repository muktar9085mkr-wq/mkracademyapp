/**
 * MKR Academy - Safe Service Worker Registration & Deployment Update Handler
 *
 * Keeps app assets up to date across Netlify / Hostinger deployments without
 * causing stale JS/CSS chunk white screens or touching Firebase/student data.
 */

import { appLogger, clearSafeStaticCaches } from './appLogger';

let reloadingForSwUpdate = false;

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // Skip SW registration inside Vite dev mode to avoid interfering with local dev server
  if (import.meta.env.DEV) {
    // Clean up any leftover dev/preview SW if registered on localhost
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          if (reg.active?.scriptURL?.endsWith('/sw.js')) {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
    return;
  }

  const registerNow = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });

      appLogger.sw('Service Worker registered cleanly', undefined, {
        scope: registration.scope
      });

      // Immediately check for newer build on launch
      registration.update().catch(() => {});

      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;

        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            appLogger.sw('New deployment bundle detected; activating updated Service Worker');
            newWorker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });

      // Reload automatically ONLY when a new SW takes over AND user is NOT mid-checkout
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadingForSwUpdate) return;
        const currentPath = window.location.pathname.toLowerCase();
        if (currentPath.startsWith('/checkout')) {
          appLogger.sw('Deferring reload after SW update because checkout is open');
          return;
        }
        reloadingForSwUpdate = true;
        window.location.reload();
      });

      // When user reopens or returns to the tab/WebView, check for updates cleanly
      const checkForUpdateOnResume = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      };

      document.addEventListener('visibilitychange', checkForUpdateOnResume);
      window.addEventListener('pageshow', () => {
        registration.update().catch(() => {});
      });
    } catch (err) {
      appLogger.sw('Service Worker registration failed (falling back to network)', err);
      await clearSafeStaticCaches();
    }
  };

  if (document.readyState === 'complete') {
    registerNow();
  } else {
    window.addEventListener('load', registerNow, { once: true });
  }
}
