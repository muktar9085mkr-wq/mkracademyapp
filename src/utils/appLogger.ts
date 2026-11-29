/**
 * MKR Academy - Structured Error Logging, Promise Timeouts & Safe Chunk Recovery
 *
 * Provides clear diagnostic console logging for Firebase, Auth, API requests,
 * Service Worker updates, and React rendering — plus guarded recovery helpers
 * that never delete Firebase/student/payment data.
 */

export type LogCategory = 'FIREBASE' | 'AUTH' | 'API' | 'RENDER' | 'SW' | 'MOBILE_NAV';

function formatContext(meta?: Record<string, unknown>): Record<string, unknown> {
  const base: Record<string, unknown> = {
    ts: new Date().toISOString(),
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    path: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : ''
  };
  return meta ? { ...base, ...meta } : base;
}

function logMessage(
  level: 'error' | 'warn' | 'info',
  category: LogCategory,
  message: string,
  err?: unknown,
  meta?: Record<string, unknown>
): void {
  const prefix = `[MKR:${category}] ${message}`;
  const context = formatContext(meta);

  if (level === 'error') {
    console.error(prefix, {
      ...context,
      error:
        err instanceof Error
          ? { name: err.name, message: err.message, stack: err.stack?.slice(0, 600) }
          : err
    });
  } else if (level === 'warn') {
    console.warn(prefix, {
      ...context,
      error: err instanceof Error ? err.message : err
    });
  } else {
    console.info(prefix, context);
  }
}

export const appLogger = {
  firebase: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage(err ? 'error' : 'info', 'FIREBASE', msg, err, meta),
  firebaseWarn: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage('warn', 'FIREBASE', msg, err, meta),
  auth: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage(err ? 'error' : 'info', 'AUTH', msg, err, meta),
  authWarn: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage('warn', 'AUTH', msg, err, meta),
  api: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage(err ? 'error' : 'info', 'API', msg, err, meta),
  render: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage('error', 'RENDER', msg, err, meta),
  sw: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage(err ? 'warn' : 'info', 'SW', msg, err, meta),
  nav: (msg: string, err?: unknown, meta?: Record<string, unknown>) =>
    logMessage(err ? 'warn' : 'info', 'MOBILE_NAV', msg, err, meta)
};

/**
 * Wraps any Promise with a guaranteed timeout so Firebase / Auth / API calls
 * never hang the UI indefinitely on slow or offline mobile networks.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== undefined) clearTimeout(timerId);
  });
}

/**
 * Safely clears ONLY static CacheStorage asset caches (Service Worker HTML/JS/CSS caches).
 * Strictly preserves Firebase Auth tokens, Firestore IndexedDB, localStorage, and sessionStorage.
 */
export async function clearSafeStaticCaches(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('mkr-'))
          .map((name) => caches.delete(name))
      );
      appLogger.sw('Cleared stale static caches safely (Firebase/student data untouched)', undefined, {
        clearedCount: names.filter((n) => n.startsWith('mkr-')).length
      });
    }
  } catch (err) {
    appLogger.sw('Cache cleanup notice', err);
  }
}

export function isChunkLoadError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
      ? err
      : '';
  const lower = msg.toLowerCase();
  return (
    lower.includes('chunkloaderror') ||
    lower.includes('failed to fetch dynamically imported module') ||
    lower.includes('error loading dynamically imported module') ||
    lower.includes('importing a module script failed') ||
    lower.includes('loading chunk') ||
    lower.includes('loading css chunk') ||
    lower.includes("unexpected token '<'")
  );
}

const CHUNK_RELOAD_GUARD_KEY = 'mkr_chunk_reload_at';

/**
 * Attempts a single controlled page reload (rate-limited to once per 30s)
 * when a deployed Vite bundle hash has rotated while a tab was open.
 */
export async function attemptGuardedChunkReload(reason: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    if (Date.now() - last < 30_000) {
      appLogger.render('Chunk reload skipped (recent reload guard active)', undefined, { reason });
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
    appLogger.sw('Reloading page once to load updated application bundles', undefined, { reason });
    await clearSafeStaticCaches();
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps dynamic ES module imports so transient mobile network blips retry cleanly
 * and rotated deployment chunk hashes trigger a safe single reload instead of a white screen.
 */
export async function lazyWithRetry<T>(
  importer: () => Promise<T>,
  chunkName: string,
  retries = 2
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await importer();
    } catch (err) {
      lastError = err;
      appLogger.render(`Lazy module load failed for ${chunkName} (attempt ${attempt + 1}/${retries + 1})`, err);

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
  }

  if (isChunkLoadError(lastError)) {
    await attemptGuardedChunkReload(`lazy:${chunkName}`);
  }

  throw lastError;
}
