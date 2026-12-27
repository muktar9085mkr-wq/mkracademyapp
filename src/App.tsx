/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Product, Purchase, AppPublicSettings } from './types';
import {
  getPublishedProducts,
  subscribeToPublishedProducts,
  getFreeNotes,
  subscribeToFreeNotes
} from './services/productService';
import { getUserPurchases, subscribeToUserPurchases } from './services/orderService';
import {
  getPublicSettings,
  subscribeToPublicSettings,
  getEffectiveExamTitle,
  getEffectiveThemePreset
} from './services/settingsService';
import {
  getPendingDownload,
  clearPendingDownload,
  storePendingDownload,
  triggerFileDownload,
  recordDownloadEvent
} from './services/downloadService';

import { Navbar } from './components/common/Navbar';
import { Footer } from './components/common/Footer';
import { HomeView } from './components/student/HomeView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ForcePasswordChangeModal } from './components/student/ForcePasswordChangeModal';
import type { PolicyType } from './components/common/PolicyModal';
import { appLogger, lazyWithRetry, withTimeout } from './utils/appLogger';

const BrowseNotesView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/BrowseNotesView').then((m) => ({ default: m.BrowseNotesView })),
    'BrowseNotesView'
  )
);
const FreePdfsView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/FreePdfsView').then((m) => ({ default: m.FreePdfsView })),
    'FreePdfsView'
  )
);
const MyPurchasesView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/MyPurchasesView').then((m) => ({ default: m.MyPurchasesView })),
    'MyPurchasesView'
  )
);
const ProductDetailsView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/ProductDetailsView').then((m) => ({ default: m.ProductDetailsView })),
    'ProductDetailsView'
  )
);
const CheckoutView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/CheckoutView').then((m) => ({ default: m.CheckoutView })),
    'CheckoutView'
  )
);
const AuthView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/AuthView').then((m) => ({ default: m.AuthView })),
    'AuthView'
  )
);
const StudentProfileView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/StudentProfileView').then((m) => ({ default: m.StudentProfileView })),
    'StudentProfileView'
  )
);
const PolicyView = lazy(() =>
  lazyWithRetry(
    () => import('./components/common/PolicyView').then((m) => ({ default: m.PolicyView })),
    'PolicyView'
  )
);
const AdminDashboard = lazy(() =>
  lazyWithRetry(
    () => import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
    'AdminDashboard'
  )
);
const StaffAdminDashboard = lazy(() =>
  lazyWithRetry(
    () => import('./components/staff/StaffAdminDashboard').then((m) => ({ default: m.StaffAdminDashboard })),
    'StaffAdminDashboard'
  )
);
const PreviousPapersView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/PreviousPapersView').then((m) => ({ default: m.PreviousPapersView })),
    'PreviousPapersView'
  )
);
const SubjectsView = lazy(() =>
  lazyWithRetry(
    () => import('./components/student/SubjectsView').then((m) => ({ default: m.SubjectsView })),
    'SubjectsView'
  )
);

function RouteLoadingFallback({ message }: { message?: string }) {
  return (
    <div className="py-24 px-4 text-center space-y-4">
      <div className="w-10 h-10 border-3 border-red-700 border-t-transparent rounded-full animate-spin mx-auto"></div>
      <p className="text-sm font-semibold text-stone-600">
        {message || 'Loading MKR Academy notes & study materials...'}
      </p>
    </div>
  );
}

function LoadErrorCard({
  error,
  onRetry
}: {
  error: string;
  onRetry: () => void;
}) {
  return (
    <div className="py-16 px-4 max-w-md mx-auto">
      <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto font-black text-xl">
          !
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-extrabold text-stone-900">
            Could Not Load Study Materials
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
            {error}
          </p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
        >
          Retry
        </button>
      </div>
    </div>
  );
}

export type AppView =
  | 'home'
  | 'browse'
  | 'subjects'
  | 'free-pdfs'
  | 'purchases'
  | 'previous-papers'
  | 'admin'
  | 'staff'
  | 'product-details'
  | 'checkout'
  | 'auth'
  | 'profile'
  | 'policy';

export function getPolicyTypeFromUrl(): PolicyType {
  if (typeof window === 'undefined') return 'privacy';
  const pathname = window.location.pathname.toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const typeParam = searchParams.get('policy')?.toLowerCase() || searchParams.get('type')?.toLowerCase();

  if (typeParam === 'terms' || pathname.includes('terms')) return 'terms';
  if (typeParam === 'refund' || pathname.includes('refund')) return 'refund';
  if (typeParam === 'copyright' || pathname.includes('copyright')) return 'copyright';
  if (typeParam === 'grievance' || pathname.includes('grievance')) return 'grievance';
  if (typeParam === 'tax' || typeParam === 'tax-certin' || pathname.includes('tax') || pathname.includes('cert-in')) return 'tax-certin';
  if (typeParam === 'contact' || pathname.includes('contact') || pathname.includes('support')) return 'contact';
  if (typeParam === 'about' || pathname.includes('about')) return 'about';
  return 'privacy';
}

export function getAuthModeFromUrl(): 'login' | 'register' {
  if (typeof window === 'undefined') return 'login';
  const pathname = window.location.pathname.toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  if (pathname.startsWith('/register') || searchParams.get('mode') === 'register') {
    return 'register';
  }
  return 'login';
}

export function getViewFromUrl(): AppView {
  if (typeof window === 'undefined') return 'home';

  const pathname = window.location.pathname.toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const viewParam = searchParams.get('view')?.toLowerCase();

  // 1. Explicit view parameter in search query
  if (viewParam === 'home') return 'home';
  if (viewParam === 'subjects') return 'subjects';
  if (viewParam === 'notes' || viewParam === 'browse') return 'browse';
  if (viewParam === 'free-pdfs' || viewParam === 'free-notes') return 'free-pdfs';
  if (viewParam === 'purchases' || viewParam === 'my-purchases') return 'purchases';
  if (viewParam === 'previous-papers' || viewParam === 'pyq' || viewParam === 'question-papers') return 'previous-papers';
  if (viewParam === 'admin') return 'admin';
  if (viewParam === 'staff' || viewParam === 'staff-admin') return 'staff';
  if (viewParam === 'profile' || viewParam === 'account') return 'profile';
  if (viewParam === 'auth' || viewParam === 'login' || viewParam === 'register') return 'auth';
  if (viewParam === 'product' || viewParam === 'details') return 'product-details';
  if (viewParam === 'checkout' || viewParam === 'buy') return 'checkout';
  if (viewParam === 'policy' || viewParam === 'legal' || viewParam === 'contact' || viewParam === 'about') return 'policy';

  // 2. Explicit pathname routing
  if (pathname.startsWith('/home')) return 'home';
  if (pathname.startsWith('/subjects')) return 'subjects';
  if (pathname.startsWith('/notes') || pathname.startsWith('/browse')) return 'browse';
  if (pathname.startsWith('/free-pdfs') || pathname.startsWith('/free-notes')) return 'free-pdfs';
  if (pathname.startsWith('/purchases') || pathname.startsWith('/my-purchases')) return 'purchases';
  if (pathname.startsWith('/previous-papers') || pathname.startsWith('/pyq') || pathname.startsWith('/question-papers')) return 'previous-papers';
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/staff')) return 'staff';
  if (pathname.startsWith('/profile') || pathname.startsWith('/account')) return 'profile';
  if (pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/auth')) return 'auth';
  if (pathname.startsWith('/checkout') || searchParams.has('checkout')) return 'checkout';
  if (pathname.startsWith('/product/') || searchParams.has('product')) return 'product-details';
  if (
    pathname.startsWith('/policy') ||
    pathname.startsWith('/privacy-policy') ||
    pathname.startsWith('/terms-and-conditions') ||
    pathname.startsWith('/refund-policy') ||
    pathname.startsWith('/copyright') ||
    pathname.startsWith('/grievance') ||
    pathname.startsWith('/tax-notice') ||
    pathname.startsWith('/contact') ||
    pathname.startsWith('/about')
  ) {
    return 'policy';
  }

  // 3. Default for root URL ('/' or any other unmatched path) is App Home ('home')
  return 'home';
}

export function getPathForView(
  view: AppView,
  extra?: { productId?: string; authMode?: 'login' | 'register'; policyType?: PolicyType }
): string {
  switch (view) {
    case 'home':
      return '/home';
    case 'subjects':
      return '/subjects';
    case 'browse':
      return '/notes';
    case 'free-pdfs':
      return '/free-pdfs';
    case 'purchases':
      return '/purchases';
    case 'previous-papers':
      return '/previous-papers';
    case 'admin':
      return '/admin';
    case 'staff':
      return '/staff';
    case 'profile':
      return '/profile';
    case 'auth':
      return extra?.authMode === 'register' ? '/register' : '/login';
    case 'product-details':
      return extra?.productId ? `/product/${extra.productId}` : '/home';
    case 'checkout':
      return extra?.productId ? `/checkout/${extra.productId}` : '/home';
    case 'policy':
      return extra?.policyType ? `/policy/${extra.policyType}` : '/policy/privacy';
    default:
      return '/home';
  }
}

function AppContent() {
  const { user, profile, staffProfile, isAdmin, isStaffAdmin, authInitialized, retryAuthSync } = useAuth();

  // Navigation State - Defaults to App Home ('home') on launch
  const [currentView, setCurrentView] = useState<AppView>(() => getViewFromUrl());
  const [browseFilters, setBrowseFilters] = useState<any>({});

  // Global Data
  const [products, setProducts] = useState<Product[]>([]);
  const [freeNotes, setFreeNotes] = useState<Product[]>([]);
  const [settings, setSettings] = useState<AppPublicSettings | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Search state
  const [searchQuery, setSearchQuery] = useState('');

  // Full-page active items & modes
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [checkoutProduct, setCheckoutProduct] = useState<Product | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>(() => getAuthModeFromUrl());
  const [policyType, setPolicyType] = useState<PolicyType>(() => getPolicyTypeFromUrl());

  // In-App Free Notes Reader & Subject Selection (renders within FreePdfsView)
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<Product | null>(null);

  // In-App Purchased Notes Reader (renders within MyPurchasesView)
  const [selectedReaderPurchase, setSelectedReaderPurchase] = useState<Purchase | null>(null);

  // Native Android Double-Back to Exit Toast & Notifications
  const [showExitToast, setShowExitToast] = useState(false);
  const [pendingDownloadToast, setPendingDownloadToast] = useState<string | null>(null);
  const [unavailableProductNotice, setUnavailableProductNotice] = useState<string | null>(null);
  const [pendingRoleRedirect, setPendingRoleRedirect] = useState<boolean>(false);

  // Synchronous refs for browser / Android back navigation
  const currentViewRef = useRef(currentView);
  const selectedProductRef = useRef(selectedProduct);
  const checkoutProductRef = useRef(checkoutProduct);
  const policyTypeRef = useRef(policyType);
  const selectedSubjectIdRef = useRef(selectedSubjectId);
  const previewPdfRef = useRef(previewPdf);
  const selectedReaderPurchaseRef = useRef(selectedReaderPurchase);
  const lastBackPressTimeRef = useRef<number>(0);
  const inAppHistoryDepthRef = useRef<number>(0);
  const userRef = useRef(user);
  const productsRef = useRef(products);
  const freeNotesRef = useRef(freeNotes);

  // Keep refs in sync with state
  useEffect(() => { currentViewRef.current = currentView; }, [currentView]);
  useEffect(() => { selectedProductRef.current = selectedProduct; }, [selectedProduct]);
  useEffect(() => { checkoutProductRef.current = checkoutProduct; }, [checkoutProduct]);
  useEffect(() => { policyTypeRef.current = policyType; }, [policyType]);
  useEffect(() => { selectedSubjectIdRef.current = selectedSubjectId; }, [selectedSubjectId]);
  useEffect(() => { previewPdfRef.current = previewPdf; }, [previewPdf]);
  useEffect(() => { selectedReaderPurchaseRef.current = selectedReaderPurchase; }, [selectedReaderPurchase]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { productsRef.current = products; }, [products]);
  useEffect(() => { freeNotesRef.current = freeNotes; }, [freeNotes]);

  const retryInitialLoad = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setCatalogAttempt((prev) => prev + 1);
    retryAuthSync().catch(() => {});
  }, [retryAuthSync]);

  const pushInAppHistory = useCallback((stateObj: Record<string, unknown>, targetUrl: string) => {
    try {
      window.history.pushState(stateObj, '', targetUrl);
      inAppHistoryDepthRef.current += 1;
    } catch (err) {
      appLogger.nav('history.pushState skipped', err, { targetUrl });
    }
  }, []);

  // Global Android / Browser Back Navigation Controller
  useEffect(() => {
    // Initialize root history entry so device back button has a stack frame
    const initialView = getViewFromUrl();
    if (!window.history.state) {
      const currentPath = window.location.pathname === '/' ? '/' : window.location.pathname;
      try {
        window.history.replaceState({ step: initialView, view: initialView }, '', currentPath + window.location.search);
      } catch {
        // Ignore restricted history state
      }
    }

    const handlePopState = (event: PopStateEvent) => {
      if (inAppHistoryDepthRef.current > 0) {
        inAppHistoryDepthRef.current -= 1;
      }

      // 1. If any in-app free PDF reader preview is open, close it (1 step back)
      if (previewPdfRef.current) {
        setPreviewPdf(null);
        return;
      }
      // 2. If purchased notes reader is open, close it (1 step back)
      if (selectedReaderPurchaseRef.current) {
        setSelectedReaderPurchase(null);
        return;
      }
      // 3. If inside Free Notes and a specific subject is open, go back to all subjects (1 step back)
      if (selectedSubjectIdRef.current) {
        setSelectedSubjectId(null);
        return;
      }

      // 4. If history state has a recorded view or URL changed, navigate to that view
      const targetView = (event.state?.view as AppView) || getViewFromUrl();
      if (targetView && targetView !== currentViewRef.current) {
        setCurrentView(targetView);
        if (event.state?.type) {
          setPolicyType(event.state.type);
        }
        if (event.state?.mode) {
          setAuthInitialMode(event.state.mode);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // 5. If already on landing page (browse or home) with no child reader open:
      // Standard Android UX: Double-tap back within 2 seconds to exit, otherwise show toast
      const isLandingPage = currentViewRef.current === 'browse' || currentViewRef.current === 'home';
      if (isLandingPage) {
        const now = Date.now();
        if (now - lastBackPressTimeRef.current < 2000) {
          // Allow app exit
          window.history.back();
        } else {
          lastBackPressTimeRef.current = now;
          const currentPath = window.location.pathname === '/' ? '/' : window.location.pathname;
          pushInAppHistory({ step: 'root', view: currentViewRef.current }, currentPath + window.location.search);
          setShowExitToast(true);
          setTimeout(() => {
            setShowExitToast(false);
          }, 2000);
        }
      } else {
        // Fall back to App Home if popping out of a standalone page with no history
        setCurrentView('home');
        try {
          window.history.replaceState({ step: 'home', view: 'home' }, '', '/home');
        } catch {
          // Ignore
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [pushInAppHistory]);

  // Mobile lifecycle recovery: BFCache restore, visibility resume (after UPI/Drive/Login switch), & online state
  useEffect(() => {
    const syncOnResume = (source: string) => {
      // Never leave body scroll locked if user switched external apps while mobile drawer was open
      if (typeof document !== 'undefined' && document.body.style.overflow === 'hidden') {
        document.body.style.overflow = '';
      }

      appLogger.nav(`Resuming app state (${source})`);

      getPublicSettings()
        .then((latestSettings) => setSettings(latestSettings))
        .catch(() => {});

      const activeUser = userRef.current;
      if (activeUser) {
        getUserPurchases(activeUser.uid)
          .then((latestPurchases) => setPurchases(latestPurchases))
          .catch(() => {});
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        syncOnResume('pageshow:bfcache');
      } else {
        if (typeof document !== 'undefined' && document.body.style.overflow === 'hidden') {
          document.body.style.overflow = '';
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncOnResume('visibility:visible');
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      syncOnResume('network:online');
    };

    const handleOffline = () => {
      setIsOnline(false);
      appLogger.nav('Device went offline');
    };

    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 1. Load public settings and subscribe to published study materials in real-time (bounded timeout)
  useEffect(() => {
    let isMounted = true;
    let resolvedOnce = false;

    const markCatalogLoaded = () => {
      if (!isMounted || resolvedOnce) return;
      resolvedOnce = true;
      setLoading(false);
      setLoadError(null);
    };

    // Hard 10s safety timeout so slow mobile connections never stay stuck on spinner
    const catalogWatchdog = setTimeout(() => {
      if (isMounted && !resolvedOnce) {
        appLogger.firebaseWarn('Initial catalog load hit 10s safety timeout');
        setLoading(false);
        if (productsRef.current.length === 0 && freeNotesRef.current.length === 0) {
          setLoadError('Taking longer than expected to load study materials. Please check your internet connection and tap Retry.');
        }
      }
    }, 10000);

    // Fetch initial settings with timeout
    withTimeout(getPublicSettings(), 10000, 'Public settings load')
      .then((loadedSettings) => {
        if (isMounted) setSettings(loadedSettings);
      })
      .catch((err) => appLogger.firebaseWarn('Could not load initial settings', err));

    // One-time fallback eager load with timeout
    withTimeout(getPublishedProducts(), 10000, 'Published products load')
      .then((initialItems) => {
        if (isMounted) {
          if (initialItems.length > 0) {
            setProducts(initialItems);
          }
          markCatalogLoaded();
        }
      })
      .catch((err) => {
        appLogger.firebaseWarn('Eager published products load delayed', err);
        if (isMounted && !resolvedOnce) {
          setLoading(false);
          if (productsRef.current.length === 0) {
            setLoadError('Unable to reach MKR Academy servers right now. Please tap Retry.');
          }
        }
      });

    withTimeout(getFreeNotes(), 10000, 'Free notes load')
      .then((initialFreeNotes) => {
        if (isMounted && initialFreeNotes.length > 0) {
          setFreeNotes(initialFreeNotes);
        }
      })
      .catch((err) => appLogger.firebaseWarn('Eager free notes load delayed', err));

    // Real-time synchronization for published products
    const unsubscribeProducts = subscribeToPublishedProducts(
      (loadedProducts) => {
        if (isMounted) {
          setProducts(loadedProducts);
          markCatalogLoaded();
        }
      },
      (error) => {
        appLogger.firebaseWarn('Real-time products subscription issue', error);
        if (isMounted) markCatalogLoaded();
      }
    );

    // Real-time synchronization for free notes
    const unsubscribeFreeNotes = subscribeToFreeNotes(
      (loadedFreeNotes) => {
        if (isMounted) {
          setFreeNotes(loadedFreeNotes);
        }
      },
      (error) => {
        appLogger.firebaseWarn('Real-time free notes subscription issue', error);
      }
    );

    // Real-time synchronization for public settings (countdown, banners, logo, social)
    const unsubscribeSettings = subscribeToPublicSettings((liveSettings) => {
      if (isMounted) setSettings(liveSettings);
    });

    return () => {
      isMounted = false;
      clearTimeout(catalogWatchdog);
      unsubscribeProducts();
      unsubscribeFreeNotes();
      unsubscribeSettings();
    };
  }, [catalogAttempt]);

  // 2. React to authentication changes immediately (login, register, logout)
  useEffect(() => {
    let isMounted = true;
    let unsubscribePurchases: (() => void) | null = null;

    if (!user) {
      setPurchases([]);
      return;
    }

    unsubscribePurchases = subscribeToUserPurchases(
      user.uid,
      (userPurchases) => {
        if (isMounted) {
          setPurchases(userPurchases);
        }
      },
      (err) => {
        appLogger.firebaseWarn('Subscription error for user purchases, falling back to direct fetch', err);
        withTimeout(getUserPurchases(user.uid), 10000, 'User purchases fallback')
          .then((p) => {
            if (isMounted) setPurchases(p);
          })
          .catch(() => {});
      }
    );

    withTimeout(getPublishedProducts(), 10000, 'Post-auth products refresh')
      .then((latest) => {
        if (isMounted && latest.length > 0) {
          setProducts(latest);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (unsubscribePurchases) {
        unsubscribePurchases();
      }
    };
  }, [user]);

  const purchasedProductIds = new Set(purchases.map((p) => p.productId));

  // 3. Automatic resumption of free PDF downloads after sign-up / login
  useEffect(() => {
    if (user) {
      const pending = getPendingDownload();
      if (pending && pending.product) {
        clearPendingDownload();
        triggerFileDownload(pending.product, pending.pdf);
        recordDownloadEvent(pending.product, pending.pdf, true);
        setPendingDownloadToast(`Welcome! Your free PDF download for "${pending.product.title}" has started automatically.`);
        setTimeout(() => setPendingDownloadToast(null), 6000);
      }
    }
  }, [user]);

  // 4. Direct Product Deep-linking (/product/:id or /checkout/:id)
  useEffect(() => {
    const allItems = [...products, ...freeNotes];
    if (allItems.length === 0) return;

    const urlParams = new URLSearchParams(window.location.search);
    const queryProductId = urlParams.get('product') || urlParams.get('id');
    const queryCheckoutId = urlParams.get('checkout');
    const productMatch = window.location.pathname.match(/\/product\/([a-zA-Z0-9_-]+)/);
    const checkoutMatch = window.location.pathname.match(/\/checkout\/([a-zA-Z0-9_-]+)/);

    const targetCheckoutId = queryCheckoutId || (checkoutMatch ? checkoutMatch[1] : null);
    const targetProductId = queryProductId || (productMatch ? productMatch[1] : null);

    if (targetCheckoutId) {
      const found = allItems.find((p) => p.id === targetCheckoutId);
      if (found) {
        setUnavailableProductNotice(null);
        setCheckoutProduct(found);
        setCurrentView('checkout');
      } else if (!loading) {
        setUnavailableProductNotice('The requested study material for checkout is currently unavailable.');
      }
    } else if (targetProductId) {
      const found = allItems.find((p) => p.id === targetProductId);
      if (found) {
        setUnavailableProductNotice(null);
        setSelectedProduct(found);
        setCurrentView('product-details');
      } else if (!loading) {
        setUnavailableProductNotice('The requested study material is currently unavailable or has been archived.');
      }
    }
  }, [products, freeNotes, loading]);

  // 5. Dynamic Page Title & Active Theme Preset
  const activeExamTitle = getEffectiveExamTitle(settings);
  const activeThemePreset = getEffectiveThemePreset(settings);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-mkr-theme', activeThemePreset);
    }
  }, [activeThemePreset]);

  useEffect(() => {
    if (currentView === 'product-details' && selectedProduct) {
      document.title = `${selectedProduct.title} - MKR Academy`;
    } else if (currentView === 'checkout' && checkoutProduct) {
      document.title = `Checkout: ${checkoutProduct.title} - MKR Academy`;
    } else if (currentView === 'profile') {
      document.title = 'My Profile & Account - MKR Academy';
    } else if (currentView === 'purchases') {
      document.title = 'My Purchased Notes - MKR Academy';
    } else if (currentView === 'subjects') {
      document.title = 'Subjects - MKR Academy';
    } else if (currentView === 'free-pdfs') {
      document.title = 'Free Notes & Question Papers - MKR Academy';
    } else if (currentView === 'policy') {
      document.title = `${policyType ? policyType.toUpperCase() : 'Policy'} - MKR Academy`;
    } else if (currentView === 'auth') {
      document.title = `${authInitialMode === 'register' ? 'Register' : 'Login'} - MKR Academy`;
    } else {
      document.title = `MKR Academy - ${activeExamTitle} Notes & Study Materials`;
    }
  }, [currentView, selectedProduct, checkoutProduct, policyType, authInitialMode, activeExamTitle]);

  // Controlled Full-Page Navigation with browser URL updates
  const handleNavigate = useCallback((view: string, filterParam?: any) => {
    const targetView = view as AppView;

    let targetPath = '/home';
    if (targetView === 'home') targetPath = '/home';
    else if (targetView === 'subjects') targetPath = '/subjects';
    else if (targetView === 'browse') targetPath = '/notes';
    else if (targetView === 'free-pdfs') targetPath = '/free-pdfs';
    else if (targetView === 'purchases') targetPath = '/purchases';
    else if (targetView === 'previous-papers') targetPath = '/previous-papers';
    else if (targetView === 'admin') targetPath = '/admin';
    else if (targetView === 'staff') targetPath = '/staff';
    else if (targetView === 'profile') targetPath = '/profile';
    else if (targetView === 'auth') targetPath = authInitialMode === 'register' ? '/register' : '/login';

    pushInAppHistory({ step: targetView, view: targetView }, targetPath);

    if (targetView === 'browse') {
      setBrowseFilters(filterParam || {});
    }

    setCurrentView(targetView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [authInitialMode, pushInAppHistory]);

  const handleSafeBack = useCallback(() => {
    if (inAppHistoryDepthRef.current > 0) {
      window.history.back();
    } else {
      handleNavigate('home');
    }
  }, [handleNavigate]);

  // Full-Page Actions
  const handleOpenProductDetails = (product: Product) => {
    setSelectedProduct(product);
    setCurrentView('product-details');
    pushInAppHistory(
      { step: 'product-details', view: 'product-details', id: product.id },
      `/product/${product.id}`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBuyNow = (product: Product) => {
    setCheckoutProduct(product);
    setCurrentView('checkout');
    pushInAppHistory(
      { step: 'checkout', view: 'checkout', id: product.id },
      `/checkout/${product.id}`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthInitialMode(mode);
    setCurrentView('auth');
    pushInAppHistory(
      { step: 'auth', view: 'auth', mode },
      mode === 'register' ? '/register' : '/login'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProfile = () => {
    setCurrentView('profile');
    pushInAppHistory({ step: 'profile', view: 'profile' }, '/profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPolicy = (type: PolicyType) => {
    const targetType = type || 'privacy';
    setPolicyType(targetType);
    setCurrentView('policy');
    pushInAppHistory(
      { step: 'policy', view: 'policy', type: targetType },
      `/policy/${targetType}`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectFreeSubject = (subjectId: string | null) => {
    if (subjectId) {
      pushInAppHistory({ step: 'free-subject', subjectId }, window.location.pathname + window.location.search);
      setSelectedSubjectId(subjectId);
    } else {
      setSelectedSubjectId(null);
    }
  };

  const handlePreviewFreePdf = (prod: Product | null) => {
    if (prod) {
      pushInAppHistory({ step: 'pdf-preview', id: prod.id }, window.location.pathname + window.location.search);
      setPreviewPdf(prod);
    } else {
      setPreviewPdf(null);
    }
  };

  const handleSelectReaderPurchase = (purchase: Purchase | null) => {
    if (purchase) {
      pushInAppHistory({ step: 'purchase-reader', id: purchase.orderId }, window.location.pathname + window.location.search);
      setSelectedReaderPurchase(purchase);
    } else {
      setSelectedReaderPurchase(null);
    }
  };

  const handleDownloadNotes = (product: Product) => {
    const isFree = Boolean(product.isFree || Number(product.sellingPricePaise || 0) === 0);
    if (isFree && !user) {
      storePendingDownload(product);
      handleOpenAuth('register');
      setPendingDownloadToast(
        `Please sign in or register to download "${product.title}". Your download will resume automatically right after sign-in!`
      );
      setTimeout(() => setPendingDownloadToast(null), 7000);
      return;
    }

    triggerFileDownload(product);
    recordDownloadEvent(product, undefined, isFree);
  };

  const handleExecuteSearch = () => {
    if (searchQuery.trim()) {
      setBrowseFilters({ search: searchQuery });
      handleNavigate('browse');
    }
  };

  const handlePurchaseSuccess = (newPurchase: Purchase) => {
    setPurchases((prev) => [
      newPurchase,
      ...prev.filter((p) => p.id !== newPurchase.id && p.productId !== newPurchase.productId)
    ]);
  };

  // Protected views should wait cleanly for auth initialization (public views never block on auth)
  const isProtectedView =
    currentView === 'admin' ||
    currentView === 'staff' ||
    currentView === 'purchases' ||
    currentView === 'profile' ||
    currentView === 'checkout';

  const mustForcePasswordChange =
    authInitialized &&
    user &&
    (Boolean(profile?.mustChangePassword) || Boolean(isStaffAdmin && staffProfile?.mustChangePassword));

  // Role-based automatic redirect: Staff Admin visiting /admin is strictly routed to restricted /staff dashboard
  useEffect(() => {
    if (!authInitialized) return;
    if (isStaffAdmin && !isAdmin && currentView === 'admin') {
      setCurrentView('staff');
      try {
        window.history.replaceState({ step: 'staff', view: 'staff' }, '', '/staff');
      } catch {
        // Ignore
      }
    }
  }, [authInitialized, isStaffAdmin, isAdmin, currentView]);

  // Post-login role redirect waits for committed RBAC state so staff_admin lands straight on /staff
  useEffect(() => {
    if (!pendingRoleRedirect || !authInitialized || !user) return;
    setPendingRoleRedirect(false);
    if (isAdmin) {
      handleNavigate('admin');
    } else if (isStaffAdmin) {
      handleNavigate('staff');
    } else {
      handleNavigate('home');
    }
  }, [pendingRoleRedirect, authInitialized, user, isAdmin, isStaffAdmin, handleNavigate]);

  // If in Super Admin Panel View (strictly super_admin ONLY)
  if (currentView === 'admin' && authInitialized && isAdmin) {
    return (
      <ErrorBoundary
        scope="section"
        name="Admin Dashboard"
        onGoHome={() => handleNavigate('home')}
        onRetry={retryInitialLoad}
      >
        <Suspense fallback={<RouteLoadingFallback message="Loading Admin Dashboard..." />}>
          <AdminDashboard
            onBackToStore={() => {
              getPublicSettings().then((latestSettings) => setSettings(latestSettings)).catch(() => {});
              handleNavigate('home');
            }}
            onProductsChanged={() => {
              getPublishedProducts().then((latest) => {
                if (latest.length > 0) setProducts(latest);
              });
              getFreeNotes().then((latestFree) => {
                if (latestFree.length > 0) setFreeNotes(latestFree);
              });
              getPublicSettings().then((latestSettings) => setSettings(latestSettings)).catch(() => {});
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  // If in Restricted Staff Admin Dashboard (strictly active staff_admin only)
  if (currentView === 'staff' && authInitialized && isStaffAdmin && !isAdmin) {
    return (
      <ErrorBoundary
        scope="section"
        name="Staff Admin Panel"
        onGoHome={() => handleNavigate('home')}
        onRetry={retryInitialLoad}
      >
        <Suspense fallback={<RouteLoadingFallback message="Loading Staff Panel..." />}>
          <StaffAdminDashboard onBackToStore={() => handleNavigate('home')} />
        </Suspense>
        {mustForcePasswordChange && <ForcePasswordChangeModal />}
      </ErrorBoundary>
    );
  }

  return (
    <div
      data-mkr-theme={activeThemePreset}
      className="min-h-screen w-full max-w-full flex flex-col bg-stone-50 text-stone-900 font-sans selection:bg-red-700 selection:text-white overflow-x-clip"
    >
      {/* Offline Connectivity Strip (non-blocking; keeps cached/baseline browsing usable) */}
      {!isOnline && (
        <div className="bg-amber-600 text-white text-xs font-semibold px-4 py-1.5 text-center">
          You are currently offline. Cached study materials remain browsable; reconnect to sync purchases or checkout.
        </div>
      )}

      {/* Navigation Bar */}
      <ErrorBoundary scope="section" name="Navigation Bar" onGoHome={() => handleNavigate('home')}>
        <Navbar
          currentView={currentView}
          onNavigate={handleNavigate}
          onOpenAuth={handleOpenAuth}
          onOpenProfile={handleOpenProfile}
          onOpenPolicy={handleOpenPolicy}
          purchaseCount={purchases.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onExecuteSearch={handleExecuteSearch}
          settings={settings}
        />
      </ErrorBoundary>

      {/* Main Content View (All Features Render Full-Page, No Modal Overlays) */}
      <main
        className={`flex-1 w-full max-w-full min-w-0 ${
          currentView === 'product-details' || currentView === 'checkout'
            ? 'pb-4'
            : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-0'
        }`}
      >
        <ErrorBoundary
          scope="section"
          name="Page Content"
          onGoHome={() => handleNavigate('home')}
          onRetry={retryInitialLoad}
        >
          <Suspense fallback={<RouteLoadingFallback />}>
            {loading && products.length === 0 ? (
              <RouteLoadingFallback />
            ) : loadError && products.length === 0 ? (
              <LoadErrorCard error={loadError} onRetry={retryInitialLoad} />
            ) : isProtectedView && !authInitialized ? (
              <RouteLoadingFallback message="Verifying your MKR Academy session..." />
            ) : currentView === 'admin' && authInitialized && !isAdmin ? (
              <div className="py-16 px-4 max-w-md mx-auto">
                <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
                  <h2 className="text-lg font-extrabold text-stone-900">
                    Super Admin Access Required
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {isStaffAdmin
                      ? 'Staff Admin accounts do not have permission to access the Super Admin dashboard.'
                      : 'Please sign in with your authorized MKR Academy administrator account to access the admin dashboard.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    {isStaffAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleNavigate('staff')}
                        className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Go to Staff Panel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenAuth('login')}
                        className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Sign In
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNavigate('home')}
                      className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold cursor-pointer"
                    >
                      Back to Home
                    </button>
                  </div>
                </div>
              </div>
            ) : currentView === 'staff' && authInitialized && !isStaffAdmin ? (
              <div className="py-16 px-4 max-w-md mx-auto">
                <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
                  <h2 className="text-lg font-extrabold text-stone-900">
                    Staff Admin Access Required
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {isAdmin
                      ? 'You are signed in as Super Admin. Use Staff Management inside the Admin Panel to manage staff accounts.'
                      : 'Please sign in with an active Staff Admin account to open this dashboard.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleNavigate('admin')}
                        className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Open Admin Panel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenAuth('login')}
                        className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Sign In
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNavigate('home')}
                      className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold cursor-pointer"
                    >
                      Back to Home
                    </button>
                  </div>
                </div>
              </div>
            ) : currentView === 'home' ? (
              <HomeView
                products={products}
                freeNotes={freeNotes}
                purchases={purchases}
                settings={settings}
                purchasedProductIds={purchasedProductIds}
                onNavigate={handleNavigate}
                onViewDetails={handleOpenProductDetails}
                onBuyNow={handleBuyNow}
                onDownloadNotes={handleDownloadNotes}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onExecuteSearch={handleExecuteSearch}
              />
            ) : currentView === 'subjects' ? (
              <SubjectsView
                products={products}
                freeNotes={freeNotes}
                onBack={handleSafeBack}
                onSelectSubject={(subject) => handleNavigate('browse', { subject })}
                onBrowseAllPdfs={() => handleNavigate('browse')}
              />
            ) : currentView === 'free-pdfs' ? (
              <FreePdfsView
                products={products}
                freeNotes={freeNotes}
                onViewDetails={handleOpenProductDetails}
                onNavigateToAdmin={() => handleNavigate('admin')}
                selectedSubjectId={selectedSubjectId}
                onSelectSubject={handleSelectFreeSubject}
                previewPdf={previewPdf}
                onPreviewPdf={handlePreviewFreePdf}
                onRequireAuth={() => handleOpenAuth('register')}
              />
            ) : currentView === 'browse' ? (
              <BrowseNotesView
                products={products}
                purchasedProductIds={purchasedProductIds}
                onViewDetails={handleOpenProductDetails}
                onBuyNow={handleBuyNow}
                onDownloadNotes={handleDownloadNotes}
                settings={settings}
                initialFilters={browseFilters}
              />
            ) : currentView === 'purchases' ? (
              <MyPurchasesView
                onBrowseNotes={() => handleNavigate('browse')}
                onOpenAuth={() => handleOpenAuth('login')}
                selectedReaderPurchase={selectedReaderPurchase}
                onSelectReaderPurchase={handleSelectReaderPurchase}
                settings={settings}
              />
            ) : currentView === 'previous-papers' ? (
              <PreviousPapersView
                products={products}
                purchasedProductIds={purchasedProductIds}
                purchases={purchases}
                settings={settings}
                onBack={handleSafeBack}
                onViewDetails={handleOpenProductDetails}
                onBuyNow={handleBuyNow}
                onDownloadNotes={handleDownloadNotes}
                onNavigate={handleNavigate}
              />
            ) : currentView === 'product-details' ? (
              <ProductDetailsView
                product={selectedProduct}
                isPurchased={selectedProduct ? purchasedProductIds.has(selectedProduct.id) : false}
                onBack={handleSafeBack}
                onBuyNow={handleBuyNow}
                onDownloadNotes={handleDownloadNotes}
                onRequireAuth={() => handleOpenAuth('register')}
                onNavigate={handleNavigate}
              />
            ) : currentView === 'checkout' ? (
              <CheckoutView
                product={checkoutProduct}
                onBack={() => {
                  if (selectedProduct) {
                    setCurrentView('product-details');
                    pushInAppHistory(
                      { step: 'product-details', view: 'product-details', id: selectedProduct.id },
                      `/product/${selectedProduct.id}`
                    );
                  } else {
                    handleSafeBack();
                  }
                }}
                onSuccess={handlePurchaseSuccess}
                onRequireAuth={() => handleOpenAuth('login')}
                onOpenPolicy={handleOpenPolicy}
                onNavigateToPurchases={() => handleNavigate('purchases')}
              />
            ) : currentView === 'auth' ? (
              <AuthView
                initialMode={authInitialMode}
                onBack={handleSafeBack}
                onSuccess={() => {
                  if (checkoutProduct) {
                    setCurrentView('checkout');
                  } else if (selectedProduct) {
                    setCurrentView('product-details');
                  } else {
                    setPendingRoleRedirect(true);
                  }
                }}
                onOpenPolicy={handleOpenPolicy}
              />
            ) : currentView === 'profile' ? (
              <StudentProfileView
                onBack={handleSafeBack}
                onNavigateToPurchases={() => handleNavigate('purchases')}
                onNavigate={handleNavigate}
                onOpenPolicy={handleOpenPolicy}
                onOpenAuth={handleOpenAuth}
                settings={settings}
              />
            ) : currentView === 'policy' ? (
              <PolicyView
                type={policyType}
                onBack={handleSafeBack}
                socialLinks={settings?.social}
                examTitle={activeExamTitle}
              />
            ) : (
              <HomeView
                products={products}
                freeNotes={freeNotes}
                purchases={purchases}
                settings={settings}
                purchasedProductIds={purchasedProductIds}
                onNavigate={handleNavigate}
                onViewDetails={handleOpenProductDetails}
                onBuyNow={handleBuyNow}
                onDownloadNotes={handleDownloadNotes}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onExecuteSearch={handleExecuteSearch}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Footer */}
      <ErrorBoundary scope="section" name="Footer" onGoHome={() => handleNavigate('home')}>
        <Footer
          onNavigate={handleNavigate}
          onOpenPolicy={handleOpenPolicy}
          onOpenProfile={handleOpenProfile}
          socialLinks={settings?.social}
          settings={settings}
        />
      </ErrorBoundary>

      {/* Unavailable Product Inline/Top Banner if accessed directly */}
      {unavailableProductNotice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-stone-900 text-white text-xs font-semibold px-5 py-3 rounded-2xl shadow-2xl border border-stone-700 flex items-center space-x-3 max-w-md w-[90%] animate-in fade-in">
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
          <span className="flex-1">{unavailableProductNotice}</span>
          <button
            type="button"
            onClick={() => {
              setUnavailableProductNotice(null);
              handleNavigate('browse');
            }}
            className="px-2.5 py-1 bg-red-700 hover:bg-red-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
          >
            Browse
          </button>
        </div>
      )}

      {/* Free PDF Download Toast / Resumption Notification */}
      {pendingDownloadToast && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[10000] bg-emerald-900 text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-2xl border border-emerald-700 animate-in fade-in slide-in-from-bottom-2 duration-200 flex items-center space-x-2.5 max-w-md w-[90%]">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
          <span className="flex-1 leading-snug">{pendingDownloadToast}</span>
          <button
            type="button"
            onClick={() => setPendingDownloadToast(null)}
            className="text-emerald-300 hover:text-white font-bold text-xs p-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Native Android Double-Back to Exit Toast */}
      {showExitToast && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[10000] bg-stone-900/95 text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-2xl border border-stone-700 animate-in fade-in slide-in-from-bottom-2 duration-150 flex items-center space-x-2 pointer-events-none">
          <span>Press back again to exit MKR Academy</span>
        </div>
      )}

      {/* Mandatory first-login password change for admin-created students & staff */}
      {mustForcePasswordChange && <ForcePasswordChangeModal />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary scope="app" name="MKR Academy">
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
