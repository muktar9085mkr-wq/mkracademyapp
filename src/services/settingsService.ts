import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { AppPublicSettings, CountdownSettings, ThemeAccentPreset } from '../types';
import { logAdminActivity } from './auditService';

const SETTINGS_COLLECTION = 'appSettings';
const PUBLIC_DOC = 'public';

export const DEFAULT_EXAM_YEAR = '2027';
export const DEFAULT_EXAM_BOARD = 'HSLC';
export const DEFAULT_THEME_PRESET: ThemeAccentPreset = 'crimson';
export const DEFAULT_COUNTDOWN_TARGET_DATE = '2027-02-15';
export const DEFAULT_APP_LOGO_PATH = '/icon-192.png';

/**
 * Resolves a logo image URL (supporting relative paths, HTTPS URLs, data URIs,
 * and Google Drive file links) cleanly for header/footer <img> rendering.
 */
export function resolveLogoImageUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return DEFAULT_APP_LOGO_PATH;

  if (trimmed.startsWith('data:image/') || trimmed.startsWith('/')) {
    return trimmed;
  }

  // Convert Google Drive share links into direct high-res thumbnail URLs
  if (trimmed.includes('drive.google.com')) {
    const fileMatch =
      trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
      trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (fileMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w512`;
    }
  }

  return trimmed;
}

export const THEME_PRESETS: Record<
  ThemeAccentPreset,
  { id: ThemeAccentPreset; label: string; description: string; swatchHex: string; badgeBgClass: string }
> = {
  crimson: {
    id: 'crimson',
    label: 'Classic Crimson',
    description: 'Signature MKR red accent with crisp white header',
    swatchHex: '#b91c1c',
    badgeBgClass: 'bg-[#b91c1c]'
  },
  royal: {
    id: 'royal',
    label: 'Royal Blue',
    description: 'Focused academic blue palette for board batches',
    swatchHex: '#1d4ed8',
    badgeBgClass: 'bg-[#1d4ed8]'
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald Green',
    description: 'Fresh evergreen scholarship accent theme',
    swatchHex: '#047857',
    badgeBgClass: 'bg-[#047857]'
  },
  indigo: {
    id: 'indigo',
    label: 'Deep Indigo',
    description: 'Modern indigo board exam edition',
    swatchHex: '#4338ca',
    badgeBgClass: 'bg-[#4338ca]'
  }
};

export function getEffectiveExamYear(settings?: AppPublicSettings | null): string {
  const raw = String(settings?.examYear || '').trim();
  if (/^20\d{2}$/.test(raw)) {
    return raw;
  }
  return DEFAULT_EXAM_YEAR;
}

export function getEffectiveExamBoardLabel(settings?: AppPublicSettings | null): string {
  const raw = String(settings?.examBoardLabel || '').trim();
  return raw || DEFAULT_EXAM_BOARD;
}

export function getEffectiveExamTitle(settings?: AppPublicSettings | null): string {
  return `${getEffectiveExamBoardLabel(settings)} ${getEffectiveExamYear(settings)}`;
}

export function getEffectiveThemePreset(settings?: AppPublicSettings | null): ThemeAccentPreset {
  const raw = settings?.themePreset;
  if (raw && raw in THEME_PRESETS) {
    return raw;
  }
  return DEFAULT_THEME_PRESET;
}

export function getEffectiveAnnouncement(settings?: AppPublicSettings | null): string {
  const year = getEffectiveExamYear(settings);
  const board = getEffectiveExamBoardLabel(settings);
  const raw = settings?.announcement?.trim();
  if (!raw) {
    return `Special Launch: Get up to 50% discount on all ${board} ${year} Assamese & English medium note sets!`;
  }
  if (year !== DEFAULT_EXAM_YEAR) {
    return raw.replace(/HSLC[\s-]*2027/gi, `${board} ${year}`).replace(/\b2027\b/g, year);
  }
  return raw;
}

export const DEFAULT_SETTINGS: AppPublicSettings = {
  logo: {
    imageUrl: DEFAULT_APP_LOGO_PATH,
    text: 'MKR',
    highlightText: 'ACADEMY',
    subtitle: 'Quality Notes • Better Results',
    iconPreset: 'graduation',
    showImageOnly: false
  },
  examYear: DEFAULT_EXAM_YEAR,
  examBoardLabel: DEFAULT_EXAM_BOARD,
  themePreset: DEFAULT_THEME_PRESET,
  banner: {
    enabled: true,
    title: 'HSLC 2027 Special Preparation Notes',
    subtitle: 'High-scoring Chapter-wise Notes & Solved Papers in Assamese and English Mediums.',
    badgeText: 'HSLC 2027 Target 90%+',
    ctaText: 'Explore Notes',
    destinationUrl: '#notes'
  },
  social: {
    whatsapp: '7002958511',
    whatsappEnabled: true,
    telegram: 'https://t.me/mkr_academy_official',
    telegramEnabled: false,
    youtube: 'https://youtube.com/@mkracademy01',
    youtubeEnabled: true,
    instagram: 'https://instagram.com/mkr__academy',
    instagramEnabled: true,
    email: 'muktar9085mkr@gmail.com',
    emailEnabled: true,
    supportPhone: '+91 7002958511',
    supportPhoneEnabled: true
  },
  countdown: {
    mode: 'auto',
    daysLeft: 95,
    targetDate: DEFAULT_COUNTDOWN_TARGET_DATE,
    label: 'Days Left'
  },
  announcement: 'Special Launch: Get up to 50% discount on all HSLC 2027 Assamese & English medium note sets!',
  brandTagline: 'Quality Notes. Better Preparation. Better Results.'
};

export const DEFAULT_WHATSAPP_DIGITS = '917002958511';

/**
 * Normalize a phone/WhatsApp string to country-prefixed digits for https://wa.me/<digits>
 */
export function formatWhatsAppDigits(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return DEFAULT_WHATSAPP_DIGITS;
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Format phone number cleanly for display as +91 XXXXXXXXXX without double +91 91...
 */
export function formatIndianPhoneDisplay(raw?: string | null): string {
  const digits = formatWhatsAppDigits(raw);
  if (digits.startsWith('91') && digits.length === 12) {
    return `+91 ${digits.slice(2)}`;
  }
  return `+${digits}`;
}

/**
 * Safely format an ISO date or timestamp without ever rendering "Invalid Date"
 */
export function formatSafeDate(
  val?: string | number | Date | null,
  options?: Intl.DateTimeFormatOptions,
  fallback: string = 'N/A',
  includeTime: boolean = false
): string {
  if (val === undefined || val === null || val === '') return fallback;
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return fallback;
  return includeTime ? d.toLocaleString('en-IN', options) : d.toLocaleDateString('en-IN', options);
}

/**
 * Compute displayed days left from public countdown settings
 */
export function computeEffectiveDaysLeft(countdown?: CountdownSettings | null): number {
  if (countdown?.mode === 'manual') {
    const parsed = Number(countdown.daysLeft);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.floor(parsed));
    }
  }

  const rawDate = (countdown?.targetDate || DEFAULT_COUNTDOWN_TARGET_DATE).trim();
  const target = new Date(`${rawDate}T09:00:00+05:30`);
  const fallbackTarget = new Date(`${DEFAULT_COUNTDOWN_TARGET_DATE}T09:00:00+05:30`);
  const validTarget = isNaN(target.getTime()) ? fallbackTarget : target;
  const diffTime = validTarget.getTime() - Date.now();
  return Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
}

function mergePublicSettings(data: Record<string, any> | undefined): AppPublicSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...(data || {}),
    logo: {
      ...DEFAULT_SETTINGS.logo,
      ...(data?.logo || {})
    },
    social: {
      ...DEFAULT_SETTINGS.social,
      ...(data?.social || {})
    },
    banner: {
      ...DEFAULT_SETTINGS.banner,
      ...(data?.banner || {})
    },
    countdown: {
      ...DEFAULT_SETTINGS.countdown!,
      ...(data?.countdown || {})
    }
  } as AppPublicSettings;
}

/**
 * Fetch public settings from Firestore
 */
export async function getPublicSettings(): Promise<AppPublicSettings> {
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, PUBLIC_DOC);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      // Seed default settings if not exists
      try {
        await setDoc(docRef, DEFAULT_SETTINGS);
      } catch (e) {
        // May fail if not signed in as admin yet
      }
      return DEFAULT_SETTINGS;
    }

    return mergePublicSettings(docSnap.data());
  } catch (error) {
    console.warn('Could not fetch remote settings, using default:', error);
    return DEFAULT_SETTINGS;
  }
}

/**
 * Real-time subscription to public settings from Firestore
 */
export function subscribeToPublicSettings(
  onUpdate: (settings: AppPublicSettings) => void
): () => void {
  const docRef = doc(db, SETTINGS_COLLECTION, PUBLIC_DOC);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        onUpdate(mergePublicSettings(snapshot.data()));
      } else {
        onUpdate(DEFAULT_SETTINGS);
      }
    },
    (error) => {
      console.warn('Real-time settings subscription issue:', error);
    }
  );
}

/**
 * Update public settings (Admin only)
 */
export async function updatePublicSettings(newSettings: Partial<AppPublicSettings>): Promise<void> {
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, PUBLIC_DOC);
    await setDoc(docRef, {
      ...newSettings,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    logAdminActivity({
      action: 'SETTINGS_UPDATE',
      targetId: 'public',
      targetType: 'settings',
      details: { updatedKeys: Object.keys(newSettings) }
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${PUBLIC_DOC}`);
  }
}
