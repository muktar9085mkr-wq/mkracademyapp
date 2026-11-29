import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import {
  appLogger,
  attemptGuardedChunkReload,
  isChunkLoadError
} from './utils/appLogger';
import { registerServiceWorker } from './utils/serviceWorkerRegistration';

declare global {
  interface Window {
    __MKR_APP_MOUNTED__?: boolean;
  }
}

// Register global error & unhandled rejection listeners so silent crashes are logged and chunk updates auto-recover
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const err = event.error || event.message;
    appLogger.render('Unhandled window error', err, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno
    });
    if (isChunkLoadError(err)) {
      attemptGuardedChunkReload('window.error');
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    appLogger.render('Unhandled promise rejection', event.reason);
    if (isChunkLoadError(event.reason)) {
      event.preventDefault();
      attemptGuardedChunkReload('unhandledrejection');
    }
  });

  // Vite 5+/8 dynamic preload failure event when stale HTML/chunks collide after a deployment
  window.addEventListener('vite:preloadError', (event) => {
    appLogger.sw('Vite preload error triggered; refreshing stale module cache', event);
    event.preventDefault();
    attemptGuardedChunkReload('vite:preloadError');
  });
}

// Register versioned Service Worker safely in production
registerServiceWorker();

const rootEl = document.getElementById('root');

if (!rootEl) {
  appLogger.render('Root mount element #root not found in DOM');
} else {
  try {
    createRoot(rootEl).render(
      <ErrorBoundary scope="app" name="MKR Academy">
        <App />
      </ErrorBoundary>
    );
    window.__MKR_APP_MOUNTED__ = true;
  } catch (mountErr) {
    appLogger.render('Fatal error during initial React mount', mountErr);
    rootEl.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafaf9;color:#1c1917;padding:24px;font-family:sans-serif;text-align:center;">
        <div style="max-width:380px;background:#fff;border:1px solid #e7e5e4;border-radius:20px;padding:24px;">
          <h1 style="font-size:18px;font-weight:800;margin:0 0 8px 0;">MKR Academy</h1>
          <p style="font-size:13px;color:#57534e;margin:0 0 16px 0;">Unable to start the application. Please tap Retry to reload.</p>
          <button onclick="window.location.reload()" style="background:#b91c1c;color:#fff;border:none;border-radius:10px;padding:10px 20px;font-weight:700;cursor:pointer;">Retry</button>
        </div>
      </div>
    `;
  }
}
