import React, { useState, useEffect, Suspense, lazy } from 'react';
import {
  LayoutDashboard,
  Package,
  PlusCircle,
  Users,
  ShoppingBag,
  Megaphone,
  Share2,
  CreditCard,
  LogOut,
  ArrowLeft,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
  Edit,
  Trash2,
  Save,
  Loader2,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  FileText,
  ShieldCheck,
  Copy,
  Check,
  Calendar,
  DollarSign,
  BarChart3,
  Sparkles,
  Image as ImageIcon,
  MessageCircle,
  Send,
  Youtube,
  Instagram,
  Phone,
  Mail,
  GraduationCap,
  BookOpen,
  Award,
  School,
  RefreshCw,
  Archive,
  Download,
  ArrowUp,
  ArrowDown,
  Plus,
  ListOrdered,
  Smartphone,
  Monitor,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Clapperboard,
  Palette,
  Upload,
  UserPlus,
  UserCog
} from 'lucide-react';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from '../../firebase/config';
import { useAuth } from '../../context/AuthContext';
import { Product, Order, UserProfile, AppPublicSettings, AppLogoSettings, ReconcileAndCleanupResult, ProductPdfEntry, ThemeAccentPreset } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { FreePdfDocumentIcon } from '../common/FreePdfDocumentIcon';
import {
  FREE_PDF_CATEGORY_OPTIONS,
  FREE_PDF_SUBJECT_THEMES,
  resolveFreePdfSubjectTheme,
  resolveFreePdfCategory,
  detectPdfFileType,
  formatFileSize,
  getFreePdfSizeDisplay,
  hasCustomThumbnail,
  probeRemotePdfSize
} from '../../utils/freePdfHelpers';
import {
  getAllProductsAdmin,
  addProduct,
  updateProduct,
  deleteProduct,
  deleteLegacySampleProductsAdmin,
  syncBaselineProductsToFirestore,
  getFreeNotes,
  addFreeNote,
  updateFreeNote,
  deleteFreeNote,
  syncFreeNotesToFirestore,
  FREE_NOTE_SUBJECTS,
  isFreeNote,
  matchFreeNoteSubject,
  getProductPdfList,
  isPYQProduct
} from '../../services/productService';
import {
  getAllOrdersAdmin,
  getAllStudentsAdmin,
  subscribeToAllOrdersAdmin,
  updateOrderStatusAdmin,
  manualApproveOrderAdmin,
  reconcileOrdersWithPurchases,
  processPendingTimeoutAndFailedCleanup,
  getArchivedOrdersAdmin
} from '../../services/orderService';
import {
  getPublicSettings,
  updatePublicSettings,
  computeEffectiveDaysLeft,
  DEFAULT_COUNTDOWN_TARGET_DATE,
  DEFAULT_EXAM_YEAR,
  DEFAULT_EXAM_BOARD,
  DEFAULT_THEME_PRESET,
  DEFAULT_APP_LOGO_PATH,
  THEME_PRESETS,
  getEffectiveExamYear,
  getEffectiveExamBoardLabel,
  getEffectiveExamTitle,
  getEffectiveThemePreset,
  formatSafeDate
} from '../../services/settingsService';
import {
  getRecentAdminActivityLogs,
  AdminActivityLog
} from '../../services/auditService';
const AnalyticsDashboard = lazy(() =>
  import('./AnalyticsDashboard').then((m) => ({ default: m.AnalyticsDashboard }))
);
const SessionManager = lazy(() =>
  import('./SessionManager').then((m) => ({ default: m.SessionManager }))
);
const ReportsManager = lazy(() =>
  import('./ReportsManager').then((m) => ({ default: m.ReportsManager }))
);
const UserDirectoryManager = lazy(() =>
  import('./UserDirectoryManager').then((m) => ({ default: m.UserDirectoryManager }))
);
const PdfDownloadAnalytics = lazy(() =>
  import('./PdfDownloadAnalytics').then((m) => ({ default: m.PdfDownloadAnalytics }))
);
const PyqManager = lazy(() =>
  import('./PyqManager').then((m) => ({ default: m.PyqManager }))
);
const HomepageMediaManager = lazy(() =>
  import('./HomepageMediaManager').then((m) => ({ default: m.HomepageMediaManager }))
);
const AdminCreateStudentPurchaseModal = lazy(() =>
  import('./AdminCreateStudentPurchaseModal').then((m) => ({ default: m.AdminCreateStudentPurchaseModal }))
);
const StaffManagementManager = lazy(() =>
  import('./StaffManagementManager').then((m) => ({ default: m.StaffManagementManager }))
);
import { getAllSessionsAdmin, UserSession } from '../../services/sessionService';

interface AdminDashboardProps {
  onBackToStore: () => void;
  onProductsChanged?: () => void;
}

type AdminTab =
  | 'dashboard'
  | 'download-analytics'
  | 'products'
  | 'add-product'
  | 'free-notes'
  | 'pyq'
  | 'students'
  | 'create-student'
  | 'staff-management'
  | 'sessions'
  | 'reports'
  | 'orders'
  | 'banner'
  | 'homepage-media'
  | 'countdown'
  | 'exam-theme'
  | 'logo'
  | 'social'
  | 'payment-config'
  | 'audit-logs';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBackToStore, onProductsChanged }) => {
  const { user, isAdmin, logout } = useAuth();

  const [currentTab, setCurrentTab] = useState<AdminTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [freeNotes, setFreeNotes] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [settings, setSettings] = useState<AppPublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [auditLogs, setAuditLogs] = useState<AdminActivityLog[]>([]);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);
  const [createStudentReturnTab, setCreateStudentReturnTab] = useState<AdminTab>('students');
  const [studentsRefreshKey, setStudentsRefreshKey] = useState(0);

  const openCreateStudentPage = (fromTab: AdminTab) => {
    setCreateStudentReturnTab(fromTab);
    setCurrentTab('create-student');
    setMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Close mobile drawer on Escape and lock body scroll while open
  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileSidebarOpen]);

  // Load audit logs function
  const loadAuditLogs = async () => {
    setAuditLogsLoading(true);
    try {
      const logs = await getRecentAdminActivityLogs(50);
      setAuditLogs(logs);
    } catch (e) {
      console.warn('Error loading audit logs:', e);
    } finally {
      setAuditLogsLoading(false);
    }
  };

  useEffect(() => {
    if (currentTab === 'audit-logs') {
      loadAuditLogs();
    }
  }, [currentTab]);

  // Edit Product state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Product Form fields
  const [prodTitle, setProdTitle] = useState('');
  const [prodSlug, setProdSlug] = useState('');
  const [prodShortDesc, setProdShortDesc] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodSubject, setProdSubject] = useState('General Science');
  const [prodClass, setProdClass] = useState('HSLC 2027');
  const [prodExamTarget, setProdExamTarget] = useState('HSLC 2027 Board Exam');
  const [prodMedium, setProdMedium] = useState('Assamese Medium');
  const [prodCategory, setProdCategory] = useState<'Normal' | 'Premium' | 'Budget Friendly'>('Normal');
  const [prodTags, setProdTags] = useState<string>('Important Questions, Chapter-wise Notes');
  const [prodChapters, setProdChapters] = useState<string>('');
  const [prodCoverUrl, setProdCoverUrl] = useState('');
  const [prodDriveLink, setProdDriveLink] = useState('');
  const [prodPdfList, setProdPdfList] = useState<ProductPdfEntry[]>([
    { id: 'pdf_init_1', name: '', driveUrl: '' }
  ]);
  const [prodPdfPath, setProdPdfPath] = useState('');
  const [prodPdfFileName, setProdPdfFileName] = useState('');
  const [prodFileType, setProdFileType] = useState('PDF Document');
  const [prodPageCount, setProdPageCount] = useState<number>(100);
  const [prodOriginalPrice, setProdOriginalPrice] = useState<number>(199);
  const [prodSellingPrice, setProdSellingPrice] = useState<number>(99);
  const [prodIsFree, setProdIsFree] = useState(false);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodPublished, setProdPublished] = useState(true);
  const [formSaving, setFormSaving] = useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  // Multiple PDF Entries Management Handlers
  const handleAddPdfEntry = () => {
    setProdPdfList((prev) => [
      ...prev,
      {
        id: `pdf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: `Chapter ${prev.length + 1} Notes`,
        driveUrl: ''
      }
    ]);
  };

  const handleUpdatePdfEntry = (id: string, field: 'name' | 'driveUrl', val: string) => {
    setProdPdfList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleDeletePdfEntry = (id: string) => {
    if (prodPdfList.length <= 1) {
      setProdPdfList([{ id: `pdf_${Date.now()}`, name: '', driveUrl: '' }]);
      return;
    }
    setProdPdfList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMovePdfEntry = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= prodPdfList.length) return;
    setProdPdfList((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  };

  // Quick Price Edit Modal State (Edit price in paise / rupees anytime)
  const [quickPriceModalProduct, setQuickPriceModalProduct] = useState<Product | null>(null);
  const [quickSellingPrice, setQuickSellingPrice] = useState<number>(0);
  const [quickOriginalPrice, setQuickOriginalPrice] = useState<number>(0);
  const [quickPriceSaving, setQuickPriceSaving] = useState(false);
  const [quickPriceMessage, setQuickPriceMessage] = useState<string | null>(null);

  // Dedicated Free Notes Manager State
  const [freeNotesSubjectFilter, setFreeNotesSubjectFilter] = useState<string>('all');
  const [freeNoteSearch, setFreeNoteSearch] = useState<string>('');
  const [freeNoteModalOpen, setFreeNoteModalOpen] = useState<boolean>(false);
  const [editingFreeNote, setEditingFreeNote] = useState<Product | null>(null);
  const [freeNoteTitle, setFreeNoteTitle] = useState<string>('');
  const [freeNoteDescription, setFreeNoteDescription] = useState<string>('');
  const [freeNoteSubject, setFreeNoteSubject] = useState<string>('Assamese');
  const [freeNoteCategory, setFreeNoteCategory] = useState<string>('Notes');
  const [freeNoteChapter, setFreeNoteChapter] = useState<string>('');
  const [freeNoteClass, setFreeNoteClass] = useState<string>('HSLC 2027');
  const [freeNoteMedium, setFreeNoteMedium] = useState<string>('Both Mediums');
  const [freeNoteInputMode, setFreeNoteInputMode] = useState<'url' | 'upload'>('url');
  const [freeNoteDriveLink, setFreeNoteDriveLink] = useState<string>('');
  const [freeNoteCoverUrl, setFreeNoteCoverUrl] = useState<string>('');
  const [freeNotePageCount, setFreeNotePageCount] = useState<number>(0);
  const [freeNoteFileName, setFreeNoteFileName] = useState<string>('');
  const [freeNoteFileType, setFreeNoteFileType] = useState<string>('PDF');
  const [freeNoteFileSizeBytes, setFreeNoteFileSizeBytes] = useState<number | undefined>(undefined);
  const [freeNoteFileSizeLabel, setFreeNoteFileSizeLabel] = useState<string>('');
  const [freeNoteUploading, setFreeNoteUploading] = useState<boolean>(false);
  const [freeNoteUploadProgress, setFreeNoteUploadProgress] = useState<number>(0);
  const [freeNoteProbingSize, setFreeNoteProbingSize] = useState<boolean>(false);
  const [freeNotePublished, setFreeNotePublished] = useState<boolean>(true);
  const [freeNoteSaving, setFreeNoteSaving] = useState<boolean>(false);
  const [freeNoteMessage, setFreeNoteMessage] = useState<string | null>(null);

  // Banner State
  const [bannerEnabled, setBannerEnabled] = useState(true);
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerBadge, setBannerBadge] = useState('');
  const [bannerCta, setBannerCta] = useState('');
  const [bannerSaving, setBannerSaving] = useState(false);

  // Days Left Countdown State (Editable in Admin Panel)
  const [countdownMode, setCountdownMode] = useState<'manual' | 'auto'>('manual');
  const [countdownDaysLeft, setCountdownDaysLeft] = useState<number>(95);
  const [countdownTargetDate, setCountdownTargetDate] = useState<string>(DEFAULT_COUNTDOWN_TARGET_DATE);
  const [countdownLabel, setCountdownLabel] = useState<string>('Days Left');
  const [countdownSaving, setCountdownSaving] = useState<boolean>(false);
  const [countdownMessage, setCountdownMessage] = useState<string | null>(null);

  // Exam Year & Website Theme State
  const [examYearInput, setExamYearInput] = useState<string>(DEFAULT_EXAM_YEAR);
  const [examBoardInput, setExamBoardInput] = useState<string>(DEFAULT_EXAM_BOARD);
  const [themePresetInput, setThemePresetInput] = useState<ThemeAccentPreset>(DEFAULT_THEME_PRESET);
  const [autoSyncExamCopy, setAutoSyncExamCopy] = useState<boolean>(true);
  const [examThemeSaving, setExamThemeSaving] = useState<boolean>(false);
  const [examThemeMessage, setExamThemeMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Logo & Branding State
  const [logoImageUrl, setLogoImageUrl] = useState('');
  const [logoText, setLogoText] = useState('MKR');
  const [logoHighlightText, setLogoHighlightText] = useState('ACADEMY');
  const [logoSubtitle, setLogoSubtitle] = useState('Quality Notes • Better Results');
  const [logoIconPreset, setLogoIconPreset] = useState<'graduation' | 'book' | 'sparkles' | 'award' | 'school'>('graduation');
  const [logoShowImageOnly, setLogoShowImageOnly] = useState(false);
  const [logoSaving, setLogoSaving] = useState(false);
  const [logoMessage, setLogoMessage] = useState<string | null>(null);

  // Social Links & Enable/Disable State
  const [socialWhatsapp, setSocialWhatsapp] = useState('');
  const [socialWhatsappEnabled, setSocialWhatsappEnabled] = useState(true);
  const [socialTelegram, setSocialTelegram] = useState('');
  const [socialTelegramEnabled, setSocialTelegramEnabled] = useState(true);
  const [socialYoutube, setSocialYoutube] = useState('');
  const [socialYoutubeEnabled, setSocialYoutubeEnabled] = useState(true);
  const [socialInstagram, setSocialInstagram] = useState('');
  const [socialInstagramEnabled, setSocialInstagramEnabled] = useState(true);
  const [socialEmail, setSocialEmail] = useState('');
  const [socialEmailEnabled, setSocialEmailEnabled] = useState(true);
  const [socialPhone, setSocialPhone] = useState('+91 98640 12345');
  const [socialPhoneEnabled, setSocialPhoneEnabled] = useState(true);
  const [socialSaving, setSocialSaving] = useState(false);
  const [socialMessage, setSocialMessage] = useState<string | null>(null);

  // Global Admin Toast & Confirmation Dialog (No browser alert/confirm)
  const [adminFeedback, setAdminFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [adminConfirmModal, setAdminConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: 'danger' | 'primary';
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [adminConfirmBusy, setAdminConfirmBusy] = useState(false);

  const showAdminFeedback = (type: 'success' | 'error', message: string) => {
    setAdminFeedback({ type, message });
    setTimeout(() => {
      setAdminFeedback((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  // Search in tables
  const [productSearch, setProductSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  // Payment Gateway State
  const [gatewayConfig, setGatewayConfig] = useState<{
    keyId: string;
    mode: string;
    isLive: boolean;
    isConfigured: boolean;
    currency: string;
  } | null>(null);
  const [gatewayStatusChecking, setGatewayStatusChecking] = useState(false);
  const [gatewayTestResult, setGatewayTestResult] = useState<{
    success: boolean;
    message: string;
    keyId?: string;
    mode?: string;
  } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Revenue Analytics View States
  const [revenueViewTab, setRevenueViewTab] = useState<'monthly' | 'yearly' | 'product'>('monthly');
  const [revenueYearFilter, setRevenueYearFilter] = useState<string>('all');
  const [orderYearFilter, setOrderYearFilter] = useState<string>('all');
  const [orderMonthFilter, setOrderMonthFilter] = useState<string>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [reconcilingOrders, setReconcilingOrders] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);
  const [policyRunDetails, setPolicyRunDetails] = useState<ReconcileAndCleanupResult | null>(null);
  const [orderViewMode, setOrderViewMode] = useState<'active' | 'archived'>('active');
  const [archivedOrders, setArchivedOrders] = useState<Order[]>([]);
  const [loadingArchivedOrders, setLoadingArchivedOrders] = useState(false);

  // Manual Payment Approval System State
  const [approvingOrder, setApprovingOrder] = useState<Order | null>(null);
  const [approvalPaymentId, setApprovalPaymentId] = useState('');
  const [approvalRemark, setApprovalRemark] = useState('');
  const [approvalProcessing, setApprovalProcessing] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approvalSuccessMessage, setApprovalSuccessMessage] = useState<string | null>(null);
  const [approvalAuditOrder, setApprovalAuditOrder] = useState<Order | null>(null);

  useEffect(() => {
    loadAllAdminData();
    fetchGatewayConfig();

    // Real-time synchronization of all orders from Firestore
    const unsubscribeOrders = subscribeToAllOrdersAdmin((liveOrders) => {
      setOrders(liveOrders);
    });

    return () => {
      unsubscribeOrders();
    };
  }, []);

  const fetchGatewayConfig = async () => {
    try {
      const res = await fetch('/api/payment/config');
      if (res.ok) {
        const data = await res.json();
        setGatewayConfig(data);
      }
    } catch (e) {
      console.warn('Could not load payment configuration:', e);
    }
  };

  const handleTestGateway = async () => {
    setGatewayStatusChecking(true);
    setGatewayTestResult(null);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = await res.json();
        setGatewayTestResult({
          success: true,
          message: 'Razorpay Gateway is active and responding. Server-side HMAC-SHA256 signature verification is armed.',
          keyId: data.keyId,
          mode: data.mode
        });
        fetchGatewayConfig();
      } else {
        setGatewayTestResult({
          success: false,
          message: `Backend API returned HTTP status ${res.status}`
        });
      }
    } catch (err: any) {
      setGatewayTestResult({
        success: false,
        message: 'Failed to connect to backend: ' + (err.message || 'Network error')
      });
    } finally {
      setGatewayStatusChecking(false);
    }
  };

  const loadAllAdminData = async () => {
    try {
      setLoading(true);
      // Automatically clean up any legacy sample documents from Firestore
      await deleteLegacySampleProductsAdmin().catch(() => 0);
      // Ensure all authentic baseline products exist in Firestore
      await syncBaselineProductsToFirestore().catch(() => ({ synced: 0, skipped: 0 }));

      const [prods, ords, studs, setts, fNotes, sess] = await Promise.all([
        getAllProductsAdmin(),
        getAllOrdersAdmin(),
        getAllStudentsAdmin(),
        getPublicSettings(),
        getFreeNotes(),
        getAllSessionsAdmin().catch(() => [])
      ]);
      setProducts(prods);
      setOrders(ords);
      setStudents(studs);
      setSettings(setts);
      setFreeNotes(fNotes);
      setSessions(sess);

      if (setts) {
        setBannerEnabled(setts.banner.enabled);
        setBannerTitle(setts.banner.title || '');
        setBannerSubtitle(setts.banner.subtitle || '');
        setBannerBadge(setts.banner.badgeText || '');
        setBannerCta(setts.banner.ctaText || '');

        if (setts.logo) {
          setLogoImageUrl(setts.logo.imageUrl || DEFAULT_APP_LOGO_PATH);
          setLogoText(setts.logo.text || 'MKR');
          setLogoHighlightText(setts.logo.highlightText || 'ACADEMY');
          setLogoSubtitle(setts.logo.subtitle || 'Quality Notes • Better Results');
          setLogoIconPreset(setts.logo.iconPreset || 'graduation');
          setLogoShowImageOnly(Boolean(setts.logo.showImageOnly));
        }

        setSocialWhatsapp(setts.social?.whatsapp || '');
        setSocialWhatsappEnabled(setts.social?.whatsappEnabled !== false);
        setSocialTelegram(setts.social?.telegram || '');
        setSocialTelegramEnabled(setts.social?.telegramEnabled !== false);
        setSocialYoutube(setts.social?.youtube || '');
        setSocialYoutubeEnabled(setts.social?.youtubeEnabled !== false);
        setSocialInstagram(setts.social?.instagram || '');
        setSocialInstagramEnabled(setts.social?.instagramEnabled !== false);
        setSocialEmail(setts.social?.email || '');
        setSocialEmailEnabled(setts.social?.emailEnabled !== false);
        setSocialPhone(setts.social?.supportPhone || '+91 98640 12345');
        setSocialPhoneEnabled(setts.social?.supportPhoneEnabled !== false);

        const initialCountdown = setts.countdown;
        setCountdownMode(initialCountdown?.mode === 'manual' ? 'manual' : 'auto');
        setCountdownTargetDate(initialCountdown?.targetDate || DEFAULT_COUNTDOWN_TARGET_DATE);
        setCountdownDaysLeft(computeEffectiveDaysLeft(initialCountdown));
        setCountdownLabel(initialCountdown?.label || 'Days Left');

        const activeYear = getEffectiveExamYear(setts);
        const activeBoard = getEffectiveExamBoardLabel(setts);
        setExamYearInput(activeYear);
        setExamBoardInput(activeBoard);
        setThemePresetInput(getEffectiveThemePreset(setts));
      }
    } catch (err) {
      console.error('Failed to load admin dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  const refreshProductsList = async () => {
    try {
      const refreshed = await getAllProductsAdmin();
      setProducts(refreshed);
      if (onProductsChanged) onProductsChanged();
    } catch (e) {
      console.warn('Could not refresh products list:', e);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto my-20 p-8 bg-white rounded-3xl border border-stone-200 shadow-xl text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-stone-900">Access Denied</h2>
        <p className="text-stone-600 text-xs leading-relaxed">
          The Admin Panel is strictly protected. Your current signed-in email ({user?.email || 'Guest'}) does not have verified administrator privileges.
        </p>
        <button
          onClick={onBackToStore}
          className="px-6 py-2.5 rounded-xl bg-stone-900 text-white font-bold text-xs"
        >
          Return to Store
        </button>
      </div>
    );
  }

  // Helper to safely parse order date
  const parseOrderDate = (order: Order): Date => {
    const raw = order.verifiedAt || order.createdAt;
    if (!raw) return new Date();
    const d = new Date(raw);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed: 0 = Jan, 9 = Oct

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  // Calculated Metrics
  const verifiedPaidOrders = orders.filter((o) => o.status === 'paid' || o.status === 'manually_approved');
  const manuallyApprovedOrders = orders.filter((o) => o.status === 'manually_approved');
  const gatewayPaidOrders = orders.filter((o) => o.status === 'paid');
  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const failedOrders = orders.filter((o) => o.status === 'failed');
  const refundedOrders = orders.filter((o) => o.status === 'refunded');

  // 1. Total Lifetime Revenue
  const totalRevenue = verifiedPaidOrders.reduce((sum, o) => sum + (o.amountPaise || 0), 0) / 100;

  // 2. This Year's Revenue
  const thisYearPaidOrders = verifiedPaidOrders.filter((o) => {
    return parseOrderDate(o).getFullYear() === currentYear;
  });
  const currentYearRevenue = thisYearPaidOrders.reduce((sum, o) => sum + (o.amountPaise || 0), 0) / 100;

  // 3. This Month's Revenue
  const thisMonthPaidOrders = verifiedPaidOrders.filter((o) => {
    const d = parseOrderDate(o);
    return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
  });
  const currentMonthRevenue = thisMonthPaidOrders.reduce((sum, o) => sum + (o.amountPaise || 0), 0) / 100;

  // 4. Today's Revenue
  const todayStr = now.toDateString();
  const todayPaidOrders = verifiedPaidOrders.filter((o) => {
    return parseOrderDate(o).toDateString() === todayStr;
  });
  const todayRevenue = todayPaidOrders.reduce((sum, o) => sum + (o.amountPaise || 0), 0) / 100;

  // 5. Monthly Breakdown Grouping
  const monthlyStatsMap = new Map<string, {
    key: string;
    year: number;
    month: number;
    monthName: string;
    shortName: string;
    revenue: number;
    orderCount: number;
    isCurrentMonth: boolean;
  }>();

  // Always seed current month
  const currentMonthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
  monthlyStatsMap.set(currentMonthKey, {
    key: currentMonthKey,
    year: currentYear,
    month: currentMonth,
    monthName: `${monthNames[currentMonth]} ${currentYear}`,
    shortName: `${monthNames[currentMonth].substring(0, 3)} ${currentYear}`,
    revenue: 0,
    orderCount: 0,
    isCurrentMonth: true
  });

  verifiedPaidOrders.forEach((o) => {
    const d = parseOrderDate(o);
    const yr = d.getFullYear();
    const m = d.getMonth();
    const key = `${yr}-${String(m + 1).padStart(2, '0')}`;
    const existing = monthlyStatsMap.get(key) || {
      key,
      year: yr,
      month: m,
      monthName: `${monthNames[m]} ${yr}`,
      shortName: `${monthNames[m].substring(0, 3)} ${yr}`,
      revenue: 0,
      orderCount: 0,
      isCurrentMonth: yr === currentYear && m === currentMonth
    };
    existing.revenue += (o.amountPaise || 0) / 100;
    existing.orderCount += 1;
    monthlyStatsMap.set(key, existing);
  });

  const monthlyBreakdown = Array.from(monthlyStatsMap.values()).sort((a, b) => b.key.localeCompare(a.key));

  // 6. Yearly Breakdown Grouping
  const yearlyStatsMap = new Map<number, {
    year: number;
    revenue: number;
    orderCount: number;
    isCurrentYear: boolean;
  }>();

  // Always seed current year
  yearlyStatsMap.set(currentYear, {
    year: currentYear,
    revenue: 0,
    orderCount: 0,
    isCurrentYear: true
  });

  verifiedPaidOrders.forEach((o) => {
    const yr = parseOrderDate(o).getFullYear();
    const existing = yearlyStatsMap.get(yr) || {
      year: yr,
      revenue: 0,
      orderCount: 0,
      isCurrentYear: yr === currentYear
    };
    existing.revenue += (o.amountPaise || 0) / 100;
    existing.orderCount += 1;
    yearlyStatsMap.set(yr, existing);
  });

  const yearlyBreakdown = Array.from(yearlyStatsMap.values()).sort((a, b) => b.year - a.year);

  // Available distinct years
  const availableYears = Array.from(new Set([currentYear, ...yearlyBreakdown.map((y) => y.year)])).sort((a, b) => b - a);

  // Filtered orders for Orders & Payments tab
  const filteredOrdersList = orders.filter((o) => {
    const q = orderSearch.toLowerCase().trim();
    const matchesSearch =
      !q ||
      o.id.toLowerCase().includes(q) ||
      o.studentName?.toLowerCase().includes(q) ||
      o.studentPhone?.includes(q) ||
      o.studentEmail?.toLowerCase().includes(q) ||
      o.productTitleSnapshot?.toLowerCase().includes(q) ||
      (o.razorpayPaymentId && o.razorpayPaymentId.toLowerCase().includes(q)) ||
      (o.razorpayOrderId && o.razorpayOrderId.toLowerCase().includes(q));

    const matchesStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;

    const orderDate = parseOrderDate(o);
    const matchesYear = orderYearFilter === 'all' || String(orderDate.getFullYear()) === orderYearFilter;
    const matchesMonth = orderMonthFilter === 'all' || String(orderDate.getMonth()) === orderMonthFilter;

    return matchesSearch && matchesStatus && matchesYear && matchesMonth;
  });

  // Product-wise revenue stats
  const productStatsMap = new Map<string, {
    productId: string;
    productTitle: string;
    orderCount: number;
    revenue: number;
  }>();

  verifiedPaidOrders.forEach((o) => {
    const pId = o.productId || 'unknown';
    const title = o.productTitleSnapshot || 'Study Notes';
    const existing = productStatsMap.get(pId) || {
      productId: pId,
      productTitle: title,
      orderCount: 0,
      revenue: 0
    };
    existing.orderCount += 1;
    existing.revenue += (o.amountPaise || 0) / 100;
    productStatsMap.set(pId, existing);
  });

  const productBreakdown = Array.from(productStatsMap.values()).sort((a, b) => b.revenue - a.revenue);

  const filteredOrdersRevenue = filteredOrdersList
    .filter((o) => o.status === 'paid' || o.status === 'manually_approved')
    .reduce((sum, o) => sum + (o.amountPaise || 0), 0) / 100;

  // Open Quick Price Editor (Paise & Rupees)
  const openQuickPriceEdit = (p: Product) => {
    setQuickPriceModalProduct(p);
    setQuickSellingPrice((p.sellingPricePaise || 0) / 100);
    setQuickOriginalPrice((p.originalPricePaise || 0) / 100);
    setQuickPriceMessage(null);
  };

  const handleSaveQuickPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPriceModalProduct) return;
    setQuickPriceSaving(true);
    setQuickPriceMessage(null);
    try {
      const sellingPaise = Math.round(Number(quickSellingPrice) * 100);
      const originalPaise = Math.round(Number(quickOriginalPrice) * 100);

      await updateProduct(quickPriceModalProduct.id, {
        sellingPricePaise: sellingPaise,
        originalPricePaise: originalPaise
      });

      setProducts((prev) =>
        prev.map((item) =>
          item.id === quickPriceModalProduct.id
            ? { ...item, sellingPricePaise: sellingPaise, originalPricePaise: originalPaise }
            : item
        )
      );

      setQuickPriceMessage(`Price successfully saved: ₹${quickSellingPrice} (${sellingPaise} paise)!`);
      setTimeout(() => {
        setQuickPriceModalProduct(null);
        setQuickPriceMessage(null);
      }, 1000);
    } catch (err: any) {
      setQuickPriceMessage(err.message || 'Failed to update price');
    } finally {
      setQuickPriceSaving(false);
    }
  };

  const loadArchivedOrders = async () => {
    setLoadingArchivedOrders(true);
    try {
      const arch = await getArchivedOrdersAdmin();
      setArchivedOrders(arch);
    } catch (e) {
      console.warn('Failed to load archived orders:', e);
    } finally {
      setLoadingArchivedOrders(false);
    }
  };

  const handleReconcileOrders = async (forceAgeTest: boolean = false) => {
    setReconcilingOrders(true);
    setReconcileMessage(null);
    setPolicyRunDetails(null);
    try {
      const res = await processPendingTimeoutAndFailedCleanup(
        forceAgeTest ? { force24hAgeTest: true, force30dAgeTest: true } : undefined
      );
      setPolicyRunDetails(res);
      setReconcileMessage(
        `Policy Execution Completed: Examined ${res.totalPendingExamined} pending, verified & marked ${res.recoveredPaidCount} Paid, changed ${res.markedFailedCount} to Failed (24h timeout), safely kept ${res.skippedUncertainCount} pending (uncertain), and archived ${res.archivedFailedCount} failed records (>30 days).`
      );
      if (orderViewMode === 'archived') {
        loadArchivedOrders();
      }
      setTimeout(() => setReconcileMessage(null), 10000);
    } catch (err: any) {
      setReconcileMessage(err.message || 'Failed to execute payment policy sync');
    } finally {
      setReconcilingOrders(false);
    }
  };

  const handleUpdateOrderStatus = (orderId: string, newStatus: any) => {
    setAdminConfirmModal({
      title: 'Update Order Status',
      message: `Are you sure you want to change order ${orderId} status to "${newStatus}"?`,
      confirmLabel: `Mark as ${newStatus}`,
      variant: newStatus === 'failed' || newStatus === 'refunded' ? 'danger' : 'primary',
      onConfirm: async () => {
        try {
          await updateOrderStatusAdmin(orderId, newStatus);
          showAdminFeedback('success', `Order ${orderId} status updated to "${newStatus}".`);
        } catch (err: any) {
          showAdminFeedback('error', `Could not update order status: ${err.message || err}`);
        }
      }
    });
  };

  const handleOpenApproveModal = (order: Order) => {
    setApprovingOrder(order);
    setApprovalPaymentId(order.razorpayPaymentId || '');
    setApprovalRemark('');
    setApprovalError(null);
  };

  const handleConfirmManualApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingOrder || !user) return;
    setApprovalProcessing(true);
    setApprovalError(null);

    try {
      await manualApproveOrderAdmin({
        orderId: approvingOrder.id,
        adminEmail: user.email || 'muktar9085mkr@gmail.com',
        adminUid: user.uid,
        razorpayPaymentId: approvalPaymentId.trim() || undefined,
        remark: approvalRemark.trim() || undefined
      });

      setApprovalSuccessMessage(
        `Payment approved successfully for ${approvingOrder.studentName || 'Student'}! Instant access to "${approvingOrder.productTitleSnapshot}" has been activated.`
      );
      setApprovingOrder(null);
      setTimeout(() => setApprovalSuccessMessage(null), 8000);
    } catch (err: any) {
      console.error('Manual approval failed:', err);
      setApprovalError(err.message || 'Failed to approve payment. Please check network/permissions.');
    } finally {
      setApprovalProcessing(false);
    }
  };

  const handleEditClick = (p: Product) => {
    setEditingProduct(p);
    setProdTitle(p.title);
    setProdSlug(p.slug);
    setProdShortDesc(p.shortDescription || '');
    setProdDesc(p.description || '');
    setProdSubject(p.subject || 'General Science');
    setProdClass(p.classLevel || 'HSLC 2027');
    setProdExamTarget(p.examTarget || 'HSLC 2027 Board Exam');
    setProdMedium(p.medium || 'Assamese Medium');
    setProdCategory(p.category || 'Normal');
    setProdTags(p.tags?.join(', ') || '');
    setProdChapters(p.chapters?.join('\n') || '');
    setProdCoverUrl(p.coverImagePath || '');
    setProdDriveLink(p.driveFileLink || '');
    const existingPdfs = getProductPdfList(p);
    setProdPdfList(
      existingPdfs.length > 0
        ? existingPdfs
        : [{ id: `pdf_${Date.now()}`, name: p.title || 'Chapter 1 Notes', driveUrl: p.driveFileLink || '' }]
    );
    setProdPdfPath(p.pdfStoragePath || '');
    setProdPdfFileName(p.pdfFileName || '');
    setProdFileType(p.fileType || 'PDF Document');
    setProdPageCount(p.pageCount || 100);
    setProdOriginalPrice((p.originalPricePaise || 0) / 100);
    setProdSellingPrice((p.sellingPricePaise || 0) / 100);
    setProdIsFree(Boolean(p.isFree || (p.sellingPricePaise || 0) === 0));
    setProdFeatured(p.featured || false);
    setProdPublished(p.published !== false);
    setFormMessage(null);
    setCurrentTab('add-product');
  };

  const handleResetProductForm = () => {
    const activeExamTitle = getEffectiveExamTitle(settings);
    setEditingProduct(null);
    setProdTitle('');
    setProdSlug('');
    setProdShortDesc('');
    setProdDesc('');
    setProdSubject('General Science');
    setProdClass(activeExamTitle);
    setProdExamTarget(`${activeExamTitle} Board Exam`);
    setProdMedium('Assamese Medium');
    setProdCategory('Normal');
    setProdTags('Important Questions, Chapter-wise Notes');
    setProdChapters('');
    setProdCoverUrl('');
    setProdDriveLink('');
    setProdPdfList([{ id: `pdf_${Date.now()}`, name: '', driveUrl: '' }]);
    setProdPdfPath('');
    setProdPdfFileName('');
    setProdFileType('PDF Document');
    setProdPageCount(100);
    setProdOriginalPrice(199);
    setProdSellingPrice(99);
    setProdIsFree(false);
    setProdFeatured(false);
    setProdPublished(true);
    setFormMessage(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formSaving) return;
    if (!prodTitle.trim()) {
      setFormMessage('Product title is required');
      return;
    }
    setFormSaving(true);
    setFormMessage(null);

    try {
      const tagsArray = prodTags.split(',').map((t) => t.trim()).filter(Boolean);
      const chaptersArray = prodChapters.split('\n').map((c) => c.trim()).filter(Boolean);
      const generatedSlug = prodSlug.trim() || prodTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

      const cleanedPdfList: ProductPdfEntry[] = prodPdfList
        .map((item, idx) => ({
          id: item.id || `pdf_${idx + 1}`,
          name: item.name.trim() || `Chapter ${idx + 1} Notes`,
          driveUrl: item.driveUrl.trim()
        }))
        .filter((item) => item.driveUrl.length > 0);

      const primaryDriveLink = cleanedPdfList.length > 0 ? cleanedPdfList[0].driveUrl : prodDriveLink.trim();

      const payload: Partial<Product> = {
        title: prodTitle.trim(),
        slug: generatedSlug,
        shortDescription: prodShortDesc.trim(),
        description: prodDesc.trim(),
        subject: prodSubject,
        classLevel: prodClass,
        examTarget: prodExamTarget.trim() || 'HSLC 2027 Board Exam',
        medium: prodMedium,
        category: prodCategory,
        tags: tagsArray,
        chapters: chaptersArray,
        coverImagePath:
          prodCoverUrl.trim() ||
          (prodIsFree || Number(prodSellingPrice) === 0
            ? ''
            : 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=80'),
        driveFileLink: primaryDriveLink,
        pdfList: cleanedPdfList,
        pdfStoragePath: prodPdfPath.trim() || (primaryDriveLink ? '' : `notes/${generatedSlug}.pdf`),
        pdfFileName: prodPdfFileName.trim() || (cleanedPdfList[0]?.name ? `${cleanedPdfList[0].name}.pdf` : `${generatedSlug}.pdf`),
        fileType: prodFileType.trim() || 'PDF Document',
        pageCount: Number(prodPageCount) || 1,
        originalPricePaise: Math.round(Number(prodOriginalPrice) * 100),
        sellingPricePaise: Math.round(Number(prodSellingPrice) * 100),
        isFree: prodIsFree || Number(prodSellingPrice) === 0,
        featured: prodFeatured,
        published: prodPublished
      };

      if (editingProduct) {
        await updateProduct(editingProduct.id, payload);
        setFormMessage('Product and multiple PDF links updated successfully!');
      } else if (payload.isFree || Number(payload.sellingPricePaise || 0) === 0) {
        await addFreeNote(payload as any);
        setFormMessage('New Free PDF created and displayed in the Free PDFs section!');
      } else {
        await addProduct(payload as any);
        setFormMessage('New educational product created successfully with multiple PDF links!');
      }

      const [refreshed, refreshedFree] = await Promise.all([
        getAllProductsAdmin(),
        getFreeNotes()
      ]);
      setProducts(refreshed);
      setFreeNotes(refreshedFree);
      if (onProductsChanged) {
        onProductsChanged();
      }
      setTimeout(() => {
        handleResetProductForm();
        setCurrentTab(payload.isFree || Number(payload.sellingPricePaise || 0) === 0 ? 'free-notes' : 'products');
      }, 1200);
    } catch (err: any) {
      setFormMessage(err.message || 'Failed to save product');
    } finally {
      setFormSaving(false);
    }
  };

  const handleDeleteProduct = (id: string, title: string) => {
    setAdminConfirmModal({
      title: 'Delete / Archive Product',
      message: `Are you sure you want to delete or archive "${title}"? Existing student purchases will remain safely preserved.`,
      confirmLabel: 'Delete Product',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteProduct(id);
          const refreshed = await getAllProductsAdmin();
          setProducts(refreshed);
          if (onProductsChanged) {
            onProductsChanged();
          }
          showAdminFeedback('success', `Product "${title}" has been removed from the catalog.`);
        } catch (err: any) {
          showAdminFeedback('error', err.message || 'Failed to delete product');
        }
      }
    });
  };

  const handleTogglePublish = async (p: Product) => {
    try {
      const nextStatus = !p.published;
      await updateProduct(p.id, { published: nextStatus });
      setProducts((prev) => prev.map((item) => (item.id === p.id ? { ...item, published: nextStatus } : item)));
      showAdminFeedback('success', `"${p.title}" is now ${nextStatus ? 'Published' : 'Draft / Unpublished'}.`);
    } catch (err: any) {
      showAdminFeedback('error', err.message || 'Failed to update publication status');
    }
  };

  const handleToggleFreeNotePublish = async (note: Product) => {
    try {
      const nextStatus = note.published === false;
      const existsInFreeNotes = note.id.startsWith('freenote_') || freeNotes.some((fn) => fn.id === note.id);
      if (existsInFreeNotes) {
        await updateFreeNote(note.id, { published: nextStatus });
        setFreeNotes((prev) =>
          prev.map((item) => (item.id === note.id ? { ...item, published: nextStatus } : item))
        );
      } else {
        await updateProduct(note.id, { published: nextStatus });
      }
      setProducts((prev) =>
        prev.map((item) => (item.id === note.id ? { ...item, published: nextStatus } : item))
      );
      if (onProductsChanged) {
        onProductsChanged();
      }
      showAdminFeedback('success', `Free Note "${note.title}" set to ${nextStatus ? 'Active (Live)' : 'Inactive (Draft)'}.`);
    } catch (err: any) {
      showAdminFeedback('error', err.message || 'Failed to update free note status');
    }
  };

  // Free Notes Management Handlers
  const handleOpenAddFreeNote = () => {
    setEditingFreeNote(null);
    setFreeNoteTitle('');
    setFreeNoteDescription('');
    setFreeNoteSubject('Assamese');
    setFreeNoteCategory('Notes');
    setFreeNoteChapter('');
    setFreeNoteClass(getEffectiveExamTitle(settings));
    setFreeNoteMedium('Both Mediums');
    setFreeNoteInputMode('url');
    setFreeNoteDriveLink('');
    setFreeNoteCoverUrl('');
    setFreeNotePageCount(0);
    setFreeNoteFileName('');
    setFreeNoteFileType('PDF');
    setFreeNoteFileSizeBytes(undefined);
    setFreeNoteFileSizeLabel('');
    setFreeNoteUploading(false);
    setFreeNoteUploadProgress(0);
    setFreeNoteProbingSize(false);
    setFreeNotePublished(true);
    setFreeNoteMessage(null);
    setFreeNoteModalOpen(true);
  };

  const handleOpenEditFreeNote = (note: Product) => {
    setEditingFreeNote(note);
    setFreeNoteTitle(note.title || '');
    setFreeNoteDescription(note.shortDescription || note.description || '');
    let sub = note.subject || 'Assamese';
    if (sub === 'General Science') sub = 'Science';
    if (sub === 'Other Subjects') {
      if (note.pdfFileName?.toLowerCase().includes('assamese') || note.title?.includes('ইণ্টাৰনেটৰ')) {
        sub = 'Assamese';
      } else if (note.pdfFileName?.toLowerCase().includes('english') || note.title?.toLowerCase().includes('madam')) {
        sub = 'English';
      } else {
        sub = 'Assamese';
      }
    }
    setFreeNoteSubject(sub);
    setFreeNoteCategory(resolveFreePdfCategory(note));
    setFreeNoteChapter(note.chapters?.[0] || '');
    setFreeNoteClass(note.classLevel || 'HSLC 2027');
    setFreeNoteMedium(note.medium || 'Both Mediums');
    setFreeNoteInputMode('url');
    setFreeNoteDriveLink(note.driveFileLink || '');
    setFreeNoteCoverUrl(hasCustomThumbnail(note.coverImagePath) ? note.coverImagePath : '');
    setFreeNotePageCount(note.pageCount || 0);
    setFreeNoteFileName(note.pdfFileName || '');
    setFreeNoteFileType(detectPdfFileType(note));
    setFreeNoteFileSizeBytes(note.fileSizeBytes);
    setFreeNoteFileSizeLabel(getFreePdfSizeDisplay(note));
    setFreeNoteUploading(false);
    setFreeNoteUploadProgress(0);
    setFreeNoteProbingSize(false);
    setFreeNotePublished(note.published !== false);
    setFreeNoteMessage(null);
    setFreeNoteModalOpen(true);
  };

  const handleFreeNoteFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setFreeNoteMessage('Error: Please select a valid PDF file (.pdf).');
      e.target.value = '';
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setFreeNoteMessage('Error: PDF exceeds 25 MB limit. Please upload a smaller file or paste a Google Drive URL.');
      e.target.value = '';
      return;
    }

    // Auto-detect file size, name, and type immediately
    const formattedSize = formatFileSize(file.size);
    setFreeNoteFileSizeBytes(file.size);
    setFreeNoteFileSizeLabel(formattedSize);
    setFreeNoteFileName(file.name);
    setFreeNoteFileType('PDF');
    if (!freeNoteTitle.trim()) {
      const cleanName = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      if (cleanName) setFreeNoteTitle(cleanName);
    }

    const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
    const storageRef = ref(storage, `freeNotes/${Date.now()}_${safeFileName}`);

    setFreeNoteUploading(true);
    setFreeNoteUploadProgress(0);
    setFreeNoteMessage(null);

    const task = uploadBytesResumable(storageRef, file, {
      contentType: 'application/pdf'
    });

    task.on(
      'state_changed',
      (snapshot) => {
        const pct = snapshot.totalBytes > 0
          ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
          : 0;
        setFreeNoteUploadProgress(pct);
      },
      (err) => {
        setFreeNoteUploading(false);
        setFreeNoteUploadProgress(0);
        setFreeNoteMessage(
          `Upload failed (${err?.code === 'storage/unauthorized' ? 'Firebase Storage rules blocked upload' : 'check connection'}). Size (${formattedSize}) was detected — you can paste a Google Drive PDF link instead.`
        );
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          setFreeNoteDriveLink(downloadUrl);
          setFreeNoteUploading(false);
          setFreeNoteUploadProgress(100);
          setFreeNoteMessage(`PDF uploaded successfully (${formattedSize}). Click "${editingFreeNote ? 'Save Changes' : 'Publish Free PDF'}" to save.`);
        } catch {
          setFreeNoteUploading(false);
          setFreeNoteMessage('Upload finished, but could not retrieve the download URL. Please paste a Google Drive link instead.');
        }
      }
    );
  };

  const handleProbeFreeNoteUrlSize = async () => {
    const targetUrl = freeNoteDriveLink.trim();
    if (!targetUrl) return;
    setFreeNoteProbingSize(true);
    const detected = await probeRemotePdfSize(targetUrl);
    setFreeNoteProbingSize(false);
    if (detected) {
      setFreeNoteFileSizeBytes(detected.bytes);
      setFreeNoteFileSizeLabel(detected.label);
      setFreeNoteMessage(`Detected PDF file size: ${detected.label}`);
    } else {
      setFreeNoteMessage('Could not auto-detect file size for this link (Google Drive hides headers). You can enter it manually or leave it blank.');
    }
  };

  const handleSaveFreeNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (freeNoteSaving || freeNoteUploading) return;
    if (!freeNoteTitle.trim()) {
      setFreeNoteMessage('PDF title is required');
      return;
    }
    if (!freeNoteDriveLink.trim()) {
      setFreeNoteMessage('Please upload a PDF file or enter a valid Google Drive / PDF URL');
      return;
    }

    setFreeNoteSaving(true);
    setFreeNoteMessage(null);

    try {
      const generatedSlug =
        freeNoteTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '') || 'free-note';

      const detectedType = detectPdfFileType({
        fileType: freeNoteFileType,
        pdfFileName: freeNoteFileName,
        driveFileLink: freeNoteDriveLink.trim()
      });

      const cleanDesc = freeNoteDescription.trim();
      const cleanChapter = freeNoteChapter.trim();
      const shortDesc =
        cleanDesc ||
        (cleanChapter
          ? `Chapter: ${cleanChapter}`
          : `Free ${freeNoteCategory.toLowerCase()} for ${freeNoteSubject} (${freeNoteClass}).`);

      const payload: Partial<Product> = {
        title: freeNoteTitle.trim(),
        slug: generatedSlug,
        shortDescription: shortDesc,
        description: cleanDesc || shortDesc,
        subject: freeNoteSubject,
        freeCategory: freeNoteCategory,
        classLevel: freeNoteClass,
        examTarget: `${getEffectiveExamTitle(settings)} Board Exam`,
        medium: freeNoteMedium,
        category: 'Normal',
        tags: Array.from(new Set([freeNoteCategory, 'Free PDF', cleanChapter ? 'Chapter-wise Notes' : ''].filter(Boolean))),
        chapters: cleanChapter ? [cleanChapter] : [],
        // Thumbnail is strictly OPTIONAL — empty string triggers the automatic color-coded PDF icon!
        coverImagePath: freeNoteCoverUrl.trim(),
        driveFileLink: freeNoteDriveLink.trim(),
        pdfStoragePath: '',
        pdfFileName: freeNoteFileName.trim() || `${generatedSlug}.pdf`,
        fileType: detectedType,
        pageCount: Number(freeNotePageCount) > 0 ? Number(freeNotePageCount) : undefined,
        fileSizeBytes: typeof freeNoteFileSizeBytes === 'number' && freeNoteFileSizeBytes > 0 ? freeNoteFileSizeBytes : undefined,
        fileSizeLabel: freeNoteFileSizeLabel.trim() || (freeNoteFileSizeBytes ? formatFileSize(freeNoteFileSizeBytes) : ''),
        originalPricePaise: 0,
        sellingPricePaise: 0,
        isFree: true,
        featured: false,
        published: freeNotePublished
      };

      // Clean undefined keys before Firestore write
      Object.keys(payload).forEach((k) => {
        if ((payload as any)[k] === undefined) delete (payload as any)[k];
      });

      if (editingFreeNote) {
        await updateFreeNote(editingFreeNote.id, payload);
        setFreeNoteMessage('Free PDF updated successfully!');
      } else {
        await addFreeNote(payload as any);
        setFreeNoteMessage('New Free PDF published and live immediately!');
      }

      const [refreshed, refreshedFree] = await Promise.all([
        getAllProductsAdmin(),
        getFreeNotes()
      ]);
      setProducts(refreshed);
      setFreeNotes(refreshedFree);
      if (onProductsChanged) {
        onProductsChanged();
      }

      setTimeout(() => {
        setFreeNoteModalOpen(false);
        setEditingFreeNote(null);
      }, 900);
    } catch (err: any) {
      setFreeNoteMessage(err.message || 'Failed to save free note');
    } finally {
      setFreeNoteSaving(false);
    }
  };

  const handleDeleteFreeNote = (id: string, title: string) => {
    setAdminConfirmModal({
      title: 'Delete Free Note Record',
      message: `Are you sure you want to delete the Free Note record for "${title}"? The actual uploaded PDF file in Google Drive will remain safe and untouched.`,
      confirmLabel: 'Delete Free Note',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteFreeNote(id);
          const [refreshed, refreshedFree] = await Promise.all([
            getAllProductsAdmin(),
            getFreeNotes()
          ]);
          setProducts(refreshed);
          setFreeNotes(refreshedFree);
          if (onProductsChanged) {
            onProductsChanged();
          }
          showAdminFeedback('success', `Free Note "${title}" deleted safely.`);
        } catch (err: any) {
          showAdminFeedback('error', err.message || 'Failed to delete free note');
        }
      }
    });
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerSaving(true);
    try {
      await updatePublicSettings({
        banner: {
          enabled: bannerEnabled,
          title: bannerTitle,
          subtitle: bannerSubtitle,
          badgeText: bannerBadge,
          ctaText: bannerCta,
          destinationUrl: '#notes'
        }
      });
      showAdminFeedback('success', 'Promotional banner updated in real time for all students!');
    } catch (err: any) {
      showAdminFeedback('error', err.message || 'Failed to update banner');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleSaveCountdown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCountdownSaving(true);
    setCountdownMessage(null);
    try {
      const normalizedDays = Math.max(0, Math.min(3650, Math.floor(Number(countdownDaysLeft) || 0)));
      const normalizedTargetDate = countdownTargetDate.trim() || DEFAULT_COUNTDOWN_TARGET_DATE;
      const normalizedLabel = countdownLabel.trim() || 'Days Left';

      await updatePublicSettings({
        countdown: {
          mode: countdownMode,
          daysLeft: normalizedDays,
          targetDate: normalizedTargetDate,
          label: normalizedLabel
        }
      });

      const refreshed = await getPublicSettings();
      setSettings(refreshed);
      if (onProductsChanged) {
        onProductsChanged();
      }
      setCountdownDaysLeft(
        countdownMode === 'manual' ? normalizedDays : computeEffectiveDaysLeft(refreshed.countdown)
      );
      setCountdownMessage('Days Left countdown updated live for all students!');
    } catch (err: any) {
      setCountdownMessage(err.message || 'Failed to update Days Left settings');
    } finally {
      setCountdownSaving(false);
    }
  };

  const handleSaveExamTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedYear = examYearInput.trim();
    const cleanedBoard = examBoardInput.trim() || DEFAULT_EXAM_BOARD;

    if (!/^20\d{2}$/.test(cleanedYear)) {
      setExamThemeMessage({
        type: 'error',
        text: 'Please enter a valid 4-digit board exam year (for example: 2027, 2028, 2029).'
      });
      return;
    }

    setExamThemeSaving(true);
    setExamThemeMessage(null);
    try {
      const nextExamTitle = `${cleanedBoard} ${cleanedYear}`;
      const payload: Partial<AppPublicSettings> = {
        examYear: cleanedYear,
        examBoardLabel: cleanedBoard,
        themePreset: themePresetInput
      };

      if (autoSyncExamCopy) {
        const nextBannerTitle = `${nextExamTitle} Special Preparation Notes`;
        const nextBadgeText = `${nextExamTitle} Target 90%+`;
        const nextAnnouncement = `Special Launch: Get up to 50% discount on all ${nextExamTitle} Assamese & English medium note sets!`;
        const nextTargetDate = `${cleanedYear}-02-15`;

        payload.announcement = nextAnnouncement;
        payload.banner = {
          enabled: bannerEnabled,
          title: nextBannerTitle,
          subtitle: bannerSubtitle || 'High-scoring Chapter-wise Notes & Solved Papers in Assamese and English Mediums.',
          badgeText: nextBadgeText,
          ctaText: bannerCta || 'Explore Notes',
          destinationUrl: '#notes'
        };
        payload.countdown = {
          mode: countdownMode,
          daysLeft: countdownDaysLeft,
          targetDate: nextTargetDate,
          label: countdownLabel || 'Days Left'
        };

        setBannerTitle(nextBannerTitle);
        setBannerBadge(nextBadgeText);
        setCountdownTargetDate(nextTargetDate);
      }

      await updatePublicSettings(payload);
      const refreshed = await getPublicSettings();
      setSettings(refreshed);
      if (onProductsChanged) {
        onProductsChanged();
      }
      setExamThemeMessage({
        type: 'success',
        text: `Website updated to ${nextExamTitle} (${THEME_PRESETS[themePresetInput].label}) for all students!`
      });
      showAdminFeedback('success', `Website switched to ${nextExamTitle} & ${THEME_PRESETS[themePresetInput].label} theme.`);
    } catch (err: any) {
      setExamThemeMessage({
        type: 'error',
        text: err.message || 'Failed to update exam year & website theme'
      });
    } finally {
      setExamThemeSaving(false);
    }
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoMessage('Please select a valid PNG, JPG, SVG, or WebP image file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) return;

      if (file.type === 'image/svg+xml' && rawDataUrl.length < 180000) {
        setLogoImageUrl(rawDataUrl);
        setLogoMessage('Logo SVG loaded! Click "Save & Update Website Logo" to publish it live.');
        return;
      }

      const img = new window.Image();
      img.onload = () => {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 192) * scale));
        const targetH = Math.max(1, Math.round((img.height || 192) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setLogoImageUrl(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const pngData = canvas.toDataURL('image/png');
        const finalDataUrl = pngData.length > 260000 ? canvas.toDataURL('image/webp', 0.9) : pngData;
        setLogoImageUrl(finalDataUrl);
        setLogoMessage('Logo image loaded! Click "Save & Update Website Logo" to publish it live.');
      };
      img.onerror = () => {
        setLogoMessage('Could not process that image file. Please try another PNG/JPG image.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveLogo = async (e: React.FormEvent) => {
    e.preventDefault();
    setLogoSaving(true);
    setLogoMessage(null);
    try {
      await updatePublicSettings({
        logo: {
          imageUrl: logoImageUrl.trim(),
          text: logoText.trim() || 'MKR',
          highlightText: logoHighlightText.trim() || 'ACADEMY',
          subtitle: logoSubtitle.trim() || 'Quality Notes • Better Results',
          iconPreset: logoIconPreset,
          showImageOnly: logoShowImageOnly
        }
      });
      setLogoMessage('Website Logo & Branding updated successfully! Changes are live across the store.');
      // Refresh local settings
      const refreshed = await getPublicSettings();
      setSettings(refreshed);
    } catch (err: any) {
      setLogoMessage(err.message || 'Failed to update website logo');
    } finally {
      setLogoSaving(false);
    }
  };

  const handleSaveSocial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSocialSaving(true);
    setSocialMessage(null);
    try {
      await updatePublicSettings({
        social: {
          whatsapp: socialWhatsapp.trim(),
          whatsappEnabled: socialWhatsappEnabled,
          telegram: socialTelegram.trim(),
          telegramEnabled: socialTelegramEnabled,
          youtube: socialYoutube.trim(),
          youtubeEnabled: socialYoutubeEnabled,
          instagram: socialInstagram.trim(),
          instagramEnabled: socialInstagramEnabled,
          email: socialEmail.trim(),
          emailEnabled: socialEmailEnabled,
          supportPhone: socialPhone.trim(),
          supportPhoneEnabled: socialPhoneEnabled
        }
      });
      setSocialMessage('Social platform links and visibility toggles saved successfully!');
      const refreshed = await getPublicSettings();
      setSettings(refreshed);
    } catch (err: any) {
      setSocialMessage(err.message || 'Failed to update social links');
    } finally {
      setSocialSaving(false);
    }
  };

  const mergedFreeNotes = React.useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (isFreeNote(p)) {
        map.set(p.id, p);
      }
    }
    for (const fn of freeNotes) {
      map.set(fn.id, fn);
    }
    return Array.from(map.values());
  }, [freeNotes, products]);

  const freeNotesCount = mergedFreeNotes.length;
  const pyqCount = products.filter((p) => isPYQProduct(p)).length;

  const TAB_TITLES: Record<AdminTab, string> = {
    dashboard: 'Dashboard Overview',
    'download-analytics': 'PDF Download Analytics',
    products: 'Products & Notes',
    'add-product': 'Add New Product',
    'free-notes': 'Free Notes Manager',
    pyq: 'PYQ Papers Manager',
    orders: 'Orders & Payments',
    students: 'User Directory',
    'create-student': 'Create Student & Manual Purchase',
    'staff-management': 'Staff Management',
    sessions: 'Active Sessions',
    reports: 'Export Reports',
    banner: 'Banner Management',
    'homepage-media': 'Homepage Media Manager',
    countdown: 'Days Left (Countdown)',
    'exam-theme': 'Exam Year & Website Theme',
    logo: 'Logo & Branding',
    social: 'Social & Support Links',
    'payment-config': 'Payment Settings',
    'audit-logs': 'Audit Activity Logs'
  };

  type NavItemConfig = {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | string;
    pendingBadge?: number;
    onSelect?: () => void;
  };

  const navGroups: { title: string; items: NavItemConfig[] }[] = [
    {
      title: 'Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
        { id: 'download-analytics', label: 'PDF Download Analytics', icon: Download }
      ]
    },
    {
      title: 'Catalog & Content',
      items: [
        { id: 'products', label: 'Products & Notes', icon: Package, badge: products.length },
        {
          id: 'add-product',
          label: 'Add New Product',
          icon: PlusCircle,
          onSelect: () => {
            handleResetProductForm();
            setCurrentTab('add-product');
          }
        },
        { id: 'free-notes', label: 'Free Notes Manager', icon: Sparkles, badge: freeNotesCount },
        { id: 'pyq', label: 'PYQ Papers Manager', icon: FileText, badge: pyqCount }
      ]
    },
    {
      title: 'Sales & Students',
      items: [
        {
          id: 'orders',
          label: 'Orders & Payments',
          icon: ShoppingBag,
          badge: orders.length,
          pendingBadge: pendingOrders.length > 0 ? pendingOrders.length : undefined
        },
        { id: 'students', label: 'User Directory', icon: Users, badge: students.length },
        { id: 'create-student', label: 'Create Student & Assign', icon: UserPlus },
        { id: 'staff-management', label: 'Staff Management', icon: UserCog },
        { id: 'sessions', label: 'Active Sessions', icon: Smartphone, badge: sessions.length },
        { id: 'reports', label: 'Export Reports', icon: BarChart3 }
      ]
    },
    {
      title: 'Storefront & Brand',
      items: [
        { id: 'exam-theme', label: 'Exam Year & Theme', icon: Palette },
        { id: 'banner', label: 'Banner Management', icon: Megaphone },
        { id: 'homepage-media', label: 'Homepage Media Manager', icon: Clapperboard },
        { id: 'countdown', label: 'Days Left (Countdown)', icon: Clock },
        { id: 'logo', label: 'Logo & Branding', icon: Award },
        { id: 'social', label: 'Social & Support Links', icon: Share2 }
      ]
    },
    {
      title: 'Finance & Security',
      items: [
        { id: 'payment-config', label: 'Payment Settings', icon: CreditCard },
        { id: 'audit-logs', label: 'Audit Activity Logs', icon: ShieldCheck }
      ]
    }
  ];

  const renderSidebarNavContent = (isMobileDrawer: boolean) => {
    const collapsed = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full">
        {/* Sidebar Brand Header */}
        <div
          className={`flex items-center border-b border-white/10 shrink-0 ${
            collapsed ? 'justify-center px-2 h-16' : 'justify-between px-4 h-16'
          }`}
        >
          <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'space-x-2.5'}`}>
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-xs">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-black tracking-tight text-white truncate leading-tight">
                  MKR ACADEMY
                </p>
                <p className="text-[10px] font-bold uppercase tracking-widest text-red-200/90 leading-tight">
                  Admin Console
                </p>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !collapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-red-100 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto admin-scrollbar py-3 px-2.5 space-y-4">
          {navGroups.map((group, groupIdx) => (
            <div key={group.title} className="space-y-1">
              {!collapsed ? (
                <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-red-200/65">
                  {group.title}
                </p>
              ) : (
                groupIdx > 0 && <div className="border-t border-white/10 mx-2 my-2" />
              )}

              {group.items.map((item) => {
                const IconComp = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    onClick={() => {
                      if (item.onSelect) {
                        item.onSelect();
                      } else {
                        setCurrentTab(item.id);
                      }
                      if (isMobileDrawer) {
                        setMobileSidebarOpen(false);
                      }
                    }}
                    className={`w-full relative flex items-center rounded-xl transition-all cursor-pointer ${
                      collapsed
                        ? 'justify-center w-11 h-11 mx-auto px-0'
                        : 'justify-between px-3 py-2.5 min-h-[40px] text-left'
                    } ${
                      isActive
                        ? 'bg-white text-[#8B0F17] shadow-sm font-bold'
                        : 'text-red-50/90 hover:bg-white/12 hover:text-white font-semibold'
                    }`}
                  >
                    <div className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'space-x-2.5'}`}>
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#991B1B]' : 'text-red-100/90'
                        }`}
                      />
                      {!collapsed && (
                        <span className="text-xs truncate">{item.label}</span>
                      )}
                    </div>

                    {!collapsed && (item.badge !== undefined || item.pendingBadge !== undefined) && (
                      <div className="flex items-center space-x-1 shrink-0 ml-2">
                        {item.pendingBadge !== undefined && (
                          <span className="bg-amber-400 text-stone-950 text-[9px] font-black px-1.5 py-0.5 rounded-full tabular-nums">
                            {item.pendingBadge}
                          </span>
                        )}
                        {item.badge !== undefined && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                              isActive
                                ? 'bg-red-50 text-[#8B0F17]'
                                : 'bg-black/20 text-red-100/90'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                    )}

                    {collapsed && item.pendingBadge !== undefined && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#7F0E15]" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-white/10 shrink-0 space-y-2 bg-black/15">
          {!collapsed && (
            <div className="px-2.5 py-2 rounded-xl bg-black/20 border border-white/10">
              <p className="text-[10px] uppercase tracking-wider font-bold text-red-200/75">
                Signed in as Admin
              </p>
              <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                {user?.email || 'muktar9085mkr@gmail.com'}
              </p>
            </div>
          )}

          {isMobileDrawer ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onBackToStore();
                }}
                className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Store View</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  onBackToStore();
                }}
                className="px-3 py-2.5 rounded-xl bg-white text-[#8B0F17] hover:bg-red-50 text-xs font-extrabold flex items-center justify-center space-x-1.5 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : collapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="w-11 h-10 mx-auto rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackToStore}
              className="w-full px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Return to Student Store</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F6F5F4] flex text-stone-900">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:flex flex-col sticky top-0 h-screen shrink-0 transition-[width] duration-200 bg-gradient-to-b from-[#7F0E15] via-[#96121A] to-[#63090E] text-white border-r border-red-950/30 shadow-lg z-30 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarNavContent(false)}
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileSidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-stone-950/60 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-[82vw] max-w-[300px] h-full bg-gradient-to-b from-[#7F0E15] via-[#96121A] to-[#63090E] text-white shadow-2xl border-r border-red-950/30 animate-in slide-in-from-left duration-200">
            {renderSidebarNavContent(true)}
          </aside>
        </div>
      )}

      {/* Right Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Admin Header Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200 border-t-2 border-t-[#991B1B] px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            {/* Mobile Hamburger Trigger */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden w-10 h-10 rounded-xl bg-red-50 hover:bg-red-100 text-[#991B1B] border border-red-200/80 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="Open admin navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Desktop Collapse Toggle */}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:flex w-9 h-9 rounded-xl bg-stone-100 hover:bg-red-50 text-stone-600 hover:text-[#991B1B] border border-stone-200 items-center justify-center transition-colors cursor-pointer shrink-0"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            <div className="min-w-0">
              <div className="flex items-center space-x-1.5 text-xs sm:text-sm font-extrabold text-stone-900 truncate">
                <span className="text-[#991B1B] hidden sm:inline">MKR Admin</span>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 hidden sm:inline shrink-0" />
                <span className="truncate">{TAB_TITLES[currentTab]}</span>
              </div>
              <p className="text-[10px] text-stone-500 truncate hidden sm:block">
                Authenticated: {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="Return to Student App"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Store View</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await logout();
                onBackToStore();
              }}
              className="px-3 py-2 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-bold flex items-center space-x-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-7 min-w-0 space-y-6">
          {adminFeedback && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 animate-in fade-in shadow-xs ${
                adminFeedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <div className="flex items-center space-x-2">
                {adminFeedback.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>{adminFeedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setAdminFeedback(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB: REAL-TIME ANALYTICS DASHBOARD */}
          {currentTab === 'dashboard' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading analytics...</div>}>
              <AnalyticsDashboard
                orders={orders}
                products={products}
                students={students}
                sessions={sessions}
                onNavigateToTab={(t) => setCurrentTab(t)}
                onRefreshData={loadAllAdminData}
                refreshing={loading}
              />
            </Suspense>
          )}

          {/* TAB: ACTIVE SESSIONS & DEVICE MANAGEMENT */}
          {currentTab === 'sessions' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading sessions...</div>}>
              <SessionManager
                initialSessions={sessions}
                onRefresh={loadAllAdminData}
              />
            </Suspense>
          )}

          {/* TAB: EXPORTABLE REPORTS SYSTEM */}
          {currentTab === 'reports' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading reports...</div>}>
              <ReportsManager
                orders={orders}
                students={students}
                products={products}
                sessions={sessions}
              />
            </Suspense>
          )}

          {/* TAB: DEDICATED PDF DOWNLOAD ANALYTICS */}
          {currentTab === 'download-analytics' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading download analytics...</div>}>
              <PdfDownloadAnalytics />
            </Suspense>
          )}

          {/* TAB: LEGACY DASHBOARD OVERVIEW */}
          {false && currentTab === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                  Platform Performance Dashboard
                </h2>
                <p className="text-xs text-stone-500">
                  Real-time analytics computed strictly from verified Firestore transactions.
                </p>
              </div>

              {/* Top Revenue & Performance Metrics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Total Lifetime Revenue */}
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-1.5 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Total Revenue (Lifetime)
                    </span>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      All Time
                    </span>
                  </div>
                  <p className="text-2xl font-extrabold text-emerald-700">₹{totalRevenue.toLocaleString()}</p>
                  <p className="text-[10px] text-stone-400">From {verifiedPaidOrders.length} verified paid orders</p>
                </div>

                {/* 2. Yearly Revenue */}
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-1.5 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Yearly Revenue ({currentYear})
                    </span>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-800">
                      Year {currentYear}
                    </span>
                  </div>
                  <p className="text-2xl font-extrabold text-stone-900">₹{currentYearRevenue.toLocaleString()}</p>
                  <p className="text-[10px] text-stone-400">{thisYearPaidOrders.length} paid orders in {currentYear}</p>
                </div>

                {/* 3. Monthly Revenue */}
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-1.5 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Monthly Revenue ({monthNames[currentMonth].substring(0, 3)} {currentYear})
                    </span>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                      This Month
                    </span>
                  </div>
                  <p className="text-2xl font-extrabold text-blue-700">₹{currentMonthRevenue.toLocaleString()}</p>
                  <p className="text-[10px] text-stone-400">{thisMonthPaidOrders.length} paid orders in {monthNames[currentMonth]}</p>
                </div>

                {/* 4. Today's Revenue & Students */}
                <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-1.5 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                      Today's Sales
                    </span>
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      Today
                    </span>
                  </div>
                  <p className="text-2xl font-extrabold text-stone-900">₹{todayRevenue.toLocaleString()}</p>
                  <p className="text-[10px] text-stone-400">{todayPaidOrders.length} sales today • {students.length} students</p>
                </div>
              </div>

              {/* Pending Approvals Notice Banner on Main Dashboard */}
              {pendingOrders.length > 0 && (
                <div className="p-4 bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 text-white rounded-2xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold shrink-0">
                      <Clock className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-sm sm:text-base">
                        {pendingOrders.length} Pending Payment{pendingOrders.length > 1 ? 's' : ''} Require Manual Approval
                      </h3>
                      <p className="text-xs text-amber-100">
                        Students have placed orders that are awaiting payment approval. Click below to review and grant instant notes access.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentTab('orders');
                      setOrderStatusFilter('pending');
                    }}
                    className="px-4 py-2.5 bg-white text-amber-950 hover:bg-amber-50 font-black text-xs rounded-xl shadow-xs transition-colors cursor-pointer shrink-0 flex items-center space-x-1.5"
                  >
                    <span>Approve Pending Payments ({pendingOrders.length})</span>
                    <span>→</span>
                  </button>
                </div>
              )}

              {/* REVENUE & EARNINGS ANALYTICS: MONTHLY & YEARLY BREAKDOWN */}
              <div className="bg-stone-50 border border-stone-200 rounded-3xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <BarChart3 className="w-5 h-5 text-red-700" />
                      <h3 className="font-extrabold text-base text-stone-900">
                        Earnings & Revenue Analytics
                      </h3>
                    </div>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Detailed Monthly and Yearly income breakdown from verified student notes sales.
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    {/* View Switcher: Monthly vs Yearly vs By Notes */}
                    <div className="bg-white p-1 rounded-xl border border-stone-200 flex items-center shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setRevenueViewTab('monthly')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          revenueViewTab === 'monthly'
                            ? 'bg-red-700 text-white shadow-xs'
                            : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                        }`}
                      >
                        Monthly Revenue
                      </button>
                      <button
                        type="button"
                        onClick={() => setRevenueViewTab('yearly')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          revenueViewTab === 'yearly'
                            ? 'bg-red-700 text-white shadow-xs'
                            : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                        }`}
                      >
                        Yearly Revenue
                      </button>
                      <button
                        type="button"
                        onClick={() => setRevenueViewTab('product')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          revenueViewTab === 'product'
                            ? 'bg-red-700 text-white shadow-xs'
                            : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                        }`}
                      >
                        Revenue by Notes
                      </button>
                    </div>

                    {/* If in monthly view, optional year filter */}
                    {revenueViewTab === 'monthly' && (
                      <select
                        value={revenueYearFilter}
                        onChange={(e) => setRevenueYearFilter(e.target.value)}
                        className="bg-white border border-stone-200 text-stone-800 text-xs font-semibold rounded-xl px-2.5 py-1.5 shadow-2xs focus:outline-none focus:border-red-600 cursor-pointer"
                      >
                        <option value="all">All Years</option>
                        {availableYears.map((yr) => (
                          <option key={yr} value={String(yr)}>
                            Year {yr}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* MONTHLY VIEW CONTENT */}
                {revenueViewTab === 'monthly' && (
                  <div className="space-y-4">
                    {/* Quick Highlights */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">This Month ({monthNames[currentMonth].substring(0, 3)} {currentYear})</span>
                        <p className="text-xl font-extrabold text-blue-700">₹{currentMonthRevenue.toLocaleString()}</p>
                        <p className="text-[10px] text-stone-500">{thisMonthPaidOrders.length} verified purchases</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Total Recorded Months</span>
                        <p className="text-xl font-extrabold text-stone-900">{monthlyBreakdown.length}</p>
                        <p className="text-[10px] text-stone-500">Active monthly intervals</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Monthly Avg (Active)</span>
                        <p className="text-xl font-extrabold text-emerald-700">
                          ₹{monthlyBreakdown.length > 0 ? Math.round(totalRevenue / Math.max(1, monthlyBreakdown.filter(m => m.orderCount > 0).length || 1)).toLocaleString() : 0}
                        </p>
                        <p className="text-[10px] text-stone-500">Per active month</p>
                      </div>
                    </div>

                    {/* Monthly Cards / Breakdown */}
                    <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden divide-y divide-stone-100">
                      {monthlyBreakdown
                        .filter((m) => revenueYearFilter === 'all' || String(m.year) === revenueYearFilter)
                        .map((m) => {
                          const progressPercent = totalRevenue > 0 ? Math.min(100, Math.round((m.revenue / totalRevenue) * 100)) : 0;
                          return (
                            <div key={m.key} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/50 transition-colors">
                              <div className="flex items-center space-x-3 min-w-[200px]">
                                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex flex-col items-center justify-center font-bold text-xs shrink-0 border border-red-100">
                                  <span className="text-[9px] uppercase font-semibold text-red-500">{m.shortName.split(' ')[0]}</span>
                                  <span className="text-xs font-black">{m.shortName.split(' ')[1]}</span>
                                </div>
                                <div>
                                  <div className="flex items-center space-x-1.5">
                                    <h4 className="font-bold text-sm text-stone-900">{m.monthName}</h4>
                                    {m.isCurrentMonth && (
                                      <span className="bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full">
                                        Current Month
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-stone-500">{m.orderCount} paid {m.orderCount === 1 ? 'order' : 'orders'}</p>
                                </div>
                              </div>

                              {/* Progress bar visual */}
                              <div className="flex-1 max-w-xs hidden md:block">
                                <div className="flex justify-between text-[10px] text-stone-400 mb-1">
                                  <span>Share of Lifetime Revenue</span>
                                  <span className="font-bold text-stone-700">{progressPercent}%</span>
                                </div>
                                <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                  <div
                                    className="bg-emerald-600 h-2 rounded-full transition-all duration-500"
                                    style={{ width: `${Math.max(progressPercent, m.revenue > 0 ? 5 : 0)}%` }}
                                  ></div>
                                </div>
                              </div>

                              {/* Revenue values */}
                              <div className="text-left sm:text-right">
                                <p className="text-base font-extrabold text-stone-900">
                                  ₹{m.revenue.toLocaleString()}
                                </p>
                                <p className="text-[10px] text-stone-500">
                                  {m.orderCount > 0 ? `Avg ₹${Math.round(m.revenue / m.orderCount)}/order` : 'No orders yet'}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* YEARLY VIEW CONTENT */}
                {revenueViewTab === 'yearly' && (
                  <div className="space-y-4">
                    {/* Quick highlights */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Current Year ({currentYear})</span>
                        <p className="text-xl font-extrabold text-red-700">₹{currentYearRevenue.toLocaleString()}</p>
                        <p className="text-[10px] text-stone-500">{thisYearPaidOrders.length} verified purchases</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Total Lifetime Revenue</span>
                        <p className="text-xl font-extrabold text-emerald-700">₹{totalRevenue.toLocaleString()}</p>
                        <p className="text-[10px] text-stone-500">Across {yearlyBreakdown.length} academic {yearlyBreakdown.length === 1 ? 'year' : 'years'}</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Target Benchmark</span>
                        <p className="text-xl font-extrabold text-stone-900">{getEffectiveExamTitle(settings)}</p>
                        <p className="text-[10px] text-stone-500">Assam Board Curriculum</p>
                      </div>
                    </div>

                    {/* Yearly Breakdown List */}
                    <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden divide-y divide-stone-100">
                      {yearlyBreakdown.map((y) => {
                        const progressPercent = totalRevenue > 0 ? Math.min(100, Math.round((y.revenue / totalRevenue) * 100)) : 0;
                        return (
                          <div key={y.year} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/50 transition-colors">
                            <div className="flex items-center space-x-3 min-w-[200px]">
                              <div className="w-10 h-10 rounded-xl bg-stone-900 text-white flex flex-col items-center justify-center font-bold text-xs shrink-0">
                                <span className="text-[9px] uppercase font-semibold text-red-400">Year</span>
                                <span className="text-xs font-black">{y.year}</span>
                              </div>
                              <div>
                                <div className="flex items-center space-x-1.5">
                                  <h4 className="font-bold text-sm text-stone-900">Academic Year {y.year}</h4>
                                  {y.isCurrentYear && (
                                    <span className="bg-emerald-100 text-emerald-800 text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full">
                                      Current Year
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-500">{y.orderCount} paid orders completed</p>
                              </div>
                            </div>

                            {/* Progress bar visual */}
                            <div className="flex-1 max-w-xs hidden md:block">
                              <div className="flex justify-between text-[10px] text-stone-400 mb-1">
                                <span>Share of Total Revenue</span>
                                <span className="font-bold text-stone-700">{progressPercent}%</span>
                              </div>
                              <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                <div
                                  className="bg-red-700 h-2 rounded-full transition-all duration-500"
                                  style={{ width: `${Math.max(progressPercent, y.revenue > 0 ? 5 : 0)}%` }}
                                ></div>
                              </div>
                            </div>

                            {/* Revenue values */}
                            <div className="text-left sm:text-right">
                              <p className="text-base font-extrabold text-stone-900">
                                ₹{y.revenue.toLocaleString()}
                              </p>
                              <p className="text-[10px] text-stone-500">
                                {y.orderCount > 0 ? `Avg ₹${Math.round(y.revenue / 12)} / month` : 'No orders yet'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* PRODUCT / NOTES VIEW CONTENT */}
                {revenueViewTab === 'product' && (
                  <div className="space-y-4">
                    {/* Quick highlights */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Total Educational Notes</span>
                        <p className="text-xl font-extrabold text-stone-900">{products.length} Products</p>
                        <p className="text-[10px] text-stone-500">{products.filter((p) => p.published).length} published live</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Monetized Note Sets</span>
                        <p className="text-xl font-extrabold text-emerald-700">{productBreakdown.length}</p>
                        <p className="text-[10px] text-stone-500">With at least 1 verified purchase</p>
                      </div>
                      <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400">Top Grossing Subject</span>
                        <p className="text-xl font-extrabold text-red-700 truncate">
                          {productBreakdown.length > 0 ? productBreakdown[0].productTitle.split(' ')[0] + ' Notes' : 'General Science'}
                        </p>
                        <p className="text-[10px] text-stone-500">Highest student sales demand</p>
                      </div>
                    </div>

                    {/* Product Revenue List */}
                    <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden divide-y divide-stone-100">
                      {productBreakdown.length === 0 ? (
                        <div className="p-8 text-center text-xs text-stone-500">
                          No verified sales recorded yet for notes. Once students purchase, real revenue per product will appear here.
                        </div>
                      ) : (
                        productBreakdown.map((item, idx) => {
                          const progressPercent = totalRevenue > 0 ? Math.min(100, Math.round((item.revenue / totalRevenue) * 100)) : 0;
                          return (
                            <div key={item.productId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/50 transition-colors">
                              <div className="flex items-center space-x-3 min-w-[220px]">
                                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-800 flex items-center justify-center font-bold text-xs shrink-0 border border-red-200">
                                  #{idx + 1}
                                </div>
                                <div>
                                  <h4 className="font-bold text-sm text-stone-900 line-clamp-1">{item.productTitle}</h4>
                                  <p className="text-[11px] text-stone-500">
                                    {item.orderCount} student {item.orderCount === 1 ? 'purchase' : 'purchases'}
                                  </p>
                                </div>
                              </div>

                              {/* Progress bar visual */}
                              <div className="flex-1 max-w-xs hidden md:block">
                                <div className="flex justify-between text-[10px] text-stone-400 mb-1">
                                  <span>Share of Total Revenue</span>
                                  <span className="font-bold text-stone-700">{progressPercent}%</span>
                                </div>
                                <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                  <div
                                    className="bg-red-600 h-2 rounded-full transition-all duration-500"
                                    style={{ width: `${Math.max(progressPercent, 5)}%` }}
                                  ></div>
                                </div>
                              </div>

                              {/* Revenue values */}
                              <div className="text-left sm:text-right">
                                <p className="text-base font-extrabold text-stone-900">
                                  ₹{item.revenue.toLocaleString()}
                                </p>
                                <p className="text-[10px] text-stone-500">
                                  Total collected earnings
                                </p>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Orders Overview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-stone-900">Recent Customer Orders</h3>
                  <button
                    onClick={() => setCurrentTab('orders')}
                    className="text-xs font-semibold text-red-700 hover:text-red-800"
                  >
                    View All Orders →
                  </button>
                </div>

                <div className="border border-stone-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold">
                      <tr>
                        <th className="py-2.5 px-3">Order ID</th>
                        <th className="py-2.5 px-3">Student</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {orders.slice(0, 5).map((ord) => (
                        <tr key={ord.id} className="hover:bg-stone-50/50">
                          <td className="py-2.5 px-3 font-mono font-medium">{ord.id}</td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-stone-900">{ord.studentName}</p>
                            <p className="text-[10px] text-stone-400 font-mono">+91 {ord.studentPhone}</p>
                          </td>
                          <td className="py-2.5 px-3 max-w-[200px] truncate">{ord.productTitleSnapshot}</td>
                          <td className="py-2.5 px-3 font-bold text-stone-900">₹{(ord.amountPaise || 0) / 100}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                ord.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ord.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {ord.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: PRODUCTS CATALOG */}
          {currentTab === 'products' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                    Product & Notes Management
                  </h2>
                  <p className="text-xs text-stone-500">
                    Publish, edit pricing, or replace PDF notes across the platform.
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => {
                      setAdminConfirmModal({
                        title: 'Clear Sample Products',
                        message: 'Do you want to clean up and remove any remaining example or test products from the database?',
                        confirmLabel: 'Clear Sample Data',
                        variant: 'danger',
                        onConfirm: async () => {
                          try {
                            const removed = await deleteLegacySampleProductsAdmin();
                            const refreshed = await getAllProductsAdmin();
                            setProducts(refreshed);
                            if (onProductsChanged) onProductsChanged();
                            showAdminFeedback('success', `Cleaned up ${removed} sample product(s). Catalog is now clean.`);
                          } catch (err: any) {
                            showAdminFeedback('error', err?.message || 'Failed to clean sample products');
                          }
                        }
                      });
                    }}
                    className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-xs rounded-xl flex items-center space-x-1 transition-colors cursor-pointer"
                    title="Remove any sample or example products"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-stone-500" />
                    <span>Clear Sample Data</span>
                  </button>

                  <button
                    onClick={() => {
                      handleResetProductForm();
                      setCurrentTab('add-product');
                    }}
                    className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Add New Product</span>
                  </button>
                </div>
              </div>

              {/* If no products exist yet */}
              {products.length === 0 ? (
                <div className="bg-stone-50 border-2 border-dashed border-stone-200 rounded-3xl p-10 text-center space-y-4">
                  <div className="w-14 h-14 bg-red-100 text-red-700 rounded-2xl flex items-center justify-center mx-auto">
                    <Package className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-stone-900">
                      Product Catalog is Empty
                    </h3>
                    <p className="text-xs text-stone-600 max-w-md mx-auto">
                      All example and sample products have been cleared. No dummy data is being shown. You can now add your original educational notes and study materials.
                    </p>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={() => {
                        handleResetProductForm();
                        setCurrentTab('add-product');
                      }}
                      className="px-5 py-2.5 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-md transition-all inline-flex items-center space-x-2 cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>Add Your First Product Now</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Product search */}
                  <div className="relative max-w-sm">
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Filter products by title, subject, or class..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                    />
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  </div>

                  {/* Products Table */}
                  <div className="border border-stone-200 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto admin-table-scroll w-full">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead className="bg-stone-50/90 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Title & Subject</th>
                          <th className="py-3 px-4">Class & Medium</th>
                          <th className="py-3 px-4">Price</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                  <tbody className="divide-y divide-stone-100">
                    {products
                      .filter((p) =>
                        p.title.toLowerCase().includes(productSearch.toLowerCase()) ||
                        p.subject.toLowerCase().includes(productSearch.toLowerCase()) ||
                        p.classLevel.toLowerCase().includes(productSearch.toLowerCase())
                      )
                      .map((p) => (
                        <tr key={p.id} className="hover:bg-red-50/25 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-3">
                              <img
                                src={p.coverImagePath}
                                alt={p.title}
                                className="w-11 h-11 object-cover rounded-xl border border-stone-200 shrink-0"
                              />
                              <div className="max-w-xs space-y-0.5">
                                <p className="font-bold text-stone-900 truncate">{p.title}</p>
                                <div className="flex items-center space-x-1.5 flex-wrap">
                                  <span className="text-[10px] text-red-700 font-semibold uppercase">
                                    {p.subject} • {p.category}
                                  </span>
                                  {(() => {
                                    const pdfs = getProductPdfList(p);
                                    if (pdfs.length > 1) {
                                      return (
                                        <span className="inline-flex items-center space-x-1 text-[9px] text-indigo-700 bg-indigo-50 font-bold px-1.5 py-0.5 rounded border border-indigo-200">
                                          <ListOrdered className="w-2.5 h-2.5" />
                                          <span>{pdfs.length} PDFs</span>
                                        </span>
                                      );
                                    }
                                    if (p.driveFileLink || pdfs.length === 1) {
                                      return (
                                        <a
                                          href={p.driveFileLink || pdfs[0]?.driveUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center space-x-1 text-[9px] text-blue-700 bg-blue-50 hover:bg-blue-100 font-bold px-1.5 py-0.5 rounded border border-blue-200"
                                          title="Open attached Google Drive file"
                                        >
                                          <ExternalLink className="w-2.5 h-2.5" />
                                          <span>Drive PDF</span>
                                        </a>
                                      );
                                    }
                                    return (
                                      <span className="text-[9px] text-stone-400 font-medium">
                                        Storage: {p.pdfFileName || 'PDF'}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-stone-800">{p.classLevel}</p>
                            <p className="text-[11px] text-stone-500">{p.medium}</p>
                          </td>
                          <td className="py-3 px-4">
                            <div className="space-y-0.5">
                              <div className="flex items-center space-x-1.5 flex-wrap gap-1">
                                {p.isFree || p.sellingPricePaise === 0 ? (
                                  <span className="bg-emerald-600 text-white font-black text-[10px] px-2 py-0.5 rounded shadow-xs">
                                    FREE PDF
                                  </span>
                                ) : (
                                  <span className="font-extrabold text-stone-900 text-sm">
                                    ₹{(p.sellingPricePaise || 0) / 100}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openQuickPriceEdit(p)}
                                  className="text-[10px] bg-red-50 hover:bg-red-100 text-red-700 font-bold px-1.5 py-0.5 rounded border border-red-200 cursor-pointer transition-colors"
                                  title="Edit price anytime"
                                >
                                  Edit ₹
                                </button>
                              </div>
                              <div className="text-[10px] text-stone-400 font-mono">
                                <span>{(p.sellingPricePaise || 0).toLocaleString()} paise</span>
                                {(p.originalPricePaise || 0) > (p.sellingPricePaise || 0) && (
                                  <span className="ml-1 text-stone-400 line-through">
                                    ₹{(p.originalPricePaise || 0) / 100}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              onClick={() => handleTogglePublish(p)}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                                p.published
                                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
                              }`}
                            >
                              {p.published ? 'Published' : 'Draft / Unpublished'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center space-x-1.5">
                              <button
                                onClick={() => handleEditClick(p)}
                                className="px-2.5 py-1.5 rounded-lg text-stone-700 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 font-semibold text-[11px] flex items-center space-x-1 cursor-pointer transition-colors"
                                title="Edit all information for this product"
                              >
                                <Edit className="w-3.5 h-3.5" />
                                <span>Edit All</span>
                              </button>
                              <button
                                onClick={() => handleDeleteProduct(p.id, p.title)}
                                className="p-1.5 rounded-lg text-red-600 hover:text-red-800 hover:bg-red-50 cursor-pointer transition-colors"
                                title="Delete or Archive"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: ADD / EDIT PRODUCT */}
          {currentTab === 'add-product' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-4xl">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                    {editingProduct ? (
                      <>
                        <Edit className="w-5 h-5 text-red-700" />
                        <span>Edit Educational Product</span>
                      </>
                    ) : (
                      <>
                        <PlusCircle className="w-5 h-5 text-red-700" />
                        <span>Add New Educational Notes Product</span>
                      </>
                    )}
                  </h2>
                  <p className="text-xs text-stone-500">
                    Har EK information editable hai — Google Drive link, PDF pricing in rupees & paise, syllabus, and covers.
                  </p>
                </div>
                {editingProduct && (
                  <button
                    onClick={handleResetProductForm}
                    className="px-3.5 py-1.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold transition-colors cursor-pointer"
                  >
                    ✕ Cancel Edit & Create New
                  </button>
                )}
              </div>

              {/* Active Edit Mode Banner */}
              {editingProduct && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center space-x-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold shrink-0">
                      <Edit className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-extrabold text-xs text-stone-900">
                        Editing: <span className="text-amber-900">{editingProduct.title}</span>
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Product ID: <span className="font-mono text-stone-700">{editingProduct.id}</span> • Sabhi fields ko abhi update kar sakte hain
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-200 text-amber-900 px-2.5 py-1 rounded-full self-start sm:self-auto">
                    Live Edit Mode
                  </span>
                </div>
              )}

              {formMessage && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-red-700 shrink-0" />
                  <span>{formMessage}</span>
                </div>
              )}

              <form onSubmit={handleSaveProduct} className="space-y-6 text-xs">
                {/* 1. Title & Slug */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-4">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center space-x-1.5">
                    <span>1. Title & URL Identifier</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">
                        Product Title <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={prodTitle}
                        onChange={(e) => setProdTitle(e.target.value)}
                        placeholder="e.g. HSLC 2027 General Science Complete Notes (অসমীয়া মাধ্যম)"
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">
                        Slug or Unique Identifier
                      </label>
                      <input
                        type="text"
                        value={prodSlug}
                        onChange={(e) => setProdSlug(e.target.value)}
                        placeholder="e.g. hslc-2027-general-science-assamese"
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 font-mono text-stone-900 focus:outline-none focus:border-red-600"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Target Curriculum, Subject, Class & Medium */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-4">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                    2. Subject, Class & Examination Target
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">Subject</label>
                      <select
                        value={prodSubject}
                        onChange={(e) => setProdSubject(e.target.value)}
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      >
                        <option value="General Science">General Science</option>
                        <option value="Mathematics">Mathematics</option>
                        <option value="Social Science">Social Science</option>
                        <option value="English">English</option>
                        <option value="Assamese">Assamese</option>
                        <option value="Other Subjects">Other Subjects</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">Class Level</label>
                      <select
                        value={prodClass}
                        onChange={(e) => setProdClass(e.target.value)}
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      >
                        <option value={getEffectiveExamTitle(settings)}>
                          {getEffectiveExamTitle(settings)} (Active Board Exam)
                        </option>
                        {getEffectiveExamTitle(settings) !== 'HSLC 2027' && (
                          <option value="HSLC 2027">HSLC 2027 (Class 10 Board)</option>
                        )}
                        <option value="Class 10">Class 10</option>
                        <option value="Class 9">Class 9</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">Medium</label>
                      <select
                        value={prodMedium}
                        onChange={(e) => setProdMedium(e.target.value)}
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      >
                        <option value="Assamese Medium">Assamese Medium</option>
                        <option value="English Medium">English Medium</option>
                        <option value="Both Mediums">Both Mediums</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">Category</label>
                      <select
                        value={prodCategory}
                        onChange={(e) => setProdCategory(e.target.value as any)}
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      >
                        <option value="Normal">Normal</option>
                        <option value="Premium">Premium</option>
                        <option value="Budget Friendly">Budget Friendly</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">Exam Target</label>
                      <input
                        type="text"
                        value={prodExamTarget}
                        onChange={(e) => setProdExamTarget(e.target.value)}
                        placeholder="HSLC 2027 Board Exam"
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Pricing in Rupees & Paise (Editable Anytime) */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                      3. Pricing (In ₹ Rupees & Paise - Editable Anytime)
                    </h3>
                    <span className="text-[11px] text-emerald-800 font-semibold bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      Stored accurately in paise (1 ₹ = 100 paise)
                    </span>
                  </div>

                  {/* Free PDF Toggle Option */}
                  <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl flex items-center justify-between">
                    <label className="flex items-center space-x-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prodIsFree}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setProdIsFree(val);
                          if (val) {
                            setProdSellingPrice(0);
                          } else if (prodSellingPrice === 0) {
                            setProdSellingPrice(99);
                          }
                        }}
                        className="w-4 h-4 text-emerald-600 rounded"
                      />
                      <div>
                        <span className="font-extrabold text-stone-900 text-xs">
                          Free PDF Option (100% Free Note — Students get direct Drive access without payment)
                        </span>
                        <p className="text-[11px] text-stone-500">
                          Tick this box to add this note to the website's dedicated Free PDFs section.
                        </p>
                      </div>
                    </label>
                    {prodIsFree && (
                      <span className="bg-emerald-600 text-white font-black text-[10px] px-2 py-0.5 rounded-full uppercase shrink-0">
                        Free PDF Active
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white p-3.5 rounded-xl border border-stone-300 space-y-1">
                      <label className="block text-stone-700 font-semibold">
                        Selling Price (₹) <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={prodSellingPrice}
                        onChange={(e) => setProdSellingPrice(Number(e.target.value))}
                        className="w-full text-lg font-black text-red-700 focus:outline-none"
                      />
                      <div className="text-[11px] text-stone-500 font-mono">
                        Equals: <strong className="text-stone-800">{Math.round(Number(prodSellingPrice) * 100).toLocaleString()} paise</strong>
                      </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-stone-300 space-y-1">
                      <label className="block text-stone-700 font-semibold">
                        Original / MRP Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={prodOriginalPrice}
                        onChange={(e) => setProdOriginalPrice(Number(e.target.value))}
                        className="w-full text-lg font-bold text-stone-800 focus:outline-none"
                      />
                      <div className="text-[11px] text-stone-500 font-mono">
                        Equals: <strong className="text-stone-800">{Math.round(Number(prodOriginalPrice) * 100).toLocaleString()} paise</strong>
                      </div>
                    </div>

                    <div className="bg-white p-3.5 rounded-xl border border-stone-300 flex flex-col justify-between">
                      <span className="text-stone-500 font-medium">Automatic Discount %</span>
                      <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl px-3 py-2 font-bold text-sm text-center">
                        {prodOriginalPrice > prodSellingPrice
                          ? `${Math.round(((prodOriginalPrice - prodSellingPrice) / prodOriginalPrice) * 100)}% DISCOUNT`
                          : '0% (Standard Price)'}
                      </div>
                      <span className="text-[10px] text-stone-400 text-center">
                        Student saves ₹{Math.max(0, prodOriginalPrice - prodSellingPrice)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4. Multiple Google Drive PDF Links & Study Materials (MULTIPLE PDF SUPPORT) */}
                <div className="bg-blue-50/70 p-4 sm:p-5 rounded-2xl border border-blue-200 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                        <ListOrdered className="w-3.5 h-3.5" />
                      </div>
                      <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                        4. Google Drive PDF Links ({prodPdfList.length} {prodPdfList.length === 1 ? 'File' : 'Files'})
                      </h3>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                        Unlimited PDFs • Single Payment Unlock
                      </span>
                      <button
                        type="button"
                        onClick={handleAddPdfEntry}
                        className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center space-x-1 shadow-xs transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Add Another PDF</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    Add unlimited chapter PDFs for this product. <strong>All PDFs unlock together after a single student purchase</strong>. You can name each chapter/part, test individual links, reorder them, or delete entries.
                  </p>

                  {/* List of PDF Entries */}
                  <div className="space-y-3">
                    {prodPdfList.map((entry, index) => {
                      const displayNum = String(index + 1).padStart(2, '0');
                      return (
                        <div
                          key={entry.id}
                          className="bg-white p-3.5 sm:p-4 rounded-xl border border-blue-200 shadow-xs space-y-3 hover:border-blue-400 transition-colors"
                        >
                          {/* Entry Header: Number & Controls */}
                          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                            <div className="flex items-center space-x-2">
                              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 font-black text-xs flex items-center justify-center font-mono">
                                {displayNum}
                              </span>
                              <span className="font-bold text-xs text-stone-800">
                                PDF File #{index + 1}
                              </span>
                            </div>

                            {/* Reorder and Delete Toolbar */}
                            <div className="flex items-center space-x-1">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => handleMovePdfEntry(index, 'up')}
                                title="Move Up in order"
                                className={`p-1.5 rounded-lg border text-xs font-semibold flex items-center ${
                                  index === 0
                                    ? 'border-stone-200 text-stone-300 cursor-not-allowed'
                                    : 'border-stone-200 text-stone-600 hover:bg-stone-100 hover:text-stone-900 cursor-pointer'
                                }`}
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={index === prodPdfList.length - 1}
                                onClick={() => handleMovePdfEntry(index, 'down')}
                                title="Move Down in order"
                                className={`p-1.5 rounded-lg border text-xs font-semibold flex items-center ${
                                  index === prodPdfList.length - 1
                                    ? 'border-stone-200 text-stone-300 cursor-not-allowed'
                                    : 'border-stone-200 text-stone-600 hover:bg-stone-100 hover:text-stone-900 cursor-pointer'
                                }`}
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeletePdfEntry(entry.id)}
                                title="Delete this PDF entry"
                                className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300 text-xs font-semibold flex items-center cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Two Fields: Name & URL */}
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            {/* Field 1: PDF / Chapter Name */}
                            <div className="md:col-span-5 space-y-1">
                              <label className="block text-stone-700 font-bold text-xs">
                                PDF Name / Chapter Name <span className="text-red-600">*</span>
                              </label>
                              <input
                                type="text"
                                value={entry.name}
                                onChange={(e) => handleUpdatePdfEntry(entry.id, 'name', e.target.value)}
                                placeholder={`e.g. Chapter ${index + 1}: Important Questions`}
                                className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-blue-600 text-xs font-medium"
                              />
                            </div>

                            {/* Field 2: Google Drive URL */}
                            <div className="md:col-span-7 space-y-1">
                              <label className="block text-stone-700 font-bold text-xs">
                                Google Drive URL <span className="text-red-600">*</span>
                              </label>
                              <div className="flex gap-2">
                                <input
                                  type="url"
                                  value={entry.driveUrl}
                                  onChange={(e) => handleUpdatePdfEntry(entry.id, 'driveUrl', e.target.value)}
                                  placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                                  className="flex-1 bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-blue-600 text-xs font-mono"
                                />
                                {entry.driveUrl.trim() && (
                                  <a
                                    href={entry.driveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-2 rounded-xl bg-blue-100 hover:bg-blue-200 text-blue-800 font-bold text-xs flex items-center space-x-1 shrink-0 transition-colors"
                                    title="Open link to test"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Test Link</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Another PDF Button at Bottom */}
                  <div className="flex justify-start pt-1">
                    <button
                      type="button"
                      onClick={handleAddPdfEntry}
                      className="px-4 py-2.5 rounded-xl bg-white border border-blue-300 hover:border-blue-500 hover:bg-blue-50/50 text-blue-800 font-bold text-xs flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-blue-600" />
                      <span>+ Add Another PDF Link</span>
                    </button>
                  </div>

                  {/* Additional PDF Format Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white/80 p-3.5 rounded-xl border border-blue-100 pt-2">
                    <div>
                      <label className="block text-stone-700 font-semibold text-xs mb-1">
                        Default PDF File Name
                      </label>
                      <input
                        type="text"
                        value={prodPdfFileName}
                        onChange={(e) => setProdPdfFileName(e.target.value)}
                        placeholder="MKR_HSLC_2027_Notes.pdf"
                        className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold text-xs mb-1">
                        File Format Type
                      </label>
                      <input
                        type="text"
                        value={prodFileType}
                        onChange={(e) => setProdFileType(e.target.value)}
                        placeholder="PDF Document"
                        className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold text-xs mb-1">
                        Approx. Total Page Count
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={prodPageCount}
                        onChange={(e) => setProdPageCount(Number(e.target.value))}
                        className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* 5. Cover Image & Visuals */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-3">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                    5. Cover Image & Preview
                  </h3>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-24 h-24 rounded-2xl bg-stone-200 overflow-hidden border border-stone-300 shrink-0">
                      <img
                        src={prodCoverUrl || 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=400&q=80'}
                        alt="Cover preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 space-y-2 w-full">
                      <label className="block text-stone-700 font-semibold">Cover Image URL</label>
                      <input
                        type="url"
                        value={prodCoverUrl}
                        onChange={(e) => setProdCoverUrl(e.target.value)}
                        placeholder="https://images.unsplash.com/photo-..."
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                      />
                      <div className="flex items-center space-x-2 flex-wrap gap-1 pt-1">
                        <span className="text-[10px] text-stone-400 font-bold uppercase">Presets:</span>
                        <button
                          type="button"
                          onClick={() => setProdCoverUrl('https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=800&q=80')}
                          className="text-[10px] bg-white border border-stone-200 hover:bg-stone-100 px-2 py-0.5 rounded text-stone-700"
                        >
                          Science
                        </button>
                        <button
                          type="button"
                          onClick={() => setProdCoverUrl('https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=800&q=80')}
                          className="text-[10px] bg-white border border-stone-200 hover:bg-stone-100 px-2 py-0.5 rounded text-stone-700"
                        >
                          Mathematics
                        </button>
                        <button
                          type="button"
                          onClick={() => setProdCoverUrl('https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=800&q=80')}
                          className="text-[10px] bg-white border border-stone-200 hover:bg-stone-100 px-2 py-0.5 rounded text-stone-700"
                        >
                          Study Books
                        </button>
                        <button
                          type="button"
                          onClick={() => setProdCoverUrl('https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&w=800&q=80')}
                          className="text-[10px] bg-white border border-stone-200 hover:bg-stone-100 px-2 py-0.5 rounded text-stone-700"
                        >
                          Library Notes
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6. Descriptions */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-4">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                    6. Descriptions & Highlights
                  </h3>
                  <div>
                    <label className="block text-stone-700 font-semibold mb-1">
                      Short Description (Card preview)
                    </label>
                    <textarea
                      rows={2}
                      value={prodShortDesc}
                      onChange={(e) => setProdShortDesc(e.target.value)}
                      placeholder="Brief highlights of notes for card previews..."
                      className="w-full bg-white border border-stone-300 rounded-xl p-3 text-stone-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-700 font-semibold mb-1">
                      Full Syllabus Description
                    </label>
                    <textarea
                      rows={4}
                      value={prodDesc}
                      onChange={(e) => setProdDesc(e.target.value)}
                      placeholder="Detailed explanation of curriculum, question patterns, and teacher preparation notes..."
                      className="w-full bg-white border border-stone-300 rounded-xl p-3 text-stone-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* 7. Chapters & Tags */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 space-y-4">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                    7. Syllabus Chapters & Feature Tags
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">
                        Included Chapters (One chapter per line)
                      </label>
                      <textarea
                        rows={5}
                        value={prodChapters}
                        onChange={(e) => setProdChapters(e.target.value)}
                        placeholder="Chapter 1: Chemical Reactions&#10;Chapter 2: Acids, Bases and Salts&#10;Chapter 3: Metals and Non-Metals"
                        className="w-full bg-white border border-stone-300 rounded-xl p-3 text-stone-900 focus:outline-none font-mono text-[11px]"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-700 font-semibold mb-1">
                        Tags (Comma separated)
                      </label>
                      <input
                        type="text"
                        value={prodTags}
                        onChange={(e) => setProdTags(e.target.value)}
                        placeholder="Important Questions, Chapter-wise Notes, Revision Notes"
                        className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900 mb-2"
                      />
                      <p className="text-[11px] text-stone-500">
                        E.g.: <em>Important Questions, Previous Year Questions, Complete Syllabus, Revision Notes</em>
                      </p>
                    </div>
                  </div>
                </div>

                {/* 8. Visibility Toggles */}
                <div className="bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center space-x-6">
                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prodPublished}
                        onChange={(e) => setProdPublished(e.target.checked)}
                        className="w-4 h-4 text-red-600 rounded"
                      />
                      <span className="font-bold text-stone-900">Publish Immediately to Store</span>
                    </label>

                    <label className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prodFeatured}
                        onChange={(e) => setProdFeatured(e.target.checked)}
                        className="w-4 h-4 text-red-600 rounded"
                      />
                      <span className="font-bold text-stone-900">Feature on Homepage</span>
                    </label>
                  </div>

                  <span className="text-[11px] text-stone-500">
                    Status: <strong className={prodPublished ? 'text-emerald-700' : 'text-stone-500'}>{prodPublished ? 'Published' : 'Draft / Unpublished'}</strong>
                  </span>
                </div>

                {/* Submit & Reset Buttons */}
                <div className="pt-4 border-t border-stone-200 flex items-center justify-end space-x-3">
                  <button
                    type="button"
                    onClick={handleResetProductForm}
                    className="py-2.5 px-4 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold transition-colors cursor-pointer"
                  >
                    Reset Form
                  </button>
                  <button
                    type="submit"
                    disabled={formSaving}
                    className="py-3 px-8 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-extrabold flex items-center space-x-2 shadow-lg shadow-red-800/25 transition-all cursor-pointer"
                  >
                    {formSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{editingProduct ? 'Save All Product Updates' : 'Create Educational Product'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB: FREE NOTES MANAGER (Dedicated 5-Subject Management with Automatic PDF Icons) */}
          {currentTab === 'free-notes' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold text-red-700 mb-0.5">
                    Free Study Materials
                  </p>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                    Free PDF Library Manager
                  </h2>
                  <p className="text-xs text-stone-500">
                    Upload PDFs or paste Drive links without thumbnails — color-coded subject PDF cards are generated automatically.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenAddFreeNote}
                  className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-xs flex items-center space-x-2 transition-all cursor-pointer self-start sm:self-auto shrink-0"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Upload Free PDF</span>
                </button>
              </div>

              {/* 5 Subjects Color-Coded Summary Cards */}
              {(() => {
                const freeSource = mergedFreeNotes;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFreeNotesSubjectFilter('all')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        freeNotesSubjectFilter === 'all'
                          ? 'bg-red-700 text-white border-red-700 shadow-sm'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span className="text-[10px] font-bold block opacity-80">All PDFs</span>
                      <span className="text-lg font-black tabular-nums">{freeSource.length}</span>
                    </button>

                    {FREE_NOTE_SUBJECTS.map((sub) => {
                      const count = freeSource.filter((p) => matchFreeNoteSubject(p, sub.id)).length;
                      const isSelected = freeNotesSubjectFilter === sub.id;
                      const theme = FREE_PDF_SUBJECT_THEMES[sub.id as keyof typeof FREE_PDF_SUBJECT_THEMES] || FREE_PDF_SUBJECT_THEMES.other;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setFreeNotesSubjectFilter(sub.id)}
                          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? `${theme.activeFilterBg} ${theme.activeFilterText} ${theme.activeFilterBorder} shadow-sm`
                              : `bg-white border-stone-200 text-stone-800 ${theme.hoverBorder}`
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-bold text-[11px] truncate ${isSelected ? 'text-white' : theme.labelText}`}>
                              {sub.name}
                            </span>
                            <span className={`text-xs font-extrabold tabular-nums ${isSelected ? 'text-white/90' : 'text-stone-700'}`}>
                              {count}
                            </span>
                          </div>
                          <span className={`text-[10px] block truncate mt-1 ${isSelected ? 'text-white/80' : 'text-stone-400'}`}>
                            {sub.assamese}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Search in Free Notes */}
              <div className="relative max-w-sm">
                <input
                  type="text"
                  value={freeNoteSearch}
                  onChange={(e) => setFreeNoteSearch(e.target.value)}
                  placeholder="Search PDFs by title, subject, or category..."
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-9 pr-3 py-2.5 text-xs text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                />
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3" />
              </div>

              {/* Free Notes Table */}
              {(() => {
                const freeSource = mergedFreeNotes;
                const freeList = freeSource.filter((p) => {
                  if (freeNotesSubjectFilter !== 'all' && !matchFreeNoteSubject(p, freeNotesSubjectFilter)) {
                    return false;
                  }
                  if (freeNoteSearch.trim()) {
                    const q = freeNoteSearch.toLowerCase().trim();
                    const cat = resolveFreePdfCategory(p).toLowerCase();
                    return (
                      (p.title || '').toLowerCase().includes(q) ||
                      (p.subject || '').toLowerCase().includes(q) ||
                      cat.includes(q) ||
                      (p.shortDescription || '').toLowerCase().includes(q) ||
                      (p.chapters || []).some((c) => c.toLowerCase().includes(q))
                    );
                  }
                  return true;
                });

                if (freeList.length === 0) {
                  return (
                    <div className="bg-stone-50 border border-dashed border-stone-300 rounded-2xl p-8 text-center space-y-3">
                      <div className="w-12 h-12 bg-red-50 text-red-700 rounded-2xl flex items-center justify-center mx-auto">
                        <FileText className="w-6 h-6" />
                      </div>
                      <h3 className="text-sm font-bold text-stone-900">
                        {freeNoteSearch || freeNotesSubjectFilter !== 'all'
                          ? 'No free PDFs match this filter'
                          : 'No free PDFs added yet'}
                      </h3>
                      <p className="text-xs text-stone-500 max-w-md mx-auto">
                        Click "Upload Free PDF" to publish a study material. No thumbnail is needed — the card icon is generated automatically.
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenAddFreeNote}
                        className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-xs inline-flex items-center space-x-1.5 transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>Upload First Free PDF</span>
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="overflow-x-auto admin-table-scroll w-full">
                    <table className="w-full min-w-[780px] text-left text-xs">
                      <thead className="bg-stone-50/90 border-b border-stone-200 text-stone-500 text-[11px] font-bold">
                        <tr>
                          <th className="py-3 px-4">PDF Document</th>
                          <th className="py-3 px-4">Subject & Category</th>
                          <th className="py-3 px-4">File Info</th>
                          <th className="py-3 px-4">File Link</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {freeList.map((note) => {
                          const theme = resolveFreePdfSubjectTheme(note);
                          const cat = resolveFreePdfCategory(note);
                          const fType = detectPdfFileType(note);
                          const fSize = getFreePdfSizeDisplay(note);
                          const showImg = hasCustomThumbnail(note.coverImagePath);

                          return (
                          <tr key={note.id} className="hover:bg-stone-50/80 transition-colors">
                            <td className="py-3 px-4">
                              <div className="flex items-center space-x-3">
                                {showImg ? (
                                  <img
                                    src={note.coverImagePath}
                                    alt={note.title}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 object-cover rounded-xl border border-stone-200 shrink-0"
                                  />
                                ) : (
                                  <FreePdfDocumentIcon fileType={fType} theme={theme} size="sm" />
                                )}
                                <div className="max-w-xs space-y-0.5">
                                  <p className="font-bold text-stone-900 truncate" title={note.title}>
                                    {note.title}
                                  </p>
                                  <p className="text-[11px] text-stone-500 truncate">
                                    {note.shortDescription || note.chapters?.[0] || 'Free Study Material'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="space-y-0.5">
                                <span className={`font-bold text-xs block ${theme.labelText}`}>
                                  {theme.name}
                                </span>
                                <span className="text-[11px] text-stone-500 block">
                                  {cat}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-4 text-stone-600 text-[11px] tabular-nums">
                              <span className="font-bold text-stone-800">{fType}</span>
                              {fSize ? ` · ${fSize}` : note.pageCount ? ` · ${note.pageCount} pages` : ''}
                              <span className="block text-stone-400">
                                {note.classLevel} · {note.medium}
                              </span>
                            </td>

                            <td className="py-3 px-4">
                              {note.driveFileLink ? (
                                <a
                                  href={note.driveFileLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center space-x-1 text-[11px] font-semibold text-blue-700 hover:underline"
                                  title="Open PDF URL"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Open PDF</span>
                                </a>
                              ) : (
                                <span className="text-[11px] text-stone-400">No URL</span>
                              )}
                            </td>

                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => handleToggleFreeNotePublish(note)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                  note.published !== false
                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                }`}
                                title="Click to toggle live/draft status"
                              >
                                {note.published !== false ? 'Live' : 'Draft'}
                              </button>
                            </td>

                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditFreeNote(note)}
                                  className="p-2 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
                                  title="Edit Free PDF"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFreeNote(note.id, note.title)}
                                  className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-colors cursor-pointer"
                                  title="Delete Free PDF Record"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  </div>
                );
              })()}

              {/* Dedicated Free PDF Modal (Add & Edit) */}
              {freeNoteModalOpen && (() => {
                const previewTheme = resolveFreePdfSubjectTheme({
                  subject: freeNoteSubject,
                  title: freeNoteTitle,
                  pdfFileName: freeNoteFileName
                });
                const previewType = detectPdfFileType({
                  fileType: freeNoteFileType,
                  pdfFileName: freeNoteFileName,
                  driveFileLink: freeNoteDriveLink
                });
                const previewSize =
                  freeNoteFileSizeLabel.trim() ||
                  (freeNoteFileSizeBytes ? formatFileSize(freeNoteFileSizeBytes) : '');

                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-xs animate-in fade-in">
                  <div className="bg-white rounded-3xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl border border-stone-200 p-5 sm:p-7 space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                      <div>
                        <h3 className="font-extrabold text-stone-900 text-base sm:text-lg">
                          {editingFreeNote ? 'Edit Free PDF' : 'Upload Free PDF'}
                        </h3>
                        <p className="text-[11px] text-stone-500">
                          Thumbnail is optional — your PDF card icon is generated automatically.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFreeNoteModalOpen(false);
                          setEditingFreeNote(null);
                        }}
                        aria-label="Close modal"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Automatic Card Preview */}
                    <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80">
                      {hasCustomThumbnail(freeNoteCoverUrl) ? (
                        <img
                          src={freeNoteCoverUrl}
                          alt="Custom thumbnail preview"
                          referrerPolicy="no-referrer"
                          className="w-14 h-16 rounded-xl object-cover border border-stone-200 shrink-0"
                        />
                      ) : (
                        <FreePdfDocumentIcon fileType={previewType} theme={previewTheme} size="sm" />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-[11px] font-semibold">
                          <span className={previewTheme.labelText}>{previewTheme.name}</span>
                          <span className="text-stone-300 mx-1.5">·</span>
                          <span className="text-stone-600">{freeNoteCategory}</span>
                        </p>
                        <p className="text-xs font-bold text-stone-900 truncate">
                          {freeNoteTitle.trim() || 'Your PDF title preview'}
                        </p>
                        <p className="text-[11px] text-stone-500 tabular-nums">
                          {previewType}
                          {previewSize ? ` · ${previewSize}` : freeNotePageCount > 0 ? ` · ${freeNotePageCount} pages` : ''}
                          {!hasCustomThumbnail(freeNoteCoverUrl) && ' · Automatic icon'}
                        </p>
                      </div>
                    </div>

                    {freeNoteMessage && (() => {
                      const isErr = /required|failed|error|exceeds|blocked|could not/i.test(freeNoteMessage);
                      return (
                        <div
                          className={`p-3 border rounded-xl text-xs font-semibold flex items-start gap-2 ${
                            isErr
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          }`}
                        >
                          {isErr ? (
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          <span>{freeNoteMessage}</span>
                        </div>
                      );
                    })()}

                    <form onSubmit={handleSaveFreeNote} className="space-y-4 text-xs">
                      {/* PDF Title */}
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">
                          PDF Title <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={freeNoteTitle}
                          onChange={(e) => setFreeNoteTitle(e.target.value)}
                          placeholder="e.g. Acids, Bases and Salts - Complete Free Notes"
                          className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2.5 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                        />
                      </div>

                      {/* Description */}
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">
                          Description
                        </label>
                        <textarea
                          rows={2}
                          value={freeNoteDescription}
                          onChange={(e) => setFreeNoteDescription(e.target.value)}
                          placeholder="Short summary for students (e.g. Chapter-wise solved answers and important questions)."
                          className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600 resize-none"
                        />
                      </div>

                      {/* Subject & Category */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">
                            Subject <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={freeNoteSubject}
                            onChange={(e) => setFreeNoteSubject(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2.5 text-stone-900 font-semibold focus:outline-none focus:border-red-600 cursor-pointer"
                          >
                            <option value="Assamese">Assamese (অসমীয়া)</option>
                            <option value="English">English (ইংৰাজী)</option>
                            <option value="Science">Science (সাধাৰণ বিজ্ঞান)</option>
                            <option value="Social Science">Social Science (সমাজ বিজ্ঞান)</option>
                            <option value="Mathematics">Mathematics (গণিত)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-stone-700 font-bold mb-1">
                            Category <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={freeNoteCategory}
                            onChange={(e) => setFreeNoteCategory(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2.5 text-stone-900 font-semibold focus:outline-none focus:border-red-600 cursor-pointer"
                          >
                            {FREE_PDF_CATEGORY_OPTIONS.map((cat) => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* PDF Source: URL or Direct Upload */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-stone-700 font-bold">
                            PDF File URL / Upload <span className="text-red-600">*</span>
                          </label>
                          <div className="inline-flex bg-stone-100 p-0.5 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setFreeNoteInputMode('url')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                freeNoteInputMode === 'url'
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-500 hover:text-stone-800'
                              }`}
                            >
                              PDF / Drive URL
                            </button>
                            <button
                              type="button"
                              onClick={() => setFreeNoteInputMode('upload')}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                freeNoteInputMode === 'upload'
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-500 hover:text-stone-800'
                              }`}
                            >
                              Upload PDF File
                            </button>
                          </div>
                        </div>

                        {freeNoteInputMode === 'upload' ? (
                          <div className="space-y-2">
                            <label className="flex flex-col items-center justify-center gap-2 border border-dashed border-stone-300 hover:border-red-400 bg-stone-50 hover:bg-red-50/30 rounded-xl p-5 cursor-pointer transition-colors text-center">
                              <Upload className="w-5 h-5 text-red-700" />
                              <span className="font-bold text-stone-800">
                                {freeNoteUploading
                                  ? `Uploading... ${freeNoteUploadProgress}%`
                                  : freeNoteFileName
                                  ? `Selected: ${freeNoteFileName}`
                                  : 'Click to choose a PDF file (max 25 MB)'}
                              </span>
                              <span className="text-[11px] text-stone-500">
                                File type (PDF) and exact file size are detected automatically.
                              </span>
                              <input
                                type="file"
                                accept=".pdf,application/pdf"
                                onChange={handleFreeNoteFileSelected}
                                disabled={freeNoteUploading}
                                className="hidden"
                              />
                            </label>
                            {freeNoteUploading && (
                              <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-red-700 transition-all duration-150"
                                  style={{ width: `${freeNoteUploadProgress}%` }}
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                required
                                value={freeNoteDriveLink}
                                onChange={(e) => {
                                  setFreeNoteDriveLink(e.target.value);
                                  setFreeNoteFileType(detectPdfFileType({ driveFileLink: e.target.value, pdfFileName: freeNoteFileName }));
                                }}
                                placeholder="https://drive.google.com/file/d/... or direct .pdf URL"
                                className="flex-1 bg-stone-50 border border-stone-300 rounded-xl px-3 py-2.5 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600 font-mono text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={handleProbeFreeNoteUrlSize}
                                disabled={!freeNoteDriveLink.trim() || freeNoteProbingSize}
                                className="px-3 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 disabled:opacity-50 text-stone-700 font-bold text-[11px] whitespace-nowrap cursor-pointer shrink-0"
                              >
                                {freeNoteProbingSize ? 'Checking...' : 'Detect size'}
                              </button>
                            </div>
                            <p className="text-[10px] text-stone-400">
                              For Google Drive, set sharing permission to "Anyone with the link can view".
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Optional File Size, Class & Medium */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">
                            File Size (Auto / Optional)
                          </label>
                          <input
                            type="text"
                            value={freeNoteFileSizeLabel}
                            onChange={(e) => setFreeNoteFileSizeLabel(e.target.value)}
                            placeholder="e.g. 2.4 MB"
                            className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                          />
                        </div>

                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Class Level</label>
                          <select
                            value={freeNoteClass}
                            onChange={(e) => setFreeNoteClass(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 cursor-pointer"
                          >
                            <option value={getEffectiveExamTitle(settings)}>
                              {getEffectiveExamTitle(settings)}
                            </option>
                            {getEffectiveExamTitle(settings) !== 'HSLC 2027' && (
                              <option value="HSLC 2027">HSLC 2027</option>
                            )}
                            <option value="Class 10">Class 10</option>
                            <option value="Class 9">Class 9</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Medium</label>
                          <select
                            value={freeNoteMedium}
                            onChange={(e) => setFreeNoteMedium(e.target.value)}
                            className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 cursor-pointer"
                          >
                            <option value="Both Mediums">Both Mediums</option>
                            <option value="Assamese Medium">Assamese Medium</option>
                            <option value="English Medium">English Medium</option>
                          </select>
                        </div>
                      </div>

                      {/* Optional Thumbnail URL */}
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">
                          Thumbnail Image URL <span className="font-normal text-stone-400">(Optional)</span>
                        </label>
                        <input
                          type="url"
                          value={freeNoteCoverUrl}
                          onChange={(e) => setFreeNoteCoverUrl(e.target.value)}
                          placeholder="Leave empty to use the automatic PDF icon"
                          className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-mono text-[11px] focus:bg-white focus:outline-none focus:border-red-600"
                        />
                      </div>

                      {/* Active Status */}
                      <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-stone-900">Publish Immediately</span>
                          <p className="text-[10px] text-stone-500">
                            Visible instantly in the Free Study Materials section for students.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={freeNotePublished}
                          onChange={(e) => setFreeNotePublished(e.target.checked)}
                          className="w-4 h-4 accent-red-700 rounded cursor-pointer"
                        />
                      </div>

                      {/* Action buttons */}
                      <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFreeNoteModalOpen(false);
                            setEditingFreeNote(null);
                          }}
                          className="px-4 py-2.5 border border-stone-300 text-stone-700 font-bold rounded-xl hover:bg-stone-50 transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={freeNoteSaving || freeNoteUploading}
                          className="px-6 py-2.5 bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold rounded-xl shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                        >
                          {freeNoteSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>{editingFreeNote ? 'Save Changes' : 'Publish Free PDF'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
                );
              })()}
            </div>
          )}

          {/* TAB: PYQ PAPERS MANAGER (Year-Wise Locked Question Papers) */}
          {currentTab === 'pyq' && (
            <div className="space-y-6 animate-in fade-in">
              <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading PYQ manager...</div>}>
                <PyqManager
                  products={products}
                  onRefreshProducts={refreshProductsList}
                  onViewProduct={(p) => {
                    handleEditClick(p);
                    setCurrentTab('add-product');
                  }}
                />
              </Suspense>
            </div>
          )}

          {currentTab === 'orders' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in">
              {/* Header and Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                    Order Transactions & Verification Log
                  </h2>
                  <p className="text-xs text-stone-500">
                    Real-time Firestore synchronization of student payments, Razorpay IDs, and verification statuses.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative max-w-xs">
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search name, phone, order/pay ID..."
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                    />
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateStudentPage('orders')}
                    className="px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Student &amp; Manual Purchase</span>
                  </button>
                </div>
              </div>

              {/* Automatic Payment Policy Banner */}
              <div className="p-4 bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 text-white rounded-2xl border border-stone-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start md:items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-red-600/20 text-red-400 flex items-center justify-center shrink-0 border border-red-500/30">
                    <ShieldCheck className="w-5 h-5 text-red-400" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-sm text-stone-100">Automatic Payment Policy Engine</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Daily Automation Active
                      </span>
                    </div>
                    <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                      <strong className="text-white">Pending → Failed after 24 hours:</strong> Live status is verified with Razorpay before marking Failed. Verified payments are never marked Failed.<br />
                      <strong className="text-white">30-Day Cleanup:</strong> Failed entries are cleared from active lists and preserved permanently in the financial audit archive.
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReconcileOrders(false)}
                    disabled={reconcilingOrders}
                    className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-stone-700 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-xs"
                    title="Execute live Razorpay status verification for pending orders and 30-day failed archival"
                  >
                    {reconcilingOrders ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{reconcilingOrders ? 'Syncing...' : 'Run Policy Sync'}</span>
                  </button>
                </div>
              </div>

              {/* View Switcher: Active Orders vs Audit Archive */}
              <div className="flex items-center space-x-2 border-b border-stone-200 pb-2">
                <button
                  type="button"
                  onClick={() => setOrderViewMode('active')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    orderViewMode === 'active'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  Active Orders ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderViewMode('archived');
                    loadArchivedOrders();
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer ${
                    orderViewMode === 'archived'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Audit Archive / Cleared Failed ({archivedOrders.length})</span>
                </button>
              </div>

              {reconcileMessage && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between text-xs text-emerald-800 animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{reconcileMessage}</span>
                  </div>
                  <button
                    onClick={() => setReconcileMessage(null)}
                    className="text-emerald-700 hover:text-emerald-900 font-bold ml-2 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Success Notification for Manual Approval */}
              {approvalSuccessMessage && (
                <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-2xl flex items-center justify-between text-xs text-emerald-900 animate-in fade-in shadow-xs">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-emerald-950">Manual Payment Approval Successful</span>
                      <p className="text-[11px] text-emerald-800">{approvalSuccessMessage}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setApprovalSuccessMessage(null)}
                    className="text-emerald-700 hover:text-emerald-950 font-bold ml-2 cursor-pointer text-sm"
                  >
                    ✕
                  </button>
                </div>
              )}

              {orderViewMode === 'active' ? (
                <>
                  {/* 4 Key Order Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-stone-400">
                    <span>Total Sales</span>
                    <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <p className="text-xl font-black text-emerald-700">₹{totalRevenue.toLocaleString()}</p>
                  <p className="text-[10px] text-stone-500 font-medium">All verified transactions</p>
                </div>

                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-stone-400">
                    <span>Successful Payments</span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <p className="text-xl font-black text-stone-900">{verifiedPaidOrders.length}</p>
                  <p className="text-[10px] text-emerald-700 font-medium">
                    {gatewayPaidOrders.length} gateway • {manuallyApprovedOrders.length} manual
                  </p>
                </div>

                <div
                  onClick={() => setOrderStatusFilter('pending')}
                  className="bg-stone-50 hover:bg-amber-50/50 transition-colors p-3.5 rounded-2xl border border-stone-200 space-y-1 cursor-pointer"
                  title="Click to view all pending approval orders"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-stone-400">
                    <span>Pending Payments</span>
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <p className="text-xl font-black text-amber-700">{pendingOrders.length}</p>
                  <p className="text-[10px] text-amber-600 font-medium font-semibold">
                    {pendingOrders.length > 0 ? '⚡ Needs Admin Review' : 'All clear'}
                  </p>
                </div>

                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase text-stone-400">
                    <span>Failed / Refunded</span>
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                  </div>
                  <p className="text-xl font-black text-rose-700">{failedOrders.length + refundedOrders.length}</p>
                  <p className="text-[10px] text-stone-500 font-medium">
                    {failedOrders.length} failed • {refundedOrders.length} refunded
                  </p>
                </div>
              </div>

              {/* Order Filters Bar (Year, Month, Status, Revenue Summary) */}
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-stone-700 flex items-center space-x-1">
                    <Filter className="w-3.5 h-3.5 text-stone-400" />
                    <span>Filter:</span>
                  </span>

                  {/* Year Filter */}
                  <select
                    value={orderYearFilter}
                    onChange={(e) => setOrderYearFilter(e.target.value)}
                    className="bg-white border border-stone-200 text-stone-800 rounded-xl px-2.5 py-1.5 font-semibold focus:outline-none focus:border-red-600 cursor-pointer shadow-2xs"
                  >
                    <option value="all">All Years</option>
                    {availableYears.map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Year {yr}
                      </option>
                    ))}
                  </select>

                  {/* Month Filter */}
                  <select
                    value={orderMonthFilter}
                    onChange={(e) => setOrderMonthFilter(e.target.value)}
                    className="bg-white border border-stone-200 text-stone-800 rounded-xl px-2.5 py-1.5 font-semibold focus:outline-none focus:border-red-600 cursor-pointer shadow-2xs"
                  >
                    <option value="all">All Months</option>
                    {monthNames.map((mName, idx) => (
                      <option key={mName} value={String(idx)}>
                        {mName}
                      </option>
                    ))}
                  </select>

                  {/* 6-Status Filter (All, Pending, Paid, Manually Approved, Failed, Refunded) */}
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="bg-white border border-stone-200 text-stone-800 rounded-xl px-2.5 py-1.5 font-semibold focus:outline-none focus:border-red-600 cursor-pointer shadow-2xs"
                  >
                    <option value="all">All Statuses ({orders.length})</option>
                    <option value="pending">Pending Approval ({pendingOrders.length})</option>
                    <option value="paid">Paid via Gateway ({gatewayPaidOrders.length})</option>
                    <option value="manually_approved">Manually Approved ({manuallyApprovedOrders.length})</option>
                    <option value="failed">Failed ({failedOrders.length})</option>
                    <option value="refunded">Refunded ({refundedOrders.length})</option>
                  </select>

                  {(orderYearFilter !== 'all' || orderMonthFilter !== 'all' || orderStatusFilter !== 'all' || orderSearch) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOrderYearFilter('all');
                        setOrderMonthFilter('all');
                        setOrderStatusFilter('all');
                        setOrderSearch('');
                      }}
                      className="text-red-700 hover:text-red-800 font-bold px-2 py-1 text-[11px] underline cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>

                {/* Filtered Revenue Metric */}
                <div className="flex items-center space-x-3 text-xs">
                  <span className="text-stone-500">
                    Showing <strong className="text-stone-900">{filteredOrdersList.length}</strong> of {orders.length} orders
                  </span>
                  <div className="h-4 w-px bg-stone-300"></div>
                  <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-xl font-bold flex items-center space-x-1.5">
                    <span>Period Revenue:</span>
                    <strong className="text-emerald-900">₹{filteredOrdersRevenue.toLocaleString()}</strong>
                  </span>
                </div>
              </div>

              {/* Quick Alert: Pending Payments Awaiting Approval */}
              {pendingOrders.length > 0 && orderStatusFilter !== 'pending' && (
                <div className="p-4 bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 text-white rounded-2xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-white/20 text-white flex items-center justify-center font-bold shrink-0">
                      <Clock className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-sm sm:text-base">
                        {pendingOrders.length} Pending Payment{pendingOrders.length > 1 ? 's' : ''} Awaiting Approval
                      </h3>
                      <p className="text-xs text-amber-100">
                        Click "Approve Payment" on any pending order to instantly unlock student notes.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOrderStatusFilter('pending')}
                    className="px-4 py-2 bg-white text-amber-950 hover:bg-amber-50 font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer shrink-0"
                  >
                    View Pending Orders ({pendingOrders.length}) →
                  </button>
                </div>
              )}

              {/* 1. MOBILE & TABLET RESPONSIVE CARDS VIEW (Visible on mobile & tablet: block lg:hidden) */}
              <div className="block lg:hidden space-y-3.5">
                {filteredOrdersList.length === 0 ? (
                  <div className="bg-stone-50 border-2 border-dashed border-stone-200 rounded-3xl p-8 text-center space-y-2">
                    <ShoppingBag className="w-8 h-8 text-stone-300 mx-auto" />
                    <p className="font-semibold text-stone-700 text-sm">No orders match this filter</p>
                    <p className="text-xs text-stone-400">Try adjusting your status or search query.</p>
                  </div>
                ) : (
                  filteredOrdersList.map((o) => (
                    <div
                      key={o.id}
                      className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-xs hover:border-stone-300 transition-all"
                    >
                      {/* Top Row: Order ID, Date, Status */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center space-x-1.5 font-mono">
                            <span className="font-bold text-stone-900 text-xs sm:text-sm">{o.id}</span>
                            <button
                              type="button"
                              onClick={() => navigator.clipboard.writeText(o.id)}
                              title="Copy Order ID"
                              className="text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-[10px] text-stone-400">
                            {formatSafeDate(o.createdAt, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }, 'Recent', true)}
                          </p>
                        </div>

                        {/* Status Badge */}
                        <div>
                          {o.status === 'manually_approved' ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs">
                              <ShieldCheck className="w-3 h-3 text-emerald-700" />
                              <span>Manually Approved</span>
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                o.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : o.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300 animate-pulse'
                                  : o.status === 'refunded'
                                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                  : 'bg-rose-100 text-rose-800 border border-rose-200'
                              }`}
                            >
                              {o.status === 'paid' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                              {o.status === 'pending' && <Clock className="w-3 h-3 text-amber-600" />}
                              {o.status === 'failed' && <AlertCircle className="w-3 h-3 text-rose-600" />}
                              <span>{o.status === 'pending' ? 'Pending Approval' : o.status}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Product Snapshot & Amount Paid */}
                      <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">Product / Notes</p>
                          <p className="font-bold text-stone-900 text-xs sm:text-sm truncate">
                            {o.productTitleSnapshot || 'Educational Notes'}
                          </p>
                          <p className="text-[10px] text-stone-400 font-mono">ID: {o.productId}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider block">Price</span>
                          <span className="text-base sm:text-lg font-black text-emerald-700">
                            ₹{((o.amountPaise || 0) / 100).toFixed(0)}
                          </span>
                        </div>
                      </div>

                      {/* Student & Contact Info */}
                      <div className="space-y-1 text-xs text-stone-600 bg-stone-50/50 p-2.5 rounded-xl border border-stone-100">
                        <div className="flex items-center justify-between">
                          <span className="text-stone-400 text-[11px]">Student:</span>
                          <strong className="text-stone-900 font-semibold">{o.studentName || 'Student'}</strong>
                        </div>
                        {o.studentPhone && (
                          <div className="flex items-center justify-between">
                            <span className="text-stone-400 text-[11px]">Phone:</span>
                            <a
                              href={`tel:${o.studentPhone}`}
                              className="text-blue-700 font-mono font-bold hover:underline"
                            >
                              📱 +91 {o.studentPhone}
                            </a>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="text-stone-400 text-[11px]">Email:</span>
                          <span className="text-stone-700 truncate max-w-[200px] text-[11px]">{o.studentEmail}</span>
                        </div>
                        {o.razorpayPaymentId && (
                          <div className="flex items-center justify-between font-mono text-[10px] text-emerald-800 pt-1 border-t border-stone-200">
                            <span>Payment ID:</span>
                            <span className="font-bold truncate max-w-[170px]">{o.razorpayPaymentId}</span>
                          </div>
                        )}
                      </div>

                      {/* Manual Approval Details (if already approved) */}
                      {o.status === 'manually_approved' && (
                        <div className="bg-emerald-50/80 p-2.5 rounded-xl border border-emerald-200 text-[11px] space-y-0.5">
                          <p className="font-bold text-emerald-950 flex items-center space-x-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>Approved By: {o.approvedByAdminEmail || 'Admin'}</span>
                          </p>
                          {o.approvedAt && (
                            <p className="text-[10px] text-stone-500 font-mono">
                              {formatSafeDate(o.approvedAt, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }, 'N/A', true)}
                            </p>
                          )}
                          {o.approvalRemark && (
                            <p className="text-[10px] text-stone-700 italic">"{o.approvalRemark}"</p>
                          )}
                        </div>
                      )}

                      {/* PRIMARY ACTION BUTTONS: Highly visible and prominent for Mobile & Tablet */}
                      <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-2">
                        {o.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenApproveModal(o)}
                              className="flex-1 py-3 px-4 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl text-xs sm:text-sm font-black shadow-md flex items-center justify-center space-x-2 transition-all cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                              <span>Approve Payment (मैन्युअल अप्रूव करें)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(o.id, 'failed')}
                              className="py-3 px-3 bg-stone-100 hover:bg-rose-100 hover:text-rose-800 text-stone-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                              Mark Failed
                            </button>
                          </>
                        )}

                        {o.status === 'manually_approved' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setApprovalAuditOrder(o)}
                              className="flex-1 py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                              <span>View Audit Record</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(o.id, 'refunded')}
                              className="py-2.5 px-3 bg-stone-100 hover:bg-purple-100 hover:text-purple-800 text-stone-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                              Refund
                            </button>
                          </>
                        )}

                        {o.status === 'paid' && (
                          <>
                            <span className="text-xs text-emerald-700 font-bold bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                              ✓ Paid & Delivered
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(o.id, 'refunded')}
                              className="ml-auto py-2 px-3 bg-stone-100 hover:bg-purple-100 hover:text-purple-800 text-stone-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                              Refund
                            </button>
                          </>
                        )}

                        {o.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => handleOpenApproveModal(o)}
                            className="w-full py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>Approve Payment (Re-Verify)</span>
                          </button>
                        )}

                        {o.status === 'refunded' && (
                          <span className="text-xs text-stone-400 italic">Refunded</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* 2. DESKTOP RESPONSIVE TABLE VIEW (Visible on desktop: hidden lg:block with scrollable container) */}
              <div className="hidden lg:block border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto admin-table-scroll w-full">
                  <table className="w-full min-w-[980px] text-left text-xs">
                    <thead className="bg-stone-50/90 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                      <tr>
                        <th className="py-3 px-4 w-48">Order & Payment IDs</th>
                        <th className="py-3 px-4 w-48">Student & Contact</th>
                        <th className="py-3 px-4 w-56">Product Snapshot</th>
                        <th className="py-3 px-4 w-24">Amount</th>
                        <th className="py-3 px-4 w-44">Status</th>
                        <th className="py-3 px-4 w-28">Date</th>
                        <th className="py-3 px-4 text-right w-48">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredOrdersList.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-stone-500">
                            <ShoppingBag className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                            <p className="font-semibold text-stone-700">No orders match this filter</p>
                            <p className="text-[11px] text-stone-400">Try adjusting the status, year, or search query.</p>
                          </td>
                        </tr>
                      ) : (
                        filteredOrdersList.map((o) => (
                          <tr key={o.id} className="hover:bg-red-50/25 transition-colors">
                            <td className="py-3 px-4 font-mono">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-bold text-stone-900">{o.id}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(o.id);
                                  }}
                                  title="Copy Order ID"
                                  className="text-stone-400 hover:text-stone-700 p-0.5 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                              {o.razorpayPaymentId && (
                                <div className="flex items-center space-x-1 text-[10px] text-emerald-700 font-semibold mt-0.5">
                                  <span className="truncate max-w-[140px]" title={o.razorpayPaymentId}>
                                    💳 {o.razorpayPaymentId}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => navigator.clipboard.writeText(o.razorpayPaymentId || '')}
                                    title="Copy Razorpay Payment ID"
                                    className="text-stone-400 hover:text-stone-700 cursor-pointer"
                                  >
                                    <Copy className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              )}
                              {o.razorpayOrderId && (
                                <p className="text-[9px] text-stone-400 truncate max-w-[140px]" title={o.razorpayOrderId}>
                                  RZP Ord: {o.razorpayOrderId}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-bold text-stone-900">{o.studentName || 'Student'}</p>
                              {o.studentPhone && (
                                <p className="text-[11px] text-stone-600 font-mono">📱 +91 {o.studentPhone}</p>
                              )}
                              <p className="text-[10px] text-stone-400">{o.studentEmail}</p>
                            </td>
                            <td className="py-3 px-4 max-w-[200px]">
                              <p className="font-medium text-stone-800 truncate" title={o.productTitleSnapshot}>
                                {o.productTitleSnapshot || 'Educational Notes'}
                              </p>
                              <p className="text-[10px] text-stone-400 font-mono">ID: {o.productId}</p>
                            </td>
                            <td className="py-3 px-4 font-bold text-stone-900">
                              ₹{((o.amountPaise || 0) / 100).toFixed(0)}
                            </td>
                            <td className="py-3 px-4">
                              {o.status === 'manually_approved' ? (
                                <div>
                                  <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-2xs">
                                    <ShieldCheck className="w-3 h-3 text-emerald-700" />
                                    <span>Manually Approved</span>
                                  </span>
                                  <div className="mt-1 space-y-0.5 text-[10px]">
                                    <p className="text-emerald-900 font-semibold truncate max-w-[170px]" title={o.approvedByAdminEmail || 'Admin'}>
                                      By: {o.approvedByAdminEmail || 'Admin'}
                                    </p>
                                    {o.approvedAt && (
                                      <p className="text-stone-400 font-mono text-[9px]">
                                        {formatSafeDate(o.approvedAt, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }, 'N/A', true)}
                                      </p>
                                    )}
                                    {o.approvalRemark && (
                                      <p className="text-stone-600 italic line-clamp-1 max-w-[170px]" title={o.approvalRemark}>
                                        "{o.approvalRemark}"
                                      </p>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <span
                                  className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                    o.status === 'paid'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : o.status === 'pending'
                                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                      : o.status === 'refunded'
                                      ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                      : 'bg-rose-100 text-rose-800 border border-rose-200'
                                  }`}
                                >
                                  {o.status === 'paid' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                  {o.status === 'pending' && <Clock className="w-3 h-3 text-amber-600" />}
                                  {o.status === 'failed' && <AlertCircle className="w-3 h-3 text-rose-600" />}
                                  <span>{o.status === 'pending' ? 'Pending Approval' : o.status}</span>
                                </span>
                              )}
                              {o.status === 'failed' && (
                                <div className="mt-1">
                                  {o.failureReason && (
                                    <p className="text-[10px] text-rose-600 font-sans line-clamp-2 max-w-[170px]" title={o.failureReason}>
                                      {o.failureReason}
                                    </p>
                                  )}
                                  {o.failedAt && (
                                    <p className="text-[9px] text-stone-400 font-mono">
                                      Failed: {formatSafeDate(o.failedAt, undefined, 'N/A')}
                                    </p>
                                  )}
                                </div>
                              )}
                              {o.lastVerifiedWithRazorpayAt && (
                                <p className="text-[9px] text-stone-400 font-mono mt-0.5" title={`Checked Razorpay at ${o.lastVerifiedWithRazorpayAt}`}>
                                  Razorpay: {o.razorpayStatusSnapshot || 'checked'}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-stone-500 text-[11px]">
                              <p>{formatSafeDate(o.createdAt, undefined, 'Recent')}</p>
                              <p className="text-[10px] text-stone-400">
                                {formatSafeDate(o.createdAt, { hour: '2-digit', minute: '2-digit' }, '', true)}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end space-x-1.5">
                                {o.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenApproveModal(o)}
                                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-lg text-xs font-black shadow-xs flex items-center space-x-1.5 transition-all cursor-pointer"
                                      title="Manually verify & approve payment, grant instant student note access"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-200" />
                                      <span>Approve Payment</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateOrderStatus(o.id, 'failed')}
                                      className="px-2.5 py-1.5 bg-stone-100 hover:bg-rose-100 hover:text-rose-800 text-stone-600 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer"
                                      title="Mark order as Failed"
                                    >
                                      Mark Failed
                                    </button>
                                  </>
                                )}
                                {o.status === 'manually_approved' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setApprovalAuditOrder(o)}
                                      className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-[10px] font-bold transition-colors cursor-pointer flex items-center space-x-1"
                                      title="View manual approval audit log & details"
                                    >
                                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                      <span>Audit Info</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateOrderStatus(o.id, 'refunded')}
                                      className="px-2.5 py-1.5 bg-stone-100 hover:bg-purple-100 hover:text-purple-800 text-stone-600 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                                      title="Mark order as Refunded"
                                    >
                                      Refund
                                    </button>
                                  </>
                                )}
                                {o.status === 'paid' && (
                                  <>
                                    <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                                      Delivered
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateOrderStatus(o.id, 'refunded')}
                                      className="px-2.5 py-1.5 bg-stone-100 hover:bg-purple-100 hover:text-purple-800 text-stone-600 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                                      title="Mark order as Refunded"
                                    >
                                      Refund
                                    </button>
                                  </>
                                )}
                                {o.status === 'failed' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenApproveModal(o)}
                                    className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-colors cursor-pointer"
                                    title="Student paid successfully but status marked failed? Click to manually approve and grant access"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Approve Payment</span>
                                  </button>
                                )}
                                {o.status === 'refunded' && (
                                  <span className="text-[10px] text-stone-400 italic">Refunded</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
                /* ARCHIVED ORDERS AUDIT VIEW */
                <div className="space-y-4 animate-in fade-in">
                  <div className="p-4 bg-amber-50/80 border border-amber-200/90 rounded-2xl text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-start space-x-2.5">
                      <Archive className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-amber-900 text-sm">Financial Audit Archive — Preserved Historical Records</p>
                        <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                          Failed transaction records cleared from active listings after exceeding the 30-day threshold from their server-side <code>failedAt</code> timestamp.
                          All original student details, transaction IDs, timestamps, and failure causes are permanently retained here for financial audit and compliance.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={loadArchivedOrders}
                      disabled={loadingArchivedOrders}
                      className="px-3.5 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs shrink-0 flex items-center space-x-1.5 cursor-pointer shadow-xs"
                    >
                      {loadingArchivedOrders ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                      <span>Refresh Archive</span>
                    </button>
                  </div>

                  <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="overflow-x-auto admin-table-scroll w-full">
                    <table className="w-full min-w-[820px] text-left text-xs">
                      <thead className="bg-stone-50/90 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Archived Order ID</th>
                          <th className="py-3 px-4">Student & Contact</th>
                          <th className="py-3 px-4">Product Snapshot</th>
                          <th className="py-3 px-4">Amount</th>
                          <th className="py-3 px-4">Failed Details</th>
                          <th className="py-3 px-4">Archived At</th>
                          <th className="py-3 px-4 text-right">Audit Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {loadingArchivedOrders ? (
                          <tr>
                            <td colSpan={7} className="py-12 text-center text-stone-500">
                              <Loader2 className="w-6 h-6 animate-spin text-stone-400 mx-auto mb-2" />
                              <p className="text-xs">Loading archived audit records from Firestore...</p>
                            </td>
                          </tr>
                        ) : archivedOrders.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-12 text-center text-stone-500">
                              <Archive className="w-8 h-8 text-stone-300 mx-auto mb-2" />
                              <p className="font-semibold text-stone-700">No archived failed records</p>
                              <p className="text-[11px] text-stone-400">Failed orders older than 30 days will be preserved and cataloged here automatically.</p>
                            </td>
                          </tr>
                        ) : (
                          archivedOrders.map((ao) => (
                            <tr key={ao.id} className="hover:bg-stone-50/60 transition-colors">
                              <td className="py-3 px-4 font-mono">
                                <span className="font-bold text-stone-900">{ao.id}</span>
                                {ao.razorpayOrderId && (
                                  <p className="text-[10px] text-stone-500 truncate max-w-[140px]">
                                    RZP: {ao.razorpayOrderId}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-bold text-stone-800">{ao.studentName || 'Student'}</p>
                                <p className="text-[10px] text-stone-500 font-mono">{ao.studentPhone || 'No Phone'}</p>
                              </td>
                              <td className="py-3 px-4 max-w-[180px]">
                                <p className="font-medium text-stone-800 truncate">{ao.productTitleSnapshot || 'Educational Notes'}</p>
                              </td>
                              <td className="py-3 px-4 font-bold text-stone-700">
                                ₹{((ao.amountPaise || 0) / 100).toFixed(0)}
                              </td>
                              <td className="py-3 px-4">
                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                  Failed
                                </span>
                                {ao.failureReason && (
                                  <p className="text-[10px] text-rose-600 mt-1 max-w-[160px] truncate" title={ao.failureReason}>
                                    {ao.failureReason}
                                  </p>
                                )}
                                {ao.failedAt && (
                                  <p className="text-[9px] text-stone-400 font-mono mt-0.5">
                                    {formatSafeDate(ao.failedAt, undefined, 'N/A')}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 text-stone-500 text-[11px]">
                                <p>{formatSafeDate(ao.archivedAt, undefined, '30-day policy')}</p>
                                <p className="text-[10px] text-stone-400">{ao.archiveReason || 'Cleared after 30 days'}</p>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                                  Audit Preserved
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: ADVANCED USER DIRECTORY & MANAGEMENT */}
          {currentTab === 'students' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading students directory...</div>}>
              <UserDirectoryManager
                key={studentsRefreshKey}
                sessions={sessions}
                onRefreshAll={loadAllAdminData}
                onOpenCreateStudent={() => openCreateStudentPage('students')}
              />
            </Suspense>
          )}

          {/* TAB: CREATE STUDENT ACCOUNT & MANUAL PURCHASE (FULL PAGE) */}
          {currentTab === 'create-student' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading student creation page...</div>}>
              <AdminCreateStudentPurchaseModal
                variant="page"
                isOpen={true}
                onClose={() => {
                  setCurrentTab(createStudentReturnTab === 'create-student' ? 'students' : createStudentReturnTab);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                products={products}
                adminEmail={user?.email || 'muktar9085mkr@gmail.com'}
                actorUid={user?.uid}
                actorName={user?.displayName || 'Super Admin'}
                actorRole="super_admin"
                onComplete={() => {
                  loadAllAdminData();
                  setStudentsRefreshKey((k) => k + 1);
                }}
              />
            </Suspense>
          )}

          {/* TAB: STAFF MANAGEMENT (SUPER ADMIN ONLY) */}
          {currentTab === 'staff-management' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading staff management...</div>}>
              <StaffManagementManager
                orders={orders}
                superAdminUid={user?.uid || ''}
                superAdminEmail={user?.email || 'muktar9085mkr@gmail.com'}
              />
            </Suspense>
          )}

          {/* TAB: LEGACY REGISTERED STUDENTS ROSTER */}
          {false && currentTab === 'students' && (
            <div className="space-y-6 animate-in fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                    Registered Students Database
                  </h2>
                  <p className="text-xs text-stone-500">
                    Official student accounts with validated Indian mobile contacts.
                  </p>
                </div>

                <div className="relative max-w-xs">
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search by student name or phone..."
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-red-600"
                  />
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
                </div>
              </div>

              <div className="border border-stone-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="py-3 px-4">Student Name</th>
                      <th className="py-3 px-4">Mobile Number</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Joined Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {students
                      .filter((s) =>
                        s.displayName?.toLowerCase().includes(studentSearch.toLowerCase()) ||
                        s.phoneNumber?.includes(studentSearch) ||
                        s.email?.toLowerCase().includes(studentSearch.toLowerCase())
                      )
                      .map((s) => (
                        <tr key={s.uid} className="hover:bg-stone-50/50">
                          <td className="py-3 px-4 font-bold text-stone-900">
                            {s.displayName || 'Student'}
                          </td>
                          <td className="py-3 px-4 font-mono font-medium text-stone-700">
                            {s.phoneNumber ? `+91 ${s.phoneNumber}` : '—'}
                          </td>
                          <td className="py-3 px-4 text-stone-600">{s.email}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                s.role === 'admin'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-stone-100 text-stone-700'
                              }`}
                            >
                              {s.role || 'student'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-stone-500 text-[11px]">
                            {formatSafeDate(s.createdAt, undefined, 'Active')}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: BANNER MANAGEMENT */}
          {currentTab === 'banner' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-2xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                  Promotional Banner Management
                </h2>
                <p className="text-xs text-stone-500">
                  Updates immediately appear on the student homepage without rebuilding or redeploying the app.
                </p>
              </div>

              <form onSubmit={handleSaveBanner} className="space-y-4 text-xs">
                <label className="flex items-center space-x-2 cursor-pointer bg-stone-50 p-3 rounded-xl border border-stone-200">
                  <input
                    type="checkbox"
                    checked={bannerEnabled}
                    onChange={(e) => setBannerEnabled(e.target.checked)}
                    className="w-4 h-4 text-red-600 rounded"
                  />
                  <span className="font-bold text-stone-900">
                    Enable Promotional Banner on Homepage
                  </span>
                </label>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Badge Tag</label>
                  <input
                    type="text"
                    value={bannerBadge}
                    onChange={(e) => setBannerBadge(e.target.value)}
                    placeholder="e.g. HSLC 2027 Admission & Notes Open"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Banner Title</label>
                  <input
                    type="text"
                    required
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    placeholder="e.g. HSLC 2027 Special Preparation Notes"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Banner Subtitle</label>
                  <textarea
                    rows={2}
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    placeholder="High-scoring Chapter-wise Notes & Solved Papers in Assamese and English Mediums."
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl p-3 text-stone-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-700 font-semibold mb-1">Call to Action Button Text</label>
                  <input
                    type="text"
                    value={bannerCta}
                    onChange={(e) => setBannerCta(e.target.value)}
                    placeholder="Explore Notes"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={bannerSaving}
                  className="py-2.5 px-6 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-sm cursor-pointer"
                >
                  {bannerSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save & Publish Banner</span>
                </button>
              </form>

              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-red-900">Looking for the Days Left Counter?</p>
                  <p className="text-[11px] text-red-700">
                    Edit the homepage Days Left number or target exam date directly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentTab('countdown')}
                  className="px-3 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Edit Days Left →
                </button>
              </div>
            </div>
          )}

          {/* TAB: DAYS LEFT COUNTDOWN MANAGEMENT */}
          {currentTab === 'countdown' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-2xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                  <Clock className="w-5 h-5 text-red-600" />
                  <span>Days Left Counter Settings</span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Edit the &quot;Days Left&quot; value displayed on the student homepage statistics card. Changes update in real time.
                </p>
              </div>

              {countdownMessage && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold">{countdownMessage}</span>
                </div>
              )}

              {/* Live Student Card Preview */}
              <div className="bg-stone-50 p-5 rounded-3xl border border-stone-200 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Live Student Homepage Preview
                  </span>
                  <p className="text-xs text-stone-600">
                    {countdownMode === 'manual'
                      ? 'Manual Days Mode: Displays the exact number of days you enter.'
                      : `Auto Date Mode: Calculates days remaining until ${countdownTargetDate || DEFAULT_COUNTDOWN_TARGET_DATE}.`}
                  </p>
                </div>
                <div className="bg-white rounded-2xl p-3 border border-stone-200 shadow-xs text-center flex flex-col items-center justify-center min-w-[84px] min-h-[76px] shrink-0">
                  <div className="w-6 h-6 rounded-lg bg-red-50 text-red-700 flex items-center justify-center mb-1">
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-sm font-black text-stone-900 leading-tight">
                    {computeEffectiveDaysLeft({
                      mode: countdownMode,
                      daysLeft: countdownDaysLeft,
                      targetDate: countdownTargetDate,
                      label: countdownLabel
                    })}
                    d
                  </span>
                  <span className="text-[10px] font-semibold text-stone-500 tracking-tight leading-tight">
                    {countdownLabel.trim() || 'Days Left'}
                  </span>
                </div>
              </div>

              <form onSubmit={handleSaveCountdown} className="bg-white p-5 rounded-3xl border border-stone-200 space-y-5 text-xs">
                {/* Mode Selector */}
                <div className="space-y-2">
                  <label className="block text-stone-800 font-bold">
                    Countdown Mode
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCountdownMode('manual')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        countdownMode === 'manual'
                          ? 'bg-red-50 border-red-600 text-red-900 ring-1 ring-red-600'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <p className="font-bold text-xs">Manual Editable Days</p>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Directly set the exact number of days (e.g. 95d)
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCountdownMode('auto')}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        countdownMode === 'auto'
                          ? 'bg-red-50 border-red-600 text-red-900 ring-1 ring-red-600'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <p className="font-bold text-xs">Auto Countdown by Date</p>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Automatically counts down daily to an exam date
                      </p>
                    </button>
                  </div>
                </div>

                {/* Manual Days Input */}
                {countdownMode === 'manual' ? (
                  <div className="space-y-2.5">
                    <label htmlFor="countdownDaysInput" className="block text-stone-800 font-bold">
                      Days Left (Editable Number)
                    </label>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => setCountdownDaysLeft((d) => Math.max(0, (Number(d) || 0) - 1))}
                        className="px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 font-black text-stone-800 cursor-pointer"
                        aria-label="Decrease days by 1"
                      >
                        -1
                      </button>
                      <input
                        id="countdownDaysInput"
                        type="number"
                        min={0}
                        max={3650}
                        required
                        value={countdownDaysLeft}
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                          setCountdownDaysLeft(Number.isNaN(val) ? 0 : Math.max(0, Math.min(3650, val)));
                        }}
                        className="w-32 text-center bg-stone-50 border border-stone-300 rounded-xl px-3 py-2.5 text-base font-black text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                      />
                      <button
                        type="button"
                        onClick={() => setCountdownDaysLeft((d) => Math.min(3650, (Number(d) || 0) + 1))}
                        className="px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-300 font-black text-stone-800 cursor-pointer"
                        aria-label="Increase days by 1"
                      >
                        +1
                      </button>
                      <span className="text-stone-500 font-semibold">days</span>
                    </div>

                    {/* Quick Preset Buttons */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[11px] text-stone-500 self-center mr-1">Quick set:</span>
                      {[15, 30, 45, 60, 90, 120, 180].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCountdownDaysLeft(preset)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                            countdownDaysLeft === preset
                              ? 'bg-red-700 text-white border-red-700'
                              : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {preset}d
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="countdownTargetDateInput" className="block text-stone-800 font-bold">
                      Target Exam Date
                    </label>
                    <input
                      id="countdownTargetDateInput"
                      type="date"
                      required
                      value={countdownTargetDate}
                      onChange={(e) => setCountdownTargetDate(e.target.value)}
                      className="w-full sm:w-64 bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2.5 text-stone-900 font-bold focus:bg-white focus:outline-none focus:border-red-600"
                    />
                    <p className="text-[11px] text-stone-500">
                      Days remaining until this date will automatically update every day.
                    </p>
                  </div>
                )}

                {/* Editable Card Label */}
                <div className="space-y-1.5 pt-2 border-t border-stone-100">
                  <label htmlFor="countdownLabelInput" className="block text-stone-800 font-bold">
                    Card Label Text
                  </label>
                  <input
                    id="countdownLabelInput"
                    type="text"
                    maxLength={30}
                    value={countdownLabel}
                    onChange={(e) => setCountdownLabel(e.target.value)}
                    placeholder="Days Left"
                    className="w-full sm:w-72 bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2 text-stone-900 font-semibold focus:bg-white focus:outline-none focus:border-red-600"
                  />
                  <p className="text-[11px] text-stone-500">
                    Label displayed below the number (default: Days Left).
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={countdownSaving}
                    className="py-2.5 px-6 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-sm cursor-pointer"
                  >
                    {countdownSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{countdownSaving ? 'Saving...' : 'Save Days Left Setting'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB: EXAM YEAR & WEBSITE THEME SETTINGS */}
          {currentTab === 'exam-theme' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-3xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                  <Palette className="w-5 h-5 text-red-700" />
                  <span>Board Exam Year & Website Theme</span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Switch the entire website to any upcoming board exam batch (e.g. 2027, 2028, 2029, 2030) and pick a website color theme. Changes go live instantly for all students.
                </p>
              </div>

              {examThemeMessage && (
                <div
                  className={`p-3.5 border rounded-2xl text-xs flex items-center space-x-2 ${
                    examThemeMessage.type === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {examThemeMessage.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span className="font-semibold">{examThemeMessage.text}</span>
                </div>
              )}

              {/* Live Preview Bar */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Active Storefront Batch & Theme Preview
                  </span>
                  <div className="flex items-center space-x-2">
                    <span
                      className="text-white text-xs font-extrabold px-2.5 py-1 rounded-md"
                      style={{ backgroundColor: THEME_PRESETS[themePresetInput].swatchHex }}
                    >
                      {(examBoardInput.trim() || DEFAULT_EXAM_BOARD)} {examYearInput.trim() || DEFAULT_EXAM_YEAR}
                    </span>
                    <span className="text-xs font-bold text-stone-800">
                      {THEME_PRESETS[themePresetInput].label}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-stone-500">
                  Target Countdown Date: <strong className="font-mono text-stone-800">{examYearInput.trim() || DEFAULT_EXAM_YEAR}-02-15</strong>
                </p>
              </div>

              <form onSubmit={handleSaveExamTheme} className="space-y-5 text-xs">
                {/* 1. Board Exam Year */}
                <div className="space-y-2.5">
                  <label className="block text-stone-800 font-bold">
                    Select or Enter Board Exam Year <span className="text-red-600">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['2026', '2027', '2028', '2029', '2030'].map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setExamYearInput(yr)}
                        className={`px-3.5 py-2 rounded-xl border font-bold text-xs transition-all cursor-pointer tabular-nums ${
                          examYearInput === yr
                            ? 'bg-red-700 text-white border-red-700 shadow-xs'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label htmlFor="customExamYearInput" className="block text-stone-600 font-semibold mb-1">
                        Custom Year (4-digit)
                      </label>
                      <input
                        id="customExamYearInput"
                        type="text"
                        maxLength={4}
                        required
                        value={examYearInput}
                        onChange={(e) => setExamYearInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="e.g. 2028"
                        className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2.5 text-stone-900 font-bold font-mono focus:bg-white focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="examBoardLabelInput" className="block text-stone-600 font-semibold mb-1">
                        Board / Exam Prefix
                      </label>
                      <input
                        id="examBoardLabelInput"
                        type="text"
                        maxLength={20}
                        value={examBoardInput}
                        onChange={(e) => setExamBoardInput(e.target.value)}
                        placeholder="HSLC"
                        className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2.5 text-stone-900 font-bold focus:bg-white focus:outline-none focus:border-red-600"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Website Theme Color Preset */}
                <div className="space-y-2.5 pt-3 border-t border-stone-100">
                  <label className="block text-stone-800 font-bold">
                    Website Accent Theme
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(Object.keys(THEME_PRESETS) as ThemeAccentPreset[]).map((presetKey) => {
                      const preset = THEME_PRESETS[presetKey];
                      const isSelected = themePresetInput === presetKey;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          onClick={() => setThemePresetInput(presetKey)}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center space-x-3 ${
                            isSelected
                              ? 'bg-stone-50 border-stone-900 ring-1 ring-stone-900 shadow-xs'
                              : 'bg-white border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <span
                            className="w-8 h-8 rounded-xl shrink-0 shadow-xs border border-black/10"
                            style={{ backgroundColor: preset.swatchHex }}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-stone-900 text-xs">{preset.label}</p>
                            <p className="text-[11px] text-stone-500 leading-snug mt-0.5">
                              {preset.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Auto-sync homepage text & countdown */}
                <label className="flex items-start space-x-2.5 bg-stone-50 p-3.5 rounded-2xl border border-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncExamCopy}
                    onChange={(e) => setAutoSyncExamCopy(e.target.checked)}
                    className="w-4 h-4 accent-red-700 rounded mt-0.5 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-stone-900 block">
                      Automatically update Announcement, Banner &amp; Countdown to {(examBoardInput.trim() || DEFAULT_EXAM_BOARD)} {examYearInput.trim() || DEFAULT_EXAM_YEAR}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      Keeps homepage banner badge, announcement strip, and Feb 15 exam countdown synced with the selected year.
                    </span>
                  </div>
                </label>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={examThemeSaving}
                    className="py-2.5 px-6 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-sm cursor-pointer"
                  >
                    {examThemeSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{examThemeSaving ? 'Applying...' : 'Save Exam Year & Website Theme'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB: LOGO MANAGEMENT */}
          {currentTab === 'logo' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-3xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                  <Sparkles className="w-5 h-5 text-amber-500" />
                  <span>Website Logo & Brand Customization</span>
                </h2>
                <p className="text-xs text-stone-500">
                  Update the website logo, title text, highlight color, and subtitle live across Header, Footer, and Receipts.
                </p>
              </div>

              {logoMessage && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold">{logoMessage}</span>
                </div>
              )}

              {/* Live Preview Card */}
              <div className="bg-stone-50 p-5 rounded-3xl border border-stone-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                    Live Logo Preview
                  </h3>
                  <span className="text-[10px] text-stone-500 font-medium">
                    Shows real-time appearance on both light and dark headers
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Light Header Preview (Navbar) */}
                  <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-stone-400 block mb-2">
                      Header / Navbar (Light Theme)
                    </span>
                    <div className="py-2">
                      <BrandLogo
                        settings={{
                          imageUrl: logoImageUrl,
                          text: logoText || 'MKR',
                          highlightText: logoHighlightText || 'ACADEMY',
                          subtitle: logoSubtitle || 'Quality Notes • Better Results',
                          iconPreset: logoIconPreset,
                          showImageOnly: logoShowImageOnly
                        }}
                        variant="dark"
                        size="md"
                      />
                    </div>
                  </div>

                  {/* Dark Theme Preview (Footer / Hero) */}
                  <div className="bg-stone-900 p-4 rounded-2xl border border-stone-800 shadow-xs">
                    <span className="text-[10px] font-bold uppercase text-stone-400 block mb-2">
                      Footer / Hero (Dark Theme)
                    </span>
                    <div className="py-2">
                      <BrandLogo
                        settings={{
                          imageUrl: logoImageUrl,
                          text: logoText || 'MKR',
                          highlightText: logoHighlightText || 'ACADEMY',
                          subtitle: logoSubtitle || 'Quality Notes • Better Results',
                          iconPreset: logoIconPreset,
                          showImageOnly: logoShowImageOnly
                        }}
                        variant="light"
                        size="md"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Logo Settings Form */}
              <form onSubmit={handleSaveLogo} className="bg-white p-5 rounded-3xl border border-stone-200 space-y-5 text-xs">
                {/* 1. Custom Logo Upload or Image URL */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-stone-800 font-bold">
                      App Logo (Upload Image or Paste URL)
                    </label>
                    <div className="flex items-center space-x-2">
                      <label className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Logo File</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoFileUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setLogoImageUrl(DEFAULT_APP_LOGO_PATH)}
                        className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold cursor-pointer transition-colors"
                      >
                        Use Default Logo
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={logoImageUrl}
                    onChange={(e) => setLogoImageUrl(e.target.value)}
                    placeholder="https://example.com/logo.png or Google Drive image URL or /icon-192.png"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3.5 py-2.5 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600 font-mono text-xs"
                  />
                  <p className="text-[11px] text-stone-500">
                    Upload a PNG/JPG/SVG logo or paste a public/Google Drive image URL. Saves to Firestore and updates both mobile and desktop headers automatically while keeping aspect ratio.
                  </p>
                </div>

                {/* Show Image Only toggle */}
                {logoImageUrl.trim() && (
                  <div className="flex items-center space-x-2.5 bg-stone-50 p-3 rounded-xl border border-stone-200">
                    <input
                      type="checkbox"
                      id="showImageOnly"
                      checked={logoShowImageOnly}
                      onChange={(e) => setLogoShowImageOnly(e.target.checked)}
                      className="w-4 h-4 accent-red-700 rounded cursor-pointer"
                    />
                    <label htmlFor="showImageOnly" className="text-stone-800 font-semibold cursor-pointer">
                      Display Logo Image only (hide the text title next to it)
                    </label>
                  </div>
                )}

                {/* 2. Brand Text Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-100">
                  <div>
                    <label className="block text-stone-700 font-semibold mb-1">
                      Primary Brand Name
                    </label>
                    <input
                      type="text"
                      value={logoText}
                      onChange={(e) => setLogoText(e.target.value)}
                      placeholder="MKR"
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-700 font-semibold mb-1">
                      Highlight Accent Name (Red text)
                    </label>
                    <input
                      type="text"
                      value={logoHighlightText}
                      onChange={(e) => setLogoHighlightText(e.target.value)}
                      placeholder="ACADEMY"
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-red-700 font-bold"
                    />
                  </div>
                </div>

                {/* 3. Subtitle / Slogan */}
                <div>
                  <label className="block text-stone-700 font-semibold mb-1">
                    Tagline / Subtitle
                  </label>
                  <input
                    type="text"
                    value={logoSubtitle}
                    onChange={(e) => setLogoSubtitle(e.target.value)}
                    placeholder="Quality Notes • Better Results"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>

                {/* 4. Preset Icon Selection */}
                <div>
                  <label className="block text-stone-700 font-semibold mb-2">
                    Fallback Preset Icon
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {[
                      { id: 'graduation', label: 'Graduation Cap', icon: GraduationCap },
                      { id: 'book', label: 'Book Open', icon: BookOpen },
                      { id: 'sparkles', label: 'Sparkles', icon: Sparkles },
                      { id: 'award', label: 'Award', icon: Award },
                      { id: 'school', label: 'School', icon: School }
                    ].map((preset) => {
                      const IconComp = preset.icon;
                      const isSelected = logoIconPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setLogoIconPreset(preset.id as any)}
                          className={`p-3 rounded-xl border flex flex-col items-center justify-center space-y-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-red-50 border-red-600 text-red-700 font-bold shadow-xs'
                              : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                          }`}
                        >
                          <IconComp className="w-5 h-5" />
                          <span className="text-[10px]">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Submit button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={logoSaving}
                    className="py-2.5 px-6 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-xs cursor-pointer"
                  >
                    {logoSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{logoSaving ? 'Saving Logo...' : 'Save & Update Website Logo'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB: SOCIAL & SUPPORT LINKS (WITH ENABLE/DISABLE TOGGLES) */}
          {currentTab === 'social' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-3xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                  <Share2 className="w-5 h-5 text-red-700" />
                  <span>Official Social Links & Platform Toggles</span>
                </h2>
                <p className="text-xs text-stone-500">
                  Easily enable or disable any social platform link. Only enabled platforms are shown to students in the header, footer, and community cards.
                </p>
              </div>

              {socialMessage && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-800 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold">{socialMessage}</span>
                </div>
              )}

              <form onSubmit={handleSaveSocial} className="space-y-4 text-xs">
                {/* 1. WhatsApp */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialWhatsappEnabled ? 'bg-white border-emerald-200' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                        <MessageCircle className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">WhatsApp Community / Support</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialWhatsappEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialWhatsappEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialWhatsappEnabled}
                        onChange={(e) => setSocialWhatsappEnabled(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={socialWhatsapp}
                    onChange={(e) => setSocialWhatsapp(e.target.value)}
                    placeholder="919864012345 (Country code 91 + 10-digit number)"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-emerald-600"
                  />
                  <p className="text-[10px] text-stone-400 mt-1">
                    Direct WhatsApp link used for instant student query support and WhatsApp community join button.
                  </p>
                </div>

                {/* 2. Telegram */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialTelegramEnabled ? 'bg-white border-sky-200' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center">
                        <Send className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">Telegram Channel</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialTelegramEnabled ? 'bg-sky-100 text-sky-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialTelegramEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialTelegramEnabled}
                        onChange={(e) => setSocialTelegramEnabled(e.target.checked)}
                        className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={socialTelegram}
                    onChange={(e) => setSocialTelegram(e.target.value)}
                    placeholder="https://t.me/mkr_academy_official"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-sky-600"
                  />
                </div>

                {/* 3. YouTube */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialYoutubeEnabled ? 'bg-white border-red-200' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center">
                        <Youtube className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">YouTube Channel</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialYoutubeEnabled ? 'bg-red-100 text-red-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialYoutubeEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialYoutubeEnabled}
                        onChange={(e) => setSocialYoutubeEnabled(e.target.checked)}
                        className="w-4 h-4 accent-red-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={socialYoutube}
                    onChange={(e) => setSocialYoutube(e.target.value)}
                    placeholder="https://youtube.com/@mkr_academy"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                  />
                </div>

                {/* 4. Instagram */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialInstagramEnabled ? 'bg-white border-pink-200' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-pink-600 text-white flex items-center justify-center">
                        <Instagram className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">Instagram Profile</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialInstagramEnabled ? 'bg-pink-100 text-pink-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialInstagramEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialInstagramEnabled}
                        onChange={(e) => setSocialInstagramEnabled(e.target.checked)}
                        className="w-4 h-4 accent-pink-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={socialInstagram}
                    onChange={(e) => setSocialInstagram(e.target.value)}
                    placeholder="https://instagram.com/mkr_academy"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-pink-600"
                  />
                </div>

                {/* 5. Support Email */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialEmailEnabled ? 'bg-white border-stone-300' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-stone-800 text-white flex items-center justify-center">
                        <Mail className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">Official Support Email</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialEmailEnabled ? 'bg-stone-200 text-stone-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialEmailEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialEmailEnabled}
                        onChange={(e) => setSocialEmailEnabled(e.target.checked)}
                        className="w-4 h-4 accent-stone-700 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="email"
                    value={socialEmail}
                    onChange={(e) => setSocialEmail(e.target.value)}
                    placeholder="muktar9085mkr@gmail.com"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-stone-600"
                  />
                </div>

                {/* 6. Support Phone */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  socialPhoneEnabled ? 'bg-white border-stone-300' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-stone-800 text-white flex items-center justify-center">
                        <Phone className="w-4 h-4" />
                      </div>
                      <span className="font-bold text-stone-900 text-sm">Customer Support Phone</span>
                    </div>

                    <label className="flex items-center space-x-2 cursor-pointer select-none">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        socialPhoneEnabled ? 'bg-stone-200 text-stone-800' : 'bg-stone-200 text-stone-600'
                      }`}>
                        {socialPhoneEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      <input
                        type="checkbox"
                        checked={socialPhoneEnabled}
                        onChange={(e) => setSocialPhoneEnabled(e.target.checked)}
                        className="w-4 h-4 accent-stone-700 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={socialPhone}
                    onChange={(e) => setSocialPhone(e.target.value)}
                    placeholder="+91 98640 12345"
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-stone-600"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={socialSaving}
                    className="py-2.5 px-6 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-sm cursor-pointer"
                  >
                    {socialSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>Save Social Settings & Platform Toggles</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB: PAYMENT CONFIG */}
          {currentTab === 'payment-config' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in max-w-3xl">
              <div>
                <h2 className="text-xl font-extrabold text-stone-900 font-sans">
                  Razorpay Live Payment Gateway
                </h2>
                <p className="text-xs text-stone-500">
                  Real-time payment gateway credentials, webhook listener, and Netlify deployment configuration.
                </p>
              </div>

              {/* Live Gateway Status Box */}
              <div className="bg-stone-50 p-5 rounded-3xl border border-stone-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-200">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                      <ShieldCheck className="w-5 h-5 text-emerald-700" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-stone-900">Razorpay Live Production Gateway</h4>
                      <p className="text-[11px] text-stone-500">Official Payment Processor for MKR Academy</p>
                    </div>
                  </div>

                  <span className="bg-emerald-100 text-emerald-800 font-bold px-3 py-1 rounded-full uppercase text-[10px] tracking-wider flex items-center space-x-1.5 shadow-xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                    <span>Live Gateway Active</span>
                  </span>
                </div>

                {/* Key Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-stone-400">Merchant Key ID</span>
                    <p className="font-mono font-bold text-stone-900 text-sm select-all">
                      {gatewayConfig?.keyId || 'rzp_live_TqPdwQmi6yOprh'}
                    </p>
                    <p className="text-[10px] text-emerald-700 font-medium">✓ Live credentials loaded from configuration</p>
                  </div>

                  <div className="bg-white p-3.5 rounded-2xl border border-stone-200 space-y-1">
                    <span className="text-[10px] uppercase font-bold text-stone-400">Key Secret Status</span>
                    <p className="font-mono font-bold text-stone-900 text-sm">
                      ••••••••••••••••••••••••
                    </p>
                    <p className="text-[10px] text-emerald-700 font-medium">✓ Securely encrypted & HMAC-SHA256 verified</p>
                  </div>
                </div>

                {/* Supported Methods */}
                <div className="pt-2 border-t border-stone-200 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span className="font-bold text-stone-800">Supported Payment Methods:</span>
                  <span className="bg-stone-200/60 px-2.5 py-0.5 rounded-md font-medium text-stone-700">UPI (Google Pay, PhonePe, Paytm, BHIM)</span>
                  <span className="bg-stone-200/60 px-2.5 py-0.5 rounded-md font-medium text-stone-700">RuPay, Visa, Mastercard</span>
                  <span className="bg-stone-200/60 px-2.5 py-0.5 rounded-md font-medium text-stone-700">All Indian Banks (NetBanking)</span>
                </div>

                {/* Test Connection Button */}
                <div className="pt-2">
                  <button
                    onClick={handleTestGateway}
                    disabled={gatewayStatusChecking}
                    className="py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs flex items-center space-x-2 transition-colors cursor-pointer"
                  >
                    {gatewayStatusChecking ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{gatewayStatusChecking ? 'Testing Gateway...' : 'Test Payment Gateway Connection'}</span>
                  </button>

                  {gatewayTestResult && (
                    <div className={`mt-3 p-3 rounded-xl text-xs flex items-start space-x-2 ${
                      gatewayTestResult.success ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-red-50 border border-red-200 text-red-700'
                    }`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">{gatewayTestResult.message}</p>
                        {gatewayTestResult.keyId && (
                          <p className="font-mono text-[11px] mt-0.5">Active Key: {gatewayTestResult.keyId} | Mode: {gatewayTestResult.mode?.toUpperCase()}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Webhook Configuration Card */}
              <div className="bg-white p-5 rounded-3xl border border-stone-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-stone-900">Razorpay Webhook URL</h4>
                    <p className="text-stone-500 text-[11px]">Configure this in your Razorpay Dashboard under Account & Settings &gt; Webhooks</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    readOnly
                    value={typeof window !== 'undefined' ? `${window.location.origin}/api/payment/webhook` : '/api/payment/webhook'}
                    className="flex-1 bg-stone-50 border border-stone-300 font-mono text-xs px-3 py-2.5 rounded-xl text-stone-800 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/api/payment/webhook`;
                      navigator.clipboard.writeText(url);
                      setCopiedWebhook(true);
                      setTimeout(() => setCopiedWebhook(false), 2000);
                    }}
                    className="px-3.5 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold rounded-xl flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    {copiedWebhook ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedWebhook ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>

                <p className="text-[11px] text-stone-500">
                  Recommended webhook events to enable in Razorpay: <code className="font-mono text-red-700 bg-red-50 px-1 py-0.5 rounded">payment.captured</code> and <code className="font-mono text-red-700 bg-red-50 px-1 py-0.5 rounded">order.paid</code>.
                </p>
              </div>

              {/* Netlify Deployment Variables Guide */}
              <div className="bg-red-50/60 border border-red-200/80 rounded-3xl p-5 text-red-950 space-y-3 text-xs">
                <div className="flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-700" />
                  <h4 className="font-bold text-xs uppercase tracking-wider text-red-950">
                    Netlify Deployment: Environment Variables
                  </h4>
                </div>

                <p className="text-stone-700 leading-relaxed text-xs">
                  When deploying to Netlify, set these two environment variables in <strong>Netlify Dashboard &gt; Site configuration &gt; Environment variables</strong>:
                </p>

                <div className="bg-stone-900 text-stone-100 p-3.5 rounded-2xl font-mono text-xs space-y-1.5 select-all">
                  <p className="text-emerald-400">RAZORPAY_KEY_ID = rzp_live_TqPdwQmi6yOprh</p>
                  <p className="text-emerald-400">RAZORPAY_KEY_SECRET = eIJMyjZbJkBgLgWB59HYX7hn</p>
                  <p className="text-stone-400">ADMIN_EMAIL = muktar9085mkr@gmail.com</p>
                </div>

                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Both your Netlify Functions (<code className="font-mono text-stone-800">netlify/functions/api.ts</code>) and Express server utilize these keys to create signed Razorpay orders and authenticate live customer payments.
                </p>
              </div>
            </div>
          )}

          {/* TAB: HOMEPAGE MEDIA MANAGER (Mobile Carousel) */}
          {currentTab === 'homepage-media' && (
            <Suspense fallback={<div className="py-16 text-center text-xs font-semibold text-stone-500">Loading media manager...</div>}>
              <HomepageMediaManager />
            </Suspense>
          )}

          {/* TAB: AUDIT ACTIVITY LOGS (Improvement 12) */}
          {currentTab === 'audit-logs' && (
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 lg:p-7 space-y-6 animate-in fade-in">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-extrabold text-stone-900 font-sans flex items-center space-x-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    <span>Immutable Admin Activity Logs</span>
                  </h2>
                  <p className="text-xs text-stone-500">
                    Forensic audit trail of all administrative actions. Protected against modification or tampering.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={loadAuditLogs}
                  disabled={auditLogsLoading}
                  className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${auditLogsLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh Logs</span>
                </button>
              </div>

              {auditLogsLoading ? (
                <div className="p-12 text-center text-stone-500 flex flex-col items-center justify-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-red-600" />
                  <p className="text-xs font-semibold">Loading verified audit records...</p>
                </div>
              ) : auditLogs.length === 0 ? (
                <div className="p-12 text-center text-stone-400 border border-dashed border-stone-200 rounded-3xl space-y-2">
                  <ShieldCheck className="w-10 h-10 text-stone-300 mx-auto" />
                  <p className="text-sm font-bold text-stone-600">No Administrative Activity Logged Yet</p>
                  <p className="text-xs text-stone-400 max-w-sm mx-auto">
                    New operations such as product creation, notes upload, settings edits, and manual payment approvals will appear here chronologically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto admin-table-scroll rounded-2xl border border-stone-200 shadow-xs">
                  <table className="w-full min-w-[720px] text-left text-xs text-stone-700 border-collapse">
                    <thead className="bg-stone-50/90 text-stone-500 font-bold uppercase text-[10px] tracking-wider border-b border-stone-200">
                      <tr>
                        <th className="p-3">Timestamp (IST)</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Target</th>
                        <th className="p-3">Admin</th>
                        <th className="p-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 font-mono text-[11px]">
                      {auditLogs.map((log) => {
                        const dateObj = new Date(log.timestamp || log.createdAt);
                        const formattedTime = isNaN(dateObj.getTime())
                          ? log.timestamp
                          : dateObj.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

                        return (
                          <tr key={log.id} className="hover:bg-red-50/25 transition-colors">
                            <td className="p-3 text-stone-500 whitespace-nowrap">{formattedTime}</td>
                            <td className="p-3">
                              <span className="font-bold text-red-700 bg-red-50 border border-red-100 px-2 py-0.5 rounded-md">
                                {log.action}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className="text-stone-900 font-semibold">{log.targetType}</span>
                              {log.targetId && log.targetId !== 'N/A' && (
                                <span className="text-stone-400 text-[10px] block truncate max-w-[120px]">
                                  {log.targetId}
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-stone-600 truncate max-w-[150px]">{log.adminEmail}</td>
                            <td className="p-3 text-stone-500 font-sans text-xs">
                              {log.details && Object.keys(log.details).length > 0 ? (
                                <span className="truncate block max-w-xs text-[11px] text-stone-600">
                                  {JSON.stringify(log.details)}
                                </span>
                              ) : (
                                <span className="text-stone-400 italic">None</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Quick Price Edit Modal (Allows changing price in paise / rupees anytime) */}
      {quickPriceModalProduct && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-red-100 text-red-700 flex items-center justify-center font-bold">
                  ₹
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-stone-900">
                    Quick Edit Price (Har Time Editable)
                  </h3>
                  <p className="text-[11px] text-stone-500 truncate max-w-[240px]">
                    {quickPriceModalProduct.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickPriceModalProduct(null)}
                className="w-7 h-7 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            {quickPriceMessage && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{quickPriceMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveQuickPrice} className="space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 font-bold mb-1">
                  Selling Price (₹ Rupees) <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-stone-400 font-bold">₹</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={quickSellingPrice}
                    onChange={(e) => setQuickSellingPrice(Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-8 pr-3 py-2 text-base font-extrabold text-red-700 focus:bg-white focus:outline-none focus:border-red-600"
                  />
                </div>
                <p className="text-[11px] text-stone-500 mt-1 font-mono">
                  Stored as: <strong className="text-stone-900">{Math.round(Number(quickSellingPrice) * 100).toLocaleString()} paise</strong>
                </p>
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">
                  Original / MRP Price (₹ Rupees)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-stone-400 font-bold">₹</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={quickOriginalPrice}
                    onChange={(e) => setQuickOriginalPrice(Number(e.target.value))}
                    className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-8 pr-3 py-2 text-stone-900 font-bold focus:bg-white focus:outline-none focus:border-red-600"
                  />
                </div>
                <p className="text-[11px] text-stone-500 mt-1 font-mono">
                  Stored as: <strong className="text-stone-900">{Math.round(Number(quickOriginalPrice) * 100).toLocaleString()} paise</strong>
                </p>
              </div>

              <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 flex items-center justify-between">
                <span className="text-stone-500 font-medium">Calculated Discount:</span>
                <span className="font-extrabold text-emerald-700">
                  {quickOriginalPrice > quickSellingPrice
                    ? `${Math.round(((quickOriginalPrice - quickSellingPrice) / quickOriginalPrice) * 100)}% Discount`
                    : 'No Discount'}
                </span>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setQuickPriceModalProduct(null)}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickPriceSaving}
                  className="px-5 py-2 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-1.5 shadow-md transition-all cursor-pointer"
                >
                  {quickPriceSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save New Price</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Payment Approval Confirmation Modal */}
      {approvingOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 space-y-4 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base text-stone-900">
                    Manual Payment Approval
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Grant instant course/notes access to student
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApprovingOrder(null)}
                className="w-7 h-7 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Error Message */}
            {approvalError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>{approvalError}</span>
              </div>
            )}

            {/* Confirmation Question */}
            <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl text-xs text-amber-900 leading-relaxed font-medium">
              <p className="font-bold text-amber-950 mb-1">
                ⚠️ Are you sure you want to manually approve this payment?
              </p>
              Confirming this will instantly unlock Google Drive notes in the student's dashboard and permanently record this approval in Firestore.
            </div>

            {/* Order & Student Details Snapshot */}
            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-2 text-xs">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">Product / Notes</span>
                  <p className="font-bold text-stone-900 text-sm">{approvingOrder.productTitleSnapshot}</p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider">Amount</span>
                  <p className="font-black text-emerald-700 text-base">₹{((approvingOrder.amountPaise || 0) / 100).toFixed(0)}</p>
                </div>
              </div>

              <div className="pt-2 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-stone-400">Student Name:</span>{' '}
                  <strong className="text-stone-800">{approvingOrder.studentName || 'Student'}</strong>
                </div>
                <div>
                  <span className="text-stone-400">Mobile Phone:</span>{' '}
                  <strong className="text-stone-800 font-mono">+91 {approvingOrder.studentPhone || 'N/A'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-stone-400">Email:</span>{' '}
                  <strong className="text-stone-800">{approvingOrder.studentEmail || 'N/A'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-stone-400">Order ID:</span>{' '}
                  <code className="text-stone-700 font-mono bg-white px-1.5 py-0.5 rounded border border-stone-200">{approvingOrder.id}</code>
                </div>
              </div>
            </div>

            {/* Approval Input Form */}
            <form onSubmit={handleConfirmManualApproval} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-stone-700 font-bold mb-1">
                  Razorpay Payment ID / UTR Number (Optional)
                </label>
                <input
                  type="text"
                  value={approvalPaymentId}
                  onChange={(e) => setApprovalPaymentId(e.target.value)}
                  placeholder="e.g. pay_Nabc123 or UTR 40291823719"
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 font-mono text-stone-900 focus:bg-white focus:outline-none focus:border-emerald-600"
                />
                <p className="text-[10px] text-stone-400 mt-0.5">
                  Enter UTR from payment screenshot or UPI receipt for accounting records.
                </p>
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">
                  Admin Approval Remark / Note (Optional)
                </label>
                <input
                  type="text"
                  value={approvalRemark}
                  onChange={(e) => setApprovalRemark(e.target.value)}
                  placeholder="e.g. Verified via WhatsApp payment screenshot"
                  className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:bg-white focus:outline-none focus:border-emerald-600"
                />
              </div>

              {/* What happens next checklist */}
              <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
                <p className="font-bold flex items-center space-x-1 text-emerald-950">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Immediate Actions upon Approval:</span>
                </p>
                <p>• Student account receives immediate Google Drive access in My Purchases.</p>
                <p>• Real-time synchronization updates student dashboard without page reload.</p>
                <p>• Approved by admin email (<strong className="font-mono">{user?.email || 'Admin'}</strong>) saved in audit trail.</p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-2.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setApprovingOrder(null)}
                  disabled={approvalProcessing}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={approvalProcessing}
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-stone-300 text-white font-bold flex items-center space-x-2 shadow-md transition-all cursor-pointer"
                >
                  {approvalProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{approvalProcessing ? 'Approving...' : 'Confirm & Approve Payment'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Approval Audit Details Modal */}
      {approvalAuditOrder && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-stone-900">
                    Approval Audit Record
                  </h3>
                  <p className="text-[11px] text-stone-500 font-mono">
                    Order #{approvalAuditOrder.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApprovalAuditOrder(null)}
                className="w-7 h-7 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Status</span>
                <p className="font-extrabold text-emerald-950 text-sm">Manually Approved by Administrator</p>
              </div>

              <div className="space-y-2 bg-stone-50 p-3.5 rounded-xl border border-stone-200 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-stone-500">Student:</span>
                  <span className="font-bold text-stone-800">{approvalAuditOrder.studentName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Phone:</span>
                  <span className="font-mono text-stone-800">+91 {approvalAuditOrder.studentPhone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Email:</span>
                  <span className="text-stone-800">{approvalAuditOrder.studentEmail}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Course / Notes:</span>
                  <span className="font-medium text-stone-800 text-right truncate max-w-[200px]">{approvalAuditOrder.productTitleSnapshot}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Amount Paid:</span>
                  <span className="font-bold text-emerald-700">₹{(approvalAuditOrder.amountPaise || 0) / 100}</span>
                </div>
              </div>

              <div className="space-y-2 bg-stone-50 p-3.5 rounded-xl border border-stone-200 text-[11px]">
                <div>
                  <span className="text-stone-500 block">Approved By Admin:</span>
                  <span className="font-bold text-stone-800 font-mono">{approvalAuditOrder.approvedByAdminEmail || 'muktar9085mkr@gmail.com'}</span>
                </div>
                <div>
                  <span className="text-stone-500 block">Approval Timestamp:</span>
                  <span className="font-medium text-stone-800 font-mono">
                    {formatSafeDate(approvalAuditOrder.approvedAt, undefined, 'N/A', true)}
                  </span>
                </div>
                <div>
                  <span className="text-stone-500 block">UTR / Payment ID:</span>
                  <code className="text-emerald-800 font-bold font-mono bg-white px-2 py-0.5 rounded border border-emerald-200 block mt-0.5">
                    {approvalAuditOrder.razorpayPaymentId || 'N/A'}
                  </code>
                </div>
                {approvalAuditOrder.approvalRemark && (
                  <div>
                    <span className="text-stone-500 block">Admin Remark:</span>
                    <p className="text-stone-700 italic bg-white p-2 rounded border border-stone-200 mt-0.5">
                      "{approvalAuditOrder.approvalRemark}"
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setApprovalAuditOrder(null)}
                className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Admin Confirmation Modal */}
      {adminConfirmModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center space-x-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    adminConfirmModal.variant === 'danger'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-sm sm:text-base text-stone-900">
                  {adminConfirmModal.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={adminConfirmBusy}
                onClick={() => setAdminConfirmModal(null)}
                className="w-7 h-7 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">{adminConfirmModal.message}</p>
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                disabled={adminConfirmBusy}
                onClick={() => setAdminConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={adminConfirmBusy}
                onClick={async () => {
                  setAdminConfirmBusy(true);
                  try {
                    await adminConfirmModal.onConfirm();
                  } finally {
                    setAdminConfirmBusy(false);
                    setAdminConfirmModal(null);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm cursor-pointer ${
                  adminConfirmModal.variant === 'danger'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-red-700 hover:bg-red-800'
                } disabled:opacity-60`}
              >
                {adminConfirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{adminConfirmModal.confirmLabel || 'Confirm'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
