import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  ArrowUpDown,
  ArrowLeft,
  Eye,
  Download,
  AlertCircle,
  Share2,
  Lock,
  Bookmark,
  ExternalLink,
  X,
  FileText
} from 'lucide-react';
import { Product } from '../../types';
import { useAuth } from '../../context/AuthContext';
import {
  isFreeNote,
  matchFreeNoteSubject
} from '../../services/productService';
import {
  shareOrCopyProduct,
  storePendingDownload,
  triggerFileDownload,
  recordDownloadEvent,
  isAndroidWebViewApp,
  getDriveFileId,
  openExternalDriveInAndroid
} from '../../services/downloadService';
import {
  FREE_PDF_ORDERED_SUBJECT_IDS,
  FREE_PDF_SUBJECT_THEMES,
  resolveFreePdfSubjectTheme,
  resolveFreePdfCategory,
  detectPdfFileType,
  getFreePdfSizeDisplay,
  hasCustomThumbnail,
  getFreePdfDescription,
  getBookmarkedFreePdfIds,
  toggleBookmarkedFreePdfId
} from '../../utils/freePdfHelpers';
import { FreePdfDocumentIcon } from '../common/FreePdfDocumentIcon';

interface FreePdfsViewProps {
  products?: Product[];
  freeNotes?: Product[];
  onViewDetails: (product: Product) => void;
  onNavigateToAdmin?: () => void;
  selectedSubjectId?: string | null;
  onSelectSubject?: (subjectId: string | null) => void;
  previewPdf?: Product | null;
  onPreviewPdf?: (product: Product | null) => void;
  onRequireAuth?: () => void;
}

type SortMode = 'newest' | 'oldest' | 'title';

export const FreePdfsView: React.FC<FreePdfsViewProps> = ({
  products = [],
  freeNotes,
  onViewDetails,
  selectedSubjectId: propSubjectId,
  onSelectSubject,
  previewPdf: propPreviewPdf,
  onPreviewPdf,
  onRequireAuth
}) => {
  const { user } = useAuth();
  const isAndroidApp = isAndroidWebViewApp();

  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(() => getBookmarkedFreePdfIds());
  const [bookmarkToast, setBookmarkToast] = useState<string | null>(null);

  // Sync bookmark state across tabs/components
  useEffect(() => {
    const syncBookmarks = () => setBookmarkedIds(getBookmarkedFreePdfIds());
    window.addEventListener('mkr:free-pdf-bookmarks-updated', syncBookmarks);
    window.addEventListener('storage', syncBookmarks);
    return () => {
      window.removeEventListener('mkr:free-pdf-bookmarks-updated', syncBookmarks);
      window.removeEventListener('storage', syncBookmarks);
    };
  }, []);

  // Active Subject Filter ('all' by default so students immediately see all Free PDFs)
  const [internalSubjectId, setInternalSubjectId] = useState<string>('all');
  const activeFilter =
    propSubjectId === undefined || propSubjectId === null || propSubjectId === ''
      ? internalSubjectId
      : propSubjectId;

  const setActiveFilter = (id: string) => {
    setInternalSubjectId(id);
    if (onSelectSubject) {
      onSelectSubject(id === 'all' ? null : id);
    }
  };

  // Search & Sorting
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<SortMode>('newest');

  // In-App PDF Preview state
  const [internalPreviewPdf, setInternalPreviewPdf] = useState<Product | null>(null);
  const previewPdf = propPreviewPdf !== undefined ? propPreviewPdf : internalPreviewPdf;
  const setPreviewPdf = (prod: Product | null) => {
    if (onPreviewPdf) {
      onPreviewPdf(prod);
    } else {
      setInternalPreviewPdf(prod);
    }
  };

  // Merge published Free Notes from real-time freeNotes collection + any free products (deduplicated)
  const allFreeNotes = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => {
      if (isFreeNote(p)) {
        map.set(p.id, { ...p, isFree: true });
      }
    });
    (freeNotes || []).forEach((p) => {
      if (p && p.published !== false) {
        map.set(p.id, { ...p, isFree: true });
      }
    });
    return Array.from(map.values());
  }, [freeNotes, products]);

  // Subject counts dynamically computed from real Firestore records
  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allFreeNotes.length, saved: 0 };
    FREE_PDF_ORDERED_SUBJECT_IDS.forEach((id) => {
      counts[id] = allFreeNotes.filter((p) => matchFreeNoteSubject(p, id)).length;
    });
    counts.saved = allFreeNotes.filter((p) => bookmarkedIds.has(p.id)).length;
    return counts;
  }, [allFreeNotes, bookmarkedIds]);

  // Filtered & sorted list
  const displayedNotes = useMemo(() => {
    let list = allFreeNotes;

    if (activeFilter === 'saved') {
      list = list.filter((p) => bookmarkedIds.has(p.id));
    } else if (activeFilter && activeFilter !== 'all') {
      list = list.filter((p) => matchFreeNoteSubject(p, activeFilter));
    }

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter((p) => {
        const theme = resolveFreePdfSubjectTheme(p);
        const category = resolveFreePdfCategory(p);
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.subject || '').toLowerCase().includes(q) ||
          theme.name.toLowerCase().includes(q) ||
          theme.assameseName.toLowerCase().includes(q) ||
          category.toLowerCase().includes(q) ||
          (p.shortDescription || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q) ||
          (p.classLevel || '').toLowerCase().includes(q) ||
          (p.medium || '').toLowerCase().includes(q) ||
          (p.pdfFileName || '').toLowerCase().includes(q) ||
          (p.chapters || []).some((c) => c.toLowerCase().includes(q)) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      });
    }

    return [...list].sort((a, b) => {
      if (sortOrder === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortOrder === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [allFreeNotes, activeFilter, search, sortOrder, bookmarkedIds]);

  const getPreviewEmbedUrl = (url?: string): string | null => {
    if (!url) return null;
    const fileId = getDriveFileId(url);
    if (fileId) {
      return `https://drive.google.com/file/d/${fileId}/preview`;
    }
    return url;
  };

  const handleDownload = (product: Product) => {
    if (!user) {
      storePendingDownload(product);
      setAuthNotice(
        `Please create a student account or log in to download "${product.title}". Your download will resume automatically right after sign-in.`
      );
      if (onRequireAuth) {
        onRequireAuth();
      }
      return;
    }

    triggerFileDownload(product);
    recordDownloadEvent(product, undefined, true);
  };

  const handleShare = async (product: Product) => {
    const res = await shareOrCopyProduct(product);
    if (res.action === 'copied') {
      setCopiedId(product.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const handleToggleBookmark = (product: Product) => {
    const { bookmarked, ids } = toggleBookmarkedFreePdfId(product.id);
    setBookmarkedIds(new Set(ids));
    setBookmarkToast(
      bookmarked ? `Saved "${product.title}" to bookmarks.` : `Removed "${product.title}" from bookmarks.`
    );
    setTimeout(() => setBookmarkToast(null), 2200);
  };

  const markImageBroken = (id: string) => {
    setBrokenImages((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const activeSubjectTheme =
    activeFilter !== 'all' && activeFilter !== 'saved'
      ? FREE_PDF_SUBJECT_THEMES[activeFilter as keyof typeof FREE_PDF_SUBJECT_THEMES]
      : null;

  // Full-Page In-App PDF Reader
  if (previewPdf) {
    const embedUrl = getPreviewEmbedUrl(previewPdf.driveFileLink) || previewPdf.driveFileLink;
    const readerTheme = resolveFreePdfSubjectTheme(previewPdf);
    const readerCategory = resolveFreePdfCategory(previewPdf);
    const readerSize = getFreePdfSizeDisplay(previewPdf);

    return (
      <div className="w-full min-h-[calc(100vh-140px)] bg-stone-950 text-white flex flex-col">
        <div className="bg-stone-900 px-4 sm:px-6 lg:px-8 py-3 border-b border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setPreviewPdf(null)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 text-stone-300" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-white truncate">
                {previewPdf.title}
              </h1>
              <p className="text-[11px] text-stone-400 truncate">
                {[readerTheme.name, readerCategory, previewPdf.classLevel, readerSize]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleShare(previewPdf)}
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
              title="Share PDF"
              aria-label="Share PDF"
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline whitespace-nowrap">
                {copiedId === previewPdf.id ? 'Copied' : 'Share'}
              </span>
            </button>

            {previewPdf.driveFileLink && (
              <button
                type="button"
                onClick={() => handleDownload(previewPdf)}
                className="min-h-[40px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {isAndroidApp ? (
                  <>
                    <ExternalLink className="w-4 h-4" />
                    <span>Open PDF</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 bg-stone-950 p-3 sm:p-6 flex flex-col items-center gap-3">
          {embedUrl ? (
            <>
              {isAndroidApp && previewPdf.driveFileLink && (
                <div className="w-full max-w-6xl bg-stone-900 border border-stone-800 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-stone-300">
                  <span>
                    PDF blank or asking for permission? Open it directly in Google Drive or your browser.
                  </span>
                  <button
                    type="button"
                    onClick={() => openExternalDriveInAndroid(previewPdf.driveFileLink)}
                    className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold shrink-0 whitespace-nowrap cursor-pointer flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open PDF</span>
                  </button>
                </div>
              )}
              <div className="w-full max-w-6xl min-h-[70vh] flex flex-col rounded-2xl overflow-hidden border border-stone-800 bg-stone-900 shadow-2xl">
                <iframe
                  src={embedUrl}
                  title={previewPdf.title}
                  className="w-full h-full flex-1 min-h-[70vh] border-0 bg-white"
                  allow="autoplay"
                />
              </div>
            </>
          ) : (
            <div className="bg-white text-stone-900 rounded-2xl max-w-md w-full p-8 shadow-xl text-center space-y-4 my-auto border border-stone-200">
              <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
                <AlertCircle className="w-7 h-7" />
              </div>
              <h2 className="font-bold text-stone-900 text-base">{previewPdf.title}</h2>
              <p className="text-xs text-stone-600">
                No direct preview URL is attached for this document.
              </p>
              <button
                type="button"
                onClick={() => {
                  const target = previewPdf;
                  setPreviewPdf(null);
                  onViewDetails(target);
                }}
                className="min-h-[44px] px-6 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                View Note Details
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[calc(100vh-140px)] bg-white overflow-x-clip">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-6 min-w-0">
        {/* Mandatory Sign-up Notice (shown only when a logged-out user clicks Download) */}
        {authNotice && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start justify-between gap-3 text-xs sm:text-sm text-amber-900 shadow-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0 leading-relaxed">
                <span className="font-bold">Sign in required: </span>
                <span>{authNotice}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              aria-label="Dismiss notice"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-amber-700 hover:bg-amber-100 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Premium Clean Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-stone-200/90">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-bold text-red-700 tracking-wide">
              MKR Academy Library
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight leading-tight text-balance">
              Free Study Materials
            </h1>
            <p className="text-sm sm:text-[15px] text-stone-600 leading-relaxed">
              Download free notes, important questions, PYQs and study materials.
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-sm">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 tabular-nums leading-none">
                {allFreeNotes.length}
              </span>
              <span className="text-xs font-semibold text-stone-500">
                {allFreeNotes.length === 1 ? 'Free PDF' : 'Free PDFs'}
              </span>
            </div>
            {subjectCounts.saved > 0 && (
              <>
                <span className="h-5 w-px bg-stone-200" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setActiveFilter(activeFilter === 'saved' ? 'all' : 'saved')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-red-700 cursor-pointer whitespace-nowrap"
                >
                  <Bookmark
                    className={`w-4 h-4 ${activeFilter === 'saved' ? 'fill-red-700 text-red-700' : 'text-stone-400'}`}
                  />
                  <span className="tabular-nums">{subjectCounts.saved} saved</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Search, Subject Filter Tabs & Sort Toolbar */}
        <section className="space-y-3.5" aria-label="Search and filter free PDFs">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PDF by title, subject or keyword..."
                className="w-full min-h-[44px] bg-stone-50 focus:bg-white text-stone-900 placeholder-stone-400 text-sm rounded-xl pl-10 pr-10 py-2.5 border border-stone-200 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/10 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Sort Control */}
            <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
              <span className="text-xs font-medium text-stone-500 tabular-nums whitespace-nowrap md:hidden">
                Showing {displayedNotes.length} of {allFreeNotes.length}
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-600 shrink-0">
                <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span className="hidden sm:inline whitespace-nowrap">Sort</span>
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortMode)}
                  aria-label="Sort PDFs"
                  className="min-h-[44px] bg-stone-50 border border-stone-200 text-stone-800 font-semibold text-xs sm:text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-red-600 cursor-pointer"
                >
                  <option value="newest">Latest uploads</option>
                  <option value="oldest">Oldest first</option>
                  <option value="title">Title (A–Z)</option>
                </select>
              </label>
            </div>
          </div>

          {/* Interactive Subject Filter Bar (Horizontally scrollable on mobile, wraps cleanly on desktop) */}
          <div className="flex items-center justify-between gap-4 min-w-0">
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible min-w-0 flex-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="tablist"
              aria-label="Filter by subject"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeFilter === 'all'}
                onClick={() => setActiveFilter('all')}
                className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
                  activeFilter === 'all'
                    ? 'bg-red-700 text-white border-red-700 shadow-xs'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-red-300 hover:text-red-700'
                }`}
              >
                <span>All PDFs</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    activeFilter === 'all' ? 'text-red-100' : 'text-stone-400'
                  }`}
                >
                  {subjectCounts.all}
                </span>
              </button>

              {FREE_PDF_ORDERED_SUBJECT_IDS.map((subjectId) => {
                const theme = FREE_PDF_SUBJECT_THEMES[subjectId];
                const isActive = activeFilter === subjectId;
                const count = subjectCounts[subjectId] || 0;

                return (
                  <button
                    key={subjectId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveFilter(subjectId)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
                      isActive
                        ? `${theme.activeFilterBg} ${theme.activeFilterText} ${theme.activeFilterBorder} shadow-xs`
                        : `bg-white ${theme.labelText} border-stone-200 ${theme.hoverBorder} hover:bg-stone-50`
                    }`}
                  >
                    <span>{theme.name}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        isActive ? 'text-white/80' : 'text-stone-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                role="tab"
                aria-selected={activeFilter === 'saved'}
                onClick={() => setActiveFilter('saved')}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  activeFilter === 'saved'
                    ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                }`}
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${activeFilter === 'saved' ? 'fill-white' : ''}`}
                />
                <span>Saved</span>
                {subjectCounts.saved > 0 && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      activeFilter === 'saved' ? 'text-stone-300' : 'text-stone-400'
                    }`}
                  >
                    {subjectCounts.saved}
                  </span>
                )}
              </button>
            </div>

            <span className="hidden md:inline-block text-xs font-medium text-stone-500 tabular-nums whitespace-nowrap shrink-0">
              Showing {displayedNotes.length} of {allFreeNotes.length} PDFs
            </span>
          </div>
        </section>

        {/* Empty State */}
        {displayedNotes.length === 0 ? (
          <div className="bg-stone-50/80 border border-stone-200 rounded-2xl px-6 py-14 text-center max-w-lg mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-700 border border-red-100 flex items-center justify-center mx-auto">
              <FileText className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-stone-900">
                {activeFilter === 'saved'
                  ? 'No bookmarked PDFs yet'
                  : search
                  ? 'No PDFs match your search'
                  : activeSubjectTheme
                  ? `No free PDFs in ${activeSubjectTheme.name} yet`
                  : 'No free PDFs available yet'}
              </h2>
              <p className="text-xs sm:text-sm text-stone-500">
                {activeFilter === 'saved'
                  ? 'Tap the bookmark icon on any PDF card to save it here for quick revision.'
                  : search
                  ? 'Try another keyword or clear your filters to browse all free study materials.'
                  : 'New notes and question papers added by MKR Academy will appear here automatically.'}
              </p>
            </div>
            {(search || activeFilter !== 'all') && (
              <div className="flex items-center justify-center gap-2 pt-1">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="min-h-[42px] px-4 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-800 text-xs font-semibold cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
                {activeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="min-h-[42px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    View all PDFs
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Responsive PDF Card Grid: Full-width cards on mobile, 2 cols tablet/desktop, 3 cols xl */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {displayedNotes.map((product) => {
              const theme = resolveFreePdfSubjectTheme(product);
              const category = resolveFreePdfCategory(product);
              const fileType = detectPdfFileType(product);
              const sizeLabel = getFreePdfSizeDisplay(product);
              const description = getFreePdfDescription(product);
              const showCustomImg =
                hasCustomThumbnail(product.coverImagePath) && !brokenImages.has(product.id);
              const isBookmarked = bookmarkedIds.has(product.id);

              return (
                <article
                  key={product.id}
                  className={`group bg-white rounded-2xl border border-stone-200/90 ${theme.hoverBorder} shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:shadow-[0_10px_24px_-8px_rgba(0,0,0,0.1)] transition-all duration-150 p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0`}
                >
                  {/* Top Content Row: Automatic PDF Icon Left + Info Center + Bookmark Right */}
                  <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
                    {/* Automatic Color-Coded PDF Icon (or optional custom thumbnail with graceful fallback) */}
                    <button
                      type="button"
                      onClick={() => setPreviewPdf(product)}
                      className="shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 rounded-2xl transition-transform duration-150 active:scale-95"
                      aria-label={`Preview ${product.title}`}
                    >
                      {showCustomImg ? (
                        <div
                          className={`w-16 h-[74px] sm:w-[72px] sm:h-[82px] rounded-2xl overflow-hidden border ${theme.iconWellBorder} ${theme.iconWellBg} shrink-0`}
                        >
                          <img
                            src={product.coverImagePath}
                            alt={product.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() => markImageBroken(product.id)}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <FreePdfDocumentIcon fileType={fileType} theme={theme} size="md" />
                      )}
                    </button>

                    {/* Title, Description & Subject/Category Metadata */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      {/* Subject & Category Row (Clean subtle typography with color-coded subject label) */}
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold min-w-0 leading-tight">
                          <span className={theme.labelText}>{theme.name}</span>
                          <span className="text-stone-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-stone-600 truncate">{category}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleBookmark(product)}
                          aria-label={isBookmarked ? `Remove ${product.title} from bookmarks` : `Bookmark ${product.title}`}
                          aria-pressed={isBookmarked}
                          title={isBookmarked ? 'Saved' : 'Save bookmark'}
                          className={`-mt-1 -mr-1.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            isBookmarked
                              ? 'text-red-700 bg-red-50 hover:bg-red-100'
                              : 'text-stone-400 hover:text-red-700 hover:bg-stone-100'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-red-700' : ''}`} />
                        </button>
                      </div>

                      {/* PDF Title */}
                      <h2
                        onClick={() => onViewDetails(product)}
                        className="text-[15px] sm:text-base font-bold text-stone-900 group-hover:text-red-700 transition-colors leading-snug line-clamp-2 cursor-pointer"
                        title={product.title}
                      >
                        {product.title}
                      </h2>

                      {/* Short Description */}
                      <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed line-clamp-2">
                        {description}
                      </p>

                      {/* File Metadata Line: File Type · File Size (or Page Count) · Class */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-[11px] font-medium text-stone-500 tabular-nums">
                        <span className="font-bold text-stone-700">{fileType}</span>
                        {sizeLabel ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{sizeLabel}</span>
                          </>
                        ) : product.pageCount ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{product.pageCount} pages</span>
                          </>
                        ) : null}
                        {product.classLevel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{product.classLevel}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Action Row: Prominent Download + View Preview */}
                  <div className="flex items-center gap-2.5 pt-3 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => handleDownload(product)}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-red-700 hover:bg-red-800 active:scale-[0.99] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
                    >
                      {isAndroidApp ? (
                        <>
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>Open PDF</span>
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Download PDF</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewPdf(product)}
                      className="min-h-[44px] px-3.5 rounded-xl border border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      aria-label={`Preview ${product.title}`}
                    >
                      <Eye className="w-4 h-4 text-stone-500 shrink-0" />
                      <span>Preview</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle Bookmark Confirmation Toast */}
      {bookmarkToast && (
        <div
          role="status"
          className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-stone-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg max-w-[90vw] truncate"
        >
          {bookmarkToast}
        </div>
      )}
    </div>
  );
};
