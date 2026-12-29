/**
 * MKR Academy - Native Android WebView Bridge & Environment Detection
 * Strictly separates MKR Academy Android APK behavior from the standard Web app.
 * Website users (Desktop & Mobile browsers) continue using standard Web behaviors.
 */

export interface NativeGoogleSignInResult {
  idToken: string;
  rawNonce?: string;
  email?: string;
  displayName?: string;
}

interface MKRAcademyAndroidInterface {
  startGoogleSignIn?: () => void;
  clearGoogleSession?: () => void;
  openInGoogleDrive?: (url: string) => boolean | void;
  openExternalUrl?: (url: string) => boolean | void;
  downloadFile?: (url: string, fileName?: string, mimeType?: string) => boolean | void;
  canHandleDownloads?: () => boolean;
  isAndroidApp?: () => boolean;
}

declare global {
  interface Window {
    MKRAcademyAndroid?: MKRAcademyAndroidInterface;
    __mkrAndroidGoogleSignInSuccess?: (payload: string | NativeGoogleSignInResult) => void;
    __mkrAndroidGoogleSignInError?: (payload: string | { code?: string; message?: string }) => void;
  }
}

const DRIVE_FILE_ID_REGEX =
  /(?:\/file\/d\/|\/document\/d\/|\/spreadsheets\/d\/|\/presentation\/d\/|\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/;

/**
 * Returns true ONLY when running inside the MKR Academy Android APK WebView wrapper.
 * Returns false on Desktop, Mobile Chrome, Safari, and all regular web browsers.
 */
export function isAndroidWebViewApp(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  try {
    if (window.MKRAcademyAndroid) {
      if (typeof window.MKRAcademyAndroid.isAndroidApp === 'function') {
        return Boolean(window.MKRAcademyAndroid.isAndroidApp());
      }
      return true;
    }
  } catch {
    // Ignore bridge inspection issues
  }

  return /MKRAcademyApp/i.test(navigator.userAgent || '');
}

/**
 * Checks whether the native Android Credential Manager Google Sign-In bridge is active.
 */
export function hasNativeGoogleSignInBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.MKRAcademyAndroid &&
    typeof window.MKRAcademyAndroid.startGoogleSignIn === 'function'
  );
}

/**
 * Returns true if the URL belongs to Google Drive / Docs / drive.usercontent.
 */
export function isGoogleDriveUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host === 'drive.usercontent.google.com' ||
      host.endsWith('.drive.google.com') ||
      host.endsWith('.docs.google.com')
    );
  } catch {
    return false;
  }
}

/**
 * Returns true if the URL is a Google Drive download endpoint (export=download / usercontent).
 */
export function isGoogleDriveDownloadUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!isGoogleDriveUrl(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'drive.usercontent.google.com' ||
      lower.includes('export=download') ||
      (host.includes('drive.google.com') && lower.includes('/uc?') && lower.includes('id='))
    );
  } catch {
    return false;
  }
}

/**
 * Safely extracts a Google Drive file ID ONLY from Google Drive/Docs URLs.
 * Never mangles Firebase Storage URLs or other URLs that happen to have an `id=` param.
 */
export function extractGoogleDriveFileId(rawUrl?: string | null): string | null {
  if (!rawUrl || !isGoogleDriveUrl(rawUrl)) return null;
  const match = rawUrl.trim().match(DRIVE_FILE_ID_REGEX);
  return match && match[1] ? match[1] : null;
}

/**
 * Returns true if the URL points directly to a PDF binary (e.g., Firebase Storage PDF or *.pdf).
 */
export function isDirectPdfUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const path = parsed.pathname.toLowerCase();
    const decodedPath = decodeURIComponent(path).toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return (
      path.endsWith('.pdf') ||
      (host === 'firebasestorage.googleapis.com' && decodedPath.endsWith('.pdf'))
    );
  } catch {
    return false;
  }
}

/**
 * Converts Google Drive /preview links into standard /view links when opening externally
 * in the native Google Drive Android app (which handles /view far more reliably).
 * Leaves /folders/, download URLs, and Docs/Sheets/Slides untouched.
 */
export function toGoogleDriveExternalViewUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!isGoogleDriveUrl(trimmed) || isGoogleDriveDownloadUrl(trimmed)) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes('/folders/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const fileId = extractGoogleDriveFileId(trimmed);
    if (fileId && host === 'drive.google.com' && (lower.includes('/preview') || lower.includes('/open?'))) {
      return `https://drive.google.com/file/d/${fileId}/view`;
    }
  } catch {
    // Keep original URL
  }
  return trimmed;
}

/**
 * Invokes Android Credential Manager Google Account Picker and resolves with the Google ID token.
 */
export function requestNativeAndroidGoogleSignIn(): Promise<NativeGoogleSignInResult> {
  return new Promise((resolve, reject) => {
    if (!hasNativeGoogleSignInBridge()) {
      reject(new Error('Native Android Google Sign-In bridge is not available on this app version.'));
      return;
    }

    const scheduleTimeout =
      typeof window.setTimeout === 'function' ? window.setTimeout.bind(window) : globalThis.setTimeout;
    const cancelTimeout =
      typeof window.clearTimeout === 'function' ? window.clearTimeout.bind(window) : globalThis.clearTimeout;

    let settled = false;
    const timeoutId = scheduleTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Google Sign-In timed out. Please try again.'));
    }, 120000);

    const cleanup = () => {
      cancelTimeout(timeoutId);
      try {
        delete window.__mkrAndroidGoogleSignInSuccess;
        delete window.__mkrAndroidGoogleSignInError;
      } catch {
        window.__mkrAndroidGoogleSignInSuccess = undefined;
        window.__mkrAndroidGoogleSignInError = undefined;
      }
    };

    window.__mkrAndroidGoogleSignInSuccess = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();

      try {
        const parsed: NativeGoogleSignInResult =
          typeof payload === 'string' ? JSON.parse(payload) : payload;
        if (parsed && parsed.idToken) {
          resolve(parsed);
        } else {
          reject(new Error('Google Sign-In did not return a valid ID token. Please try again.'));
        }
      } catch {
        reject(new Error('Failed to parse Google Sign-In credential from Android.'));
      }
    };

    window.__mkrAndroidGoogleSignInError = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();

      try {
        const parsed =
          typeof payload === 'string' ? JSON.parse(payload) : payload;
        const code = parsed?.code || 'ERROR';
        const message =
          parsed?.message || 'Google Sign-In could not be completed. Please try again.';
        const err: any = new Error(message);
        err.code = code;
        reject(err);
      } catch {
        reject(new Error(typeof payload === 'string' ? payload : 'Google Sign-In failed.'));
      }
    };

    try {
      window.MKRAcademyAndroid!.startGoogleSignIn!();
    } catch (err: any) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(err?.message || 'Failed to open native Android Google Account picker.'));
      }
    }
  });
}

/**
 * Clears cached Credential Manager state on sign-out in Android APK.
 */
export function clearNativeAndroidGoogleSession(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.MKRAcademyAndroid && typeof window.MKRAcademyAndroid.clearGoogleSession === 'function') {
      window.MKRAcademyAndroid.clearGoogleSession();
    }
  } catch {
    // Non-blocking
  }
}

/**
 * Validates that a PDF / Google Drive URL is a safe, accessible http/https URL.
 */
export function validateDriveUrl(rawUrl?: string | null): { valid: boolean; url: string; reason?: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return {
      valid: false,
      url: '',
      reason: 'Google Drive link is missing for this study material.'
    };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      url: '',
      reason: 'Google Drive link is empty for this study material.'
    };
  }

  if (/^(javascript|data|blob|vbscript|file):/i.test(trimmed)) {
    return {
      valid: false,
      url: '',
      reason: 'Invalid PDF link format. Please contact MKR Academy support.'
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        url: '',
        reason: 'Unsupported URL protocol for Google Drive PDF.'
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return {
      valid: false,
      url: '',
      reason: 'The Google Drive PDF link appears invalid or incomplete. Please contact MKR Academy support.'
    };
  }
}

/**
 * Displays a non-blocking notification banner inside the app if opening Drive fails.
 */
export function showAndroidNoticeToast(message: string, isError = true): void {
  if (typeof document === 'undefined') return;

  const existing = document.getElementById('mkr-android-bridge-toast');
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const toast = document.createElement('div');
  toast.id = 'mkr-android-bridge-toast';
  toast.setAttribute('role', 'alert');
  toast.style.position = 'fixed';
  toast.style.bottom = '76px';
  toast.style.left = '50%';
  toast.style.transform = 'translateX(-50%)';
  toast.style.zIndex = '99999';
  toast.style.maxWidth = '92vw';
  toast.style.width = 'max-content';
  toast.style.padding = '12px 16px';
  toast.style.borderRadius = '14px';
  toast.style.fontSize = '12px';
  toast.style.fontWeight = '700';
  toast.style.color = '#ffffff';
  toast.style.backgroundColor = isError ? '#991b1b' : '#065f46';
  toast.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.28)';
  toast.textContent = message;

  document.body.appendChild(toast);
  const scheduleTimeout =
    typeof window !== 'undefined' && typeof window.setTimeout === 'function'
      ? window.setTimeout.bind(window)
      : globalThis.setTimeout;
  scheduleTimeout(() => {
    try {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    } catch {
      // Ignore cleanup race
    }
  }, 4500);
}

/**
 * Opens an existing Google Drive / PDF URL externally via Android ACTION_VIEW Intent.
 * Normalizes /preview links to /view so the Google Drive app renders them reliably.
 */
export function openExternalDriveInAndroid(rawUrl?: string | null): boolean {
  const check = validateDriveUrl(rawUrl);
  if (!check.valid) {
    showAndroidNoticeToast(check.reason || 'Unable to open PDF link.', true);
    return false;
  }

  const targetUrl = toGoogleDriveExternalViewUrl(check.url);

  try {
    if (
      window.MKRAcademyAndroid &&
      typeof window.MKRAcademyAndroid.openInGoogleDrive === 'function'
    ) {
      window.MKRAcademyAndroid.openInGoogleDrive(targetUrl);
      return true;
    }

    if (
      window.MKRAcademyAndroid &&
      typeof window.MKRAcademyAndroid.openExternalUrl === 'function'
    ) {
      window.MKRAcademyAndroid.openExternalUrl(targetUrl);
      return true;
    }

    // Fallback for older APK builds with MKRAcademyApp UA:
    window.location.href = targetUrl;
    return true;
  } catch (err: any) {
    showAndroidNoticeToast(
      err?.message || 'Unable to open Google Drive on this device. Please ensure Google Drive or a browser is installed.',
      true
    );
    return false;
  }
}

/**
 * Opens any external URL (YouTube, WhatsApp, Instagram, Telegram, Facebook, Drive, etc.)
 * via the native Android router so installed apps open directly with browser fallback.
 */
export function openExternalUrlInAndroid(rawUrl?: string | null): boolean {
  const check = validateDriveUrl(rawUrl);
  if (!check.valid) {
    showAndroidNoticeToast(check.reason || 'Invalid link URL.', true);
    return false;
  }

  const targetUrl = isGoogleDriveUrl(check.url)
    ? toGoogleDriveExternalViewUrl(check.url)
    : check.url;

  try {
    if (
      window.MKRAcademyAndroid &&
      typeof window.MKRAcademyAndroid.openExternalUrl === 'function'
    ) {
      window.MKRAcademyAndroid.openExternalUrl(targetUrl);
      return true;
    }

    if (
      isGoogleDriveUrl(targetUrl) &&
      window.MKRAcademyAndroid &&
      typeof window.MKRAcademyAndroid.openInGoogleDrive === 'function'
    ) {
      window.MKRAcademyAndroid.openInGoogleDrive(targetUrl);
      return true;
    }

    window.location.href = targetUrl;
    return true;
  } catch (err: any) {
    showAndroidNoticeToast(
      err?.message || 'Unable to open link externally. Please check that a browser or supported app is installed.',
      true
    );
    return false;
  }
}

/**
 * Smart PDF download dispatcher for the MKR Academy Android APK:
 * - Direct PDFs (e.g., Firebase Storage PDFs or *.pdf): uses native Android DownloadManager
 *   when supported by the APK, otherwise falls back to openInGoogleDrive / browser.
 * - Google Drive links (preview, view, download, restricted): delegates to native
 *   openInGoogleDrive / browser so redirects, virus-scan confirm, and Google account login
 *   work reliably without saving HTML error/login pages as corrupted PDFs.
 */
export function downloadFileInAndroid(
  rawUrl?: string | null,
  fileName?: string,
  mimeType = 'application/pdf'
): boolean {
  const check = validateDriveUrl(rawUrl);
  if (!check.valid) {
    showAndroidNoticeToast(check.reason || 'Download link is unavailable.', true);
    return false;
  }

  const targetUrl = check.url;

  if (isGoogleDriveUrl(targetUrl)) {
    return openExternalDriveInAndroid(targetUrl);
  }

  try {
    if (
      window.MKRAcademyAndroid &&
      typeof window.MKRAcademyAndroid.downloadFile === 'function'
    ) {
      window.MKRAcademyAndroid.downloadFile(targetUrl, fileName, mimeType);
      return true;
    }
  } catch {
    // Fall back to external viewer/browser below
  }

  return openExternalDriveInAndroid(targetUrl);
}
