/**
 * MKR Academy - Free PDF Library Helpers
 * Shared subject color palette, automatic file type/size detection,
 * category options, and local bookmark persistence.
 */

import { Product } from '../types';

export type FreePdfSubjectId =
  | 'assamese'
  | 'english'
  | 'science'
  | 'social-science'
  | 'mathematics';

export interface SubjectAccentTheme {
  id: FreePdfSubjectId | 'other';
  name: string;
  assameseName: string;
  // Document SVG / icon palette
  docAccentHex: string;
  docFoldHex: string;
  iconWellBg: string;
  iconWellBorder: string;
  // Subject label & active filter chip styling
  labelText: string;
  labelBg: string;
  labelBorder: string;
  activeFilterBg: string;
  activeFilterText: string;
  activeFilterBorder: string;
  hoverBorder: string;
  cardTintBg: string;
}

export const FREE_PDF_SUBJECT_THEMES: Record<FreePdfSubjectId | 'other', SubjectAccentTheme> = {
  assamese: {
    id: 'assamese',
    name: 'Assamese',
    assameseName: 'অসমীয়া',
    docAccentHex: '#E11D48',
    docFoldHex: '#FECDD3',
    iconWellBg: 'bg-rose-50',
    iconWellBorder: 'border-rose-200/80',
    labelText: 'text-rose-700',
    labelBg: 'bg-rose-50',
    labelBorder: 'border-rose-200/80',
    activeFilterBg: 'bg-rose-600',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-rose-600',
    hoverBorder: 'hover:border-rose-300',
    cardTintBg: 'bg-rose-50/40'
  },
  english: {
    id: 'english',
    name: 'English',
    assameseName: 'ইংৰাজী',
    docAccentHex: '#2563EB',
    docFoldHex: '#BFDBFE',
    iconWellBg: 'bg-blue-50',
    iconWellBorder: 'border-blue-200/80',
    labelText: 'text-blue-700',
    labelBg: 'bg-blue-50',
    labelBorder: 'border-blue-200/80',
    activeFilterBg: 'bg-blue-600',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-blue-600',
    hoverBorder: 'hover:border-blue-300',
    cardTintBg: 'bg-blue-50/40'
  },
  science: {
    id: 'science',
    name: 'Science',
    assameseName: 'সাধাৰণ বিজ্ঞান',
    docAccentHex: '#059669',
    docFoldHex: '#A7F3D0',
    iconWellBg: 'bg-emerald-50',
    iconWellBorder: 'border-emerald-200/80',
    labelText: 'text-emerald-700',
    labelBg: 'bg-emerald-50',
    labelBorder: 'border-emerald-200/80',
    activeFilterBg: 'bg-emerald-600',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-emerald-600',
    hoverBorder: 'hover:border-emerald-300',
    cardTintBg: 'bg-emerald-50/40'
  },
  'social-science': {
    id: 'social-science',
    name: 'Social Science',
    assameseName: 'সমাজ বিজ্ঞান',
    docAccentHex: '#7C3AED',
    docFoldHex: '#DDD6FE',
    iconWellBg: 'bg-purple-50',
    iconWellBorder: 'border-purple-200/80',
    labelText: 'text-purple-700',
    labelBg: 'bg-purple-50',
    labelBorder: 'border-purple-200/80',
    activeFilterBg: 'bg-purple-600',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-purple-600',
    hoverBorder: 'hover:border-purple-300',
    cardTintBg: 'bg-purple-50/40'
  },
  mathematics: {
    id: 'mathematics',
    name: 'Mathematics',
    assameseName: 'গণিত',
    docAccentHex: '#EA580C',
    docFoldHex: '#FED7AA',
    iconWellBg: 'bg-orange-50',
    iconWellBorder: 'border-orange-200/80',
    labelText: 'text-orange-700',
    labelBg: 'bg-orange-50',
    labelBorder: 'border-orange-200/80',
    activeFilterBg: 'bg-orange-600',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-orange-600',
    hoverBorder: 'hover:border-orange-300',
    cardTintBg: 'bg-orange-50/40'
  },
  other: {
    id: 'other',
    name: 'Study Material',
    assameseName: 'অধ্যয়ন সামগ্ৰী',
    docAccentHex: '#B91C1C',
    docFoldHex: '#FECACA',
    iconWellBg: 'bg-red-50',
    iconWellBorder: 'border-red-200/80',
    labelText: 'text-red-700',
    labelBg: 'bg-red-50',
    labelBorder: 'border-red-200/80',
    activeFilterBg: 'bg-red-700',
    activeFilterText: 'text-white',
    activeFilterBorder: 'border-red-700',
    hoverBorder: 'hover:border-red-300',
    cardTintBg: 'bg-red-50/40'
  }
};

export const FREE_PDF_ORDERED_SUBJECT_IDS: FreePdfSubjectId[] = [
  'assamese',
  'english',
  'science',
  'social-science',
  'mathematics'
];

export const FREE_PDF_CATEGORY_OPTIONS: string[] = [
  'Notes',
  'Important Questions',
  'PYQ',
  'Model Paper',
  'Formula Sheet',
  'Revision Notes',
  'Study Material'
];

/**
 * Resolves the canonical subject accent theme for any free PDF record.
 */
export function resolveFreePdfSubjectTheme(item: {
  subject?: string;
  pdfFileName?: string;
  title?: string;
}): SubjectAccentTheme {
  const s = (item.subject || '').toLowerCase().replace(/[-\s]+/g, '');
  const title = (item.title || '').toLowerCase();
  const fileName = (item.pdfFileName || '').toLowerCase();

  if (
    s === 'assamese' ||
    s === 'milassamese' ||
    (s === 'othersubjects' && (fileName.includes('assamese') || item.title?.includes('ইণ্টাৰনেটৰ')))
  ) {
    return FREE_PDF_SUBJECT_THEMES.assamese;
  }
  if (
    s === 'english' ||
    (s === 'othersubjects' && (fileName.includes('english') || title.includes('madam rides the bus')))
  ) {
    return FREE_PDF_SUBJECT_THEMES.english;
  }
  if (s === 'science' || s === 'generalscience') {
    return FREE_PDF_SUBJECT_THEMES.science;
  }
  if (s === 'socialscience' || s === 'social') {
    return FREE_PDF_SUBJECT_THEMES['social-science'];
  }
  if (s === 'mathematics' || s === 'maths' || s === 'math') {
    return FREE_PDF_SUBJECT_THEMES.mathematics;
  }
  return FREE_PDF_SUBJECT_THEMES.other;
}

/**
 * Infers a clean category label for a free PDF without altering existing records.
 */
export function resolveFreePdfCategory(item: Partial<Product>): string {
  if (item.freeCategory && item.freeCategory.trim()) {
    return item.freeCategory.trim();
  }
  if (item.pyqType) return 'PYQ';
  const tags = (item.tags || []).map((t) => t.toLowerCase());
  const title = (item.title || '').toLowerCase();
  if (tags.some((t) => t.includes('previous year') || t.includes('pyq')) || title.includes('pyq') || title.includes('question paper')) {
    return 'PYQ';
  }
  if (tags.some((t) => t.includes('model')) || title.includes('model paper')) {
    return 'Model Paper';
  }
  if (tags.some((t) => t.includes('formula')) || title.includes('formula')) {
    return 'Formula Sheet';
  }
  if (tags.some((t) => t.includes('revision')) || title.includes('revision')) {
    return 'Revision Notes';
  }
  if (tags.some((t) => t.includes('important'))) {
    return 'Important Questions';
  }
  if (tags.some((t) => t.includes('chapter'))) {
    return 'Notes';
  }
  return 'Study Material';
}

/**
 * Automatically detects a concise file-type badge (defaulting to PDF).
 */
export function detectPdfFileType(item: {
  fileType?: string;
  pdfFileName?: string;
  driveFileLink?: string;
}): string {
  const raw = `${item.pdfFileName || ''} ${item.driveFileLink || ''} ${item.fileType || ''}`.toLowerCase();
  if (raw.includes('.pptx') || raw.includes('.ppt') || raw.includes('presentation')) return 'PPT';
  if (raw.includes('.xlsx') || raw.includes('.xls') || raw.includes('spreadsheet')) return 'XLS';
  if (raw.includes('.docx') || raw.includes('.doc') || raw.includes('wordprocessing')) return 'DOC';
  return 'PDF';
}

/**
 * Formats byte count into a clean readable string (e.g., 420 KB, 2.4 MB).
 */
export function formatFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2).replace(/\.?0+$/, '')} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/**
 * Resolves displayable file size string from a PDF record (never fabricates fake sizes).
 */
export function getFreePdfSizeDisplay(item: Partial<Product>): string {
  if (item.fileSizeLabel && item.fileSizeLabel.trim()) {
    return item.fileSizeLabel.trim();
  }
  if (typeof item.fileSizeBytes === 'number' && item.fileSizeBytes > 0) {
    return formatFileSize(item.fileSizeBytes);
  }
  return '';
}

/**
 * Checks whether a coverImagePath is an intentional custom thumbnail
 * (ignores blank values and legacy default Unsplash placeholders).
 */
export function hasCustomThumbnail(coverImagePath?: string): boolean {
  if (!coverImagePath || !coverImagePath.trim()) return false;
  const lower = coverImagePath.trim().toLowerCase();
  if (
    lower.includes('images.unsplash.com/photo-1456513080510-7bf3a84b82f8') ||
    lower.includes('images.unsplash.com/photo-1532094349884-543bc11b234d')
  ) {
    return false;
  }
  return true;
}

/**
 * Clean student description for a free PDF card.
 */
export function getFreePdfDescription(item: Partial<Product>): string {
  const short = (item.shortDescription || '').trim();
  if (short) return short;
  const desc = (item.description || '').trim();
  if (desc) return desc.split('\n')[0];
  if (item.chapters && item.chapters.length > 0) {
    return `Chapter: ${item.chapters.join(', ')}`;
  }
  return `Free ${item.subject || 'study material'} PDF prepared for ${item.classLevel || 'board exam'} students.`;
}

/**
 * Attempts a safe HEAD request to detect Content-Length for direct PDF URLs.
 * Silently returns null for CORS-restricted or Google Drive viewer links.
 */
export async function probeRemotePdfSize(url: string): Promise<{ bytes: number; label: string } | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  // Skip Google Drive share pages (they return HTML headers, not PDF bytes)
  if (/drive\.google\.com\/file\/d\//i.test(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') || 0);
    if (Number.isFinite(len) && len > 0) {
      return { bytes: len, label: formatFileSize(len) };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Local bookmark storage for students' favorite Free PDFs
const BOOKMARKS_KEY = 'mkr_bookmarked_free_pdfs';

export function getBookmarkedFreePdfIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function toggleBookmarkedFreePdfId(id: string): { bookmarked: boolean; ids: Set<string> } {
  const current = getBookmarkedFreePdfIds();
  let bookmarked = false;
  if (current.has(id)) {
    current.delete(id);
    bookmarked = false;
  } else {
    current.add(id);
    bookmarked = true;
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(Array.from(current)));
      window.dispatchEvent(new CustomEvent('mkr:free-pdf-bookmarks-updated'));
    }
  } catch {
    // Ignore storage quota errors
  }
  return { bookmarked, ids: current };
}
