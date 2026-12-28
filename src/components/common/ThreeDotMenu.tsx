import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Menu,
  MoreVertical,
  User,
  BookOpen,
  ShoppingBag,
  Download,
  Sparkles,
  Bell,
  Bookmark,
  HelpCircle,
  Info,
  Lock,
  FileText,
  Trash2,
  LogOut,
  LogIn,
  X,
  ChevronRight,
  AlertTriangle,
  MessageCircle,
  CheckCircle2,
  Megaphone,
  ExternalLink,
  ShieldCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppPublicSettings } from '../../types';
import {
  getEffectiveAnnouncement,
  getEffectiveExamTitle
} from '../../services/settingsService';
import { PolicyType } from './PolicyModal';

const ACCOUNT_DELETION_WHATSAPP_DIGITS = '917002958511';

interface ThreeDotMenuProps {
  variant: 'mobile' | 'desktop';
  triggerIcon?: 'menu' | 'dots';
  currentView: string;
  purchaseCount: number;
  settings?: AppPublicSettings | null;
  onNavigate: (view: string, filterParam?: any) => void;
  onOpenProfile: () => void;
  onOpenAuth: (initialMode?: 'login' | 'register') => void;
  onOpenPolicy?: (type: PolicyType) => void;
}

interface LastReadingItem {
  id?: string;
  title?: string;
  subject?: string;
  classLevel?: string;
}

function getStudentPhoneDisplay(profilePhone?: string | null, authPhone?: string | null): string {
  const raw = String(profilePhone || authPhone || '').trim();
  if (!raw) return 'Not provided';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2)}`;
  return raw;
}

function readLastReadingFromStorage(): LastReadingItem | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem('mkr_last_reading');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.title) {
      return {
        id: typeof parsed.id === 'string' ? parsed.id : undefined,
        title: String(parsed.title),
        subject: typeof parsed.subject === 'string' ? parsed.subject : undefined,
        classLevel: typeof parsed.classLevel === 'string' ? parsed.classLevel : undefined
      };
    }
    return null;
  } catch {
    return null;
  }
}

export const ThreeDotMenu: React.FC<ThreeDotMenuProps> = ({
  variant,
  triggerIcon = 'dots',
  currentView,
  purchaseCount,
  settings,
  onNavigate,
  onOpenProfile,
  onOpenAuth,
  onOpenPolicy
}) => {
  const { user, profile, logout, isAdmin, isStaffAdmin } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletionInitiated, setDeletionInitiated] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [savedItemsOpen, setSavedItemsOpen] = useState(false);
  const [lastReading, setLastReading] = useState<LastReadingItem | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const examTitle = getEffectiveExamTitle(settings);
  const announcementText = getEffectiveAnnouncement(settings);
  const studentName = (profile?.displayName || user?.displayName || 'Student').trim();
  const studentMobile = getStudentPhoneDisplay(profile?.phoneNumber, user?.phoneNumber);
  const studentEmail = (profile?.email || user?.email || 'Not provided').trim();

  // Build URL-encoded WhatsApp account deletion request URL
  const buildDeletionWhatsAppUrl = (): string => {
    const message = [
      'Hello MKR Academy,',
      '',
      'I want to request the permanent deletion of my student account.',
      '',
      `Student Name: ${studentName}`,
      `Registered Mobile Number: ${studentMobile}`,
      `Registered Email: ${studentEmail}`,
      '',
      'Please verify my account and process my account deletion request.',
      '',
      'Thank you.'
    ].join('\n');

    return `https://wa.me/${ACCOUNT_DELETION_WHATSAPP_DIGITS}?text=${encodeURIComponent(message)}`;
  };

  // Close on Escape key & outside click (desktop dropdown)
  useEffect(() => {
    if (!menuOpen && !deleteDialogOpen && !notificationsOpen && !savedItemsOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setDeleteDialogOpen(false);
        setNotificationsOpen(false);
        setSavedItemsOpen(false);
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuOpen &&
        variant === 'desktop' &&
        containerRef.current &&
        !containerRef.current.contains(e.target as Node) &&
        (!dropdownRef.current || !dropdownRef.current.contains(e.target as Node))
      ) {
        setMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen, deleteDialogOpen, notificationsOpen, savedItemsOpen, variant]);

  // Prevent background scroll when a mobile sheet or modal dialog is open
  useEffect(() => {
    const shouldLock =
      (menuOpen && variant === 'mobile') ||
      deleteDialogOpen ||
      notificationsOpen ||
      savedItemsOpen;
    if (!shouldLock || typeof document === 'undefined') return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen, variant, deleteDialogOpen, notificationsOpen, savedItemsOpen]);

  const closeMenu = () => setMenuOpen(false);

  const openPolicy = (type: PolicyType) => {
    closeMenu();
    if (onOpenPolicy) {
      onOpenPolicy(type);
    } else {
      onNavigate('policy');
    }
  };

  const handleOpenDeleteDialog = () => {
    closeMenu();
    setDeletionInitiated(false);
    setDeleteDialogOpen(true);
  };

  const handleContinueWithWhatsApp = () => {
    const url = buildDeletionWhatsAppUrl();
    try {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        try {
          document.body.removeChild(link);
        } catch {
          // Ignore cleanup errors
        }
      }, 300);
    } catch {
      // Fallback link remains visible in confirmation dialog
    }
    setDeletionInitiated(true);
  };

  const handleLogout = async () => {
    if (!user) {
      closeMenu();
      onOpenAuth('login');
      return;
    }
    setLoggingOut(true);
    try {
      await logout();
      closeMenu();
      onNavigate('home');
    } finally {
      setLoggingOut(false);
    }
  };

  const menuItems: Array<{
    id: string;
    label: string;
    description: string;
    icon: React.FC<{ className?: string }>;
    onClick: () => void;
    active?: boolean;
    badge?: string | number;
    tone?: 'default' | 'emerald' | 'danger' | 'neutral';
  }> = [
    ...(isStaffAdmin && !isAdmin
      ? [
          {
            id: 'staff-panel',
            label: 'Staff Panel',
            description: 'Switch back to Staff Admin Dashboard.',
            icon: ShieldCheck,
            active: currentView === 'staff',
            onClick: () => {
              closeMenu();
              onNavigate('staff');
            }
          }
        ]
      : []),
    {
      id: 'my-profile',
      label: 'My Profile',
      description: 'Personal information and account details.',
      icon: User,
      active: currentView === 'profile',
      onClick: () => {
        closeMenu();
        onOpenProfile();
      }
    },
    {
      id: 'my-courses',
      label: 'My Courses',
      description: 'View enrolled courses.',
      icon: BookOpen,
      active: currentView === 'subjects',
      onClick: () => {
        closeMenu();
        onNavigate('subjects');
      }
    },
    {
      id: 'my-purchases',
      label: 'My Purchases',
      description: 'Purchased notes and study materials.',
      icon: ShoppingBag,
      active: currentView === 'purchases',
      badge: purchaseCount > 0 ? (purchaseCount > 99 ? '99+' : purchaseCount) : undefined,
      onClick: () => {
        closeMenu();
        onNavigate('purchases');
      }
    },
    {
      id: 'my-downloads',
      label: 'My Downloads',
      description: 'Downloaded PDFs and resources.',
      icon: Download,
      onClick: () => {
        closeMenu();
        onNavigate('purchases');
      }
    },
    {
      id: 'free-study-materials',
      label: 'Free Study Materials',
      description: 'Access free PDFs and notes.',
      icon: Sparkles,
      active: currentView === 'free-pdfs',
      tone: 'emerald',
      onClick: () => {
        closeMenu();
        onNavigate('free-pdfs');
      }
    },
    {
      id: 'notifications',
      label: 'Notifications',
      description: 'Latest updates and announcements.',
      icon: Bell,
      onClick: () => {
        closeMenu();
        setNotificationsOpen(true);
      }
    },
    {
      id: 'saved-items',
      label: 'Saved Items',
      description: 'Favourite notes and materials.',
      icon: Bookmark,
      onClick: () => {
        closeMenu();
        setLastReading(readLastReadingFromStorage());
        setSavedItemsOpen(true);
      }
    },
    {
      id: 'help-support',
      label: 'Help & Support',
      description: 'Contact MKR Academy.',
      icon: HelpCircle,
      onClick: () => openPolicy('contact')
    },
    {
      id: 'about',
      label: 'About MKR Academy',
      description: 'About us.',
      icon: Info,
      onClick: () => openPolicy('about')
    },
    {
      id: 'privacy',
      label: 'Privacy Policy',
      description: 'Privacy and data protection.',
      icon: Lock,
      onClick: () => openPolicy('privacy')
    },
    {
      id: 'terms',
      label: 'Terms & Conditions',
      description: 'Website usage guidelines.',
      icon: FileText,
      onClick: () => openPolicy('terms')
    }
  ];

  const renderMenuContent = (isSheet: boolean) => (
    <div className="flex flex-col max-h-full">
      {/* Menu Header */}
      <div className="bg-red-700 text-white px-4 py-3.5 shrink-0 flex items-center justify-between gap-3">
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold leading-tight truncate">
              Student Account
            </p>
            <p className="text-[11px] text-red-100 leading-tight truncate mt-0.5">
              Manage your account and learning
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={closeMenu}
          aria-label="Close menu"
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Signed-in student summary strip */}
      {user && (
        <div className="px-4 py-2 bg-red-50/70 border-b border-red-100 shrink-0 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-stone-800 truncate">{studentName}</span>
          {user.email && (
            <span className="text-stone-500 truncate max-w-[165px]">{user.email}</span>
          )}
        </div>
      )}

      {/* Scrollable Options List */}
      <div
        className={`flex-1 overflow-y-auto overscroll-contain p-2 space-y-0.5 ${
          isSheet ? 'max-h-[68vh]' : 'max-h-[calc(80vh-110px)]'
        }`}
      >
        {menuItems.map((item) => {
          const IconComponent = item.icon;
          const isEmerald = item.tone === 'emerald';
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer group ${
                item.active
                  ? 'bg-red-50 border border-red-200/80'
                  : 'hover:bg-stone-100 active:bg-stone-150 border border-transparent'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  item.active
                    ? 'bg-red-700 text-white'
                    : isEmerald
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                    : 'bg-stone-100 text-stone-700 group-hover:bg-red-50 group-hover:text-red-700'
                }`}
              >
                <IconComponent className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[13px] font-bold leading-tight truncate ${
                      item.active
                        ? 'text-red-800'
                        : isEmerald
                        ? 'text-emerald-800'
                        : 'text-stone-900'
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none shrink-0">
                      {item.badge}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-stone-500 leading-snug truncate mt-0.5">
                  {item.description}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-red-400 shrink-0" />
            </button>
          );
        })}

        {/* Divider before Account Deletion & Logout */}
        <div className="my-2 border-t border-stone-200" />

        {/* 12. Delete Account (Highlighted in red, immediately above Logout) */}
        <button
          type="button"
          onClick={handleOpenDeleteDialog}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left bg-red-50 hover:bg-red-100 active:bg-red-100 border border-red-200 transition-colors cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Trash2 className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[13px] font-extrabold text-red-700 leading-tight block truncate">
              Delete Account
            </span>
            <p className="text-[11px] text-red-600/90 leading-snug truncate mt-0.5">
              Request permanent account deletion via WhatsApp.
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-red-400 shrink-0" />
        </button>

        {/* 13. Logout */}
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-stone-100 active:bg-stone-200/70 border border-transparent transition-colors cursor-pointer group disabled:opacity-60"
        >
          <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-700 group-hover:bg-stone-900 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
            {user ? <LogOut className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[13px] font-bold text-stone-900 leading-tight block truncate">
              {user ? (loggingOut ? 'Signing out...' : 'Logout') : 'Sign In'}
            </span>
            <p className="text-[11px] text-stone-500 leading-snug truncate mt-0.5">
              {user ? 'Sign out from your account.' : 'Sign in to access your account.'}
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-600 shrink-0" />
        </button>
      </div>
    </div>
  );

  const deletionWhatsAppUrl = buildDeletionWhatsAppUrl();

  return (
    <div ref={containerRef} className="relative shrink-0">
      {/* Trigger Button (Three Dot ⋮) */}
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label="Open Student Account menu"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className={
          variant === 'mobile'
            ? `p-1.5 rounded-lg text-white hover:bg-red-800 active:bg-red-900 transition-colors cursor-pointer shrink-0 ${
                menuOpen ? 'bg-red-800 ring-1 ring-white/30' : ''
              }`
            : `p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                menuOpen
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-white hover:bg-stone-100 text-stone-700 hover:text-red-700 border-stone-200'
              }`
        }
        title={triggerIcon === 'menu' ? 'Menu' : 'More options'}
      >
        {triggerIcon === 'menu' ? (
          <Menu className="w-5 h-5" />
        ) : (
          <MoreVertical className="w-5 h-5" />
        )}
      </button>

      {/* Desktop Dropdown Menu */}
      {variant === 'desktop' && menuOpen && (
        <div
          ref={dropdownRef}
          role="menu"
          aria-label="Student Account options"
          className="absolute right-0 top-full mt-2 w-[330px] bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden z-[60]"
        >
          {renderMenuContent(false)}
        </div>
      )}

      {/* Mobile Slide-Up Panel (rendered via Portal so sticky header never traps fixed positioning) */}
      {variant === 'mobile' &&
        menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex flex-col justify-end md:hidden">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-stone-950/55 backdrop-blur-[2px]"
              onClick={closeMenu}
              aria-hidden="true"
            />

            {/* Slide-Up Sheet */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Student Account menu"
              style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
              className="relative z-10 w-full bg-white rounded-t-3xl shadow-2xl border-t border-stone-200 overflow-hidden max-h-[86vh] flex flex-col"
            >
              {/* Drag Handle */}
              <div className="bg-red-700 pt-2 pb-0.5 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-white/40" />
              </div>
              {renderMenuContent(true)}
            </div>
          </div>,
          document.body
        )}

      {/* Delete Account Confirmation Dialog */}
      {deleteDialogOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-stone-950/65 backdrop-blur-[2px]"
              onClick={() => setDeleteDialogOpen(false)}
              aria-hidden="true"
            />

            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-account-dialog-title"
              className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden"
            >
              {!user ? (
                /* Guest State: Prompt Sign In so account details can be auto-fetched */
                <div className="p-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 border border-red-200 flex items-center justify-center mx-auto">
                    <Trash2 className="w-6 h-6" />
                  </div>
                  <div className="text-center space-y-1.5">
                    <h2
                      id="delete-account-dialog-title"
                      className="text-base sm:text-lg font-extrabold text-stone-900"
                    >
                      Sign In Required
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      Please sign in to your MKR Academy account first so we can attach your registered name, mobile number, and email to the deletion request.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setDeleteDialogOpen(false)}
                      className="py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteDialogOpen(false);
                        onOpenAuth('login');
                      }}
                      className="py-2.5 px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                </div>
              ) : !deletionInitiated ? (
                /* Step 1: Confirmation Prompt */
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 border border-red-200 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteDialogOpen(false)}
                      aria-label="Close dialog"
                      className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <h2
                      id="delete-account-dialog-title"
                      className="text-base sm:text-lg font-extrabold text-stone-900 leading-snug"
                    >
                      Are you sure you want to request deletion of your MKR Academy account?
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      Your account will <strong>not</strong> be deleted automatically. Clicking below opens WhatsApp with your account details so our admin team can verify and approve the request.
                    </p>
                  </div>

                  {/* Account Summary Preview */}
                  <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 text-xs space-y-1.5">
                    <p className="font-bold text-stone-800 text-[11px] uppercase tracking-wider">
                      Details Attached to WhatsApp Request
                    </p>
                    <p className="text-stone-700 truncate">
                      <span className="font-semibold text-stone-500">Name:</span> {studentName}
                    </p>
                    <p className="text-stone-700 truncate">
                      <span className="font-semibold text-stone-500">Mobile:</span> {studentMobile}
                    </p>
                    <p className="text-stone-700 truncate">
                      <span className="font-semibold text-stone-500">Email:</span> {studentEmail}
                    </p>
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setDeleteDialogOpen(false)}
                      className="flex-1 py-3 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleContinueWithWhatsApp}
                      className="flex-1 py-3 px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>Continue with WhatsApp</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Step 2: Confirmation After Initiating WhatsApp Request */
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>

                  <div className="text-center space-y-2">
                    <h2
                      id="delete-account-dialog-title"
                      className="text-base sm:text-lg font-extrabold text-stone-900"
                    >
                      Deletion Request Initiated via WhatsApp
                    </h2>
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      Please send the pre-filled message in WhatsApp to <strong>+91 7002958511</strong>. Your account has <strong>not</strong> been automatically deleted.
                    </p>
                    <p className="text-xs text-stone-500 leading-relaxed bg-stone-50 border border-stone-200 rounded-xl p-3 text-left">
                      Account deletion will happen only after admin verification and approval. Once verified, your Firebase Authentication account and associated personal data will be deleted as applicable, while respecting legal and financial record-retention requirements.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <a
                      href={deletionWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>Open WhatsApp Again</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteDialogOpen(false);
                        setDeletionInitiated(false);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Notifications & Announcements Sheet */}
      {notificationsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-stone-950/60 backdrop-blur-[2px]"
              onClick={() => setNotificationsOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Notifications and Announcements"
              className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden"
            >
              <div className="bg-red-700 text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Bell className="w-5 h-5" />
                  <div>
                    <h2 className="text-sm font-extrabold">Notifications</h2>
                    <p className="text-[11px] text-red-100">Latest updates and announcements</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                  className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto">
                <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-200/80 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-red-700 shrink-0" />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">
                      {examTitle} Announcement
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-stone-800 leading-relaxed font-medium">
                    {announcementText}
                  </p>
                </div>

                {settings?.banner?.title && (
                  <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-1">
                    <p className="text-xs font-extrabold text-stone-900">
                      {settings.banner.title}
                    </p>
                    {settings.banner.subtitle && (
                      <p className="text-xs text-stone-600 leading-relaxed">
                        {settings.banner.subtitle}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setNotificationsOpen(false);
                    onNavigate('browse');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  Explore Study Notes
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Saved Items Sheet */}
      {savedItemsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-stone-950/60 backdrop-blur-[2px]"
              onClick={() => setSavedItemsOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Saved Items"
              className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden"
            >
              <div className="bg-red-700 text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Bookmark className="w-5 h-5" />
                  <div>
                    <h2 className="text-sm font-extrabold">Saved Items</h2>
                    <p className="text-[11px] text-red-100">Favourite notes and materials</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSavedItemsOpen(false)}
                  aria-label="Close saved items"
                  className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {lastReading?.title ? (
                  <div className="p-3.5 rounded-2xl bg-red-50/60 border border-red-200/80 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                      Recently Opened Material
                    </p>
                    <p className="text-sm font-extrabold text-stone-900">
                      {lastReading.title}
                    </p>
                    {(lastReading.classLevel || lastReading.subject) && (
                      <p className="text-xs text-stone-600">
                        {[lastReading.classLevel, lastReading.subject].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSavedItemsOpen(false);
                        onNavigate('purchases');
                      }}
                      className="mt-2 px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                    >
                      Open My Library
                    </button>
                  </div>
                ) : (
                  <div className="py-5 text-center space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                      <Bookmark className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-stone-900">No Saved Items Yet</p>
                    <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
                      Browse study notes, free PDFs, and your purchased materials to access them quickly anytime.
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSavedItemsOpen(false);
                      onNavigate('free-pdfs');
                    }}
                    className="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Free PDFs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSavedItemsOpen(false);
                      onNavigate('browse');
                    }}
                    className="py-2.5 px-3 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Browse Notes
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
