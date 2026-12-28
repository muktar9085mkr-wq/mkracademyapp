import React, { useState, useEffect } from 'react';
import {
  Home,
  BookOpen,
  ShoppingBag,
  User,
  ShieldCheck,
  Search,
  X,
  Sparkles,
  FileText,
  Phone
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppPublicSettings } from '../../types';
import {
  DEFAULT_APP_LOGO_PATH,
  formatWhatsAppDigits,
  getEffectiveAnnouncement,
  getEffectiveExamTitle,
  resolveLogoImageUrl
} from '../../services/settingsService';
import { BrandLogo } from './BrandLogo';
import { PolicyType } from './PolicyModal';
import { ThreeDotMenu } from './ThreeDotMenu';

interface NavbarProps {
  currentView: string;
  onNavigate: (view: string, filterParam?: any) => void;
  onOpenAuth: (initialMode?: 'login' | 'register') => void;
  onOpenProfile: () => void;
  onOpenPolicy?: (type: PolicyType) => void;
  purchaseCount: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onExecuteSearch: () => void;
  settings?: AppPublicSettings | null;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  onOpenAuth,
  onOpenProfile,
  onOpenPolicy,
  purchaseCount,
  searchQuery,
  onSearchChange,
  onExecuteSearch,
  settings
}) => {
  const { user, profile, isAdmin, isStaffAdmin } = useAuth();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileLogoError, setMobileLogoError] = useState(false);

  const displayMobileNumber =
    settings?.social?.supportPhone || settings?.social?.whatsapp || '+91 70029 58511';
  const contactNumberClean = displayMobileNumber.replace(/\s+/g, '');
  const whatsappDigits = formatWhatsAppDigits(settings?.social?.whatsapp || settings?.social?.supportPhone);
  const examTitle = getEffectiveExamTitle(settings);
  const announcementText = getEffectiveAnnouncement(settings);
  const hideMobileBottomNav = currentView === 'product-details' || currentView === 'checkout';
  const mobileLogoUrl = resolveLogoImageUrl(settings?.logo?.imageUrl?.trim() || DEFAULT_APP_LOGO_PATH);
  const brandTitle = `${settings?.logo?.text?.trim() || 'MKR'} ${settings?.logo?.highlightText?.trim() || 'ACADEMY'}`;

  useEffect(() => {
    setMobileLogoError(false);
  }, [mobileLogoUrl]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onExecuteSearch();
    setMobileSearchOpen(false);
  };

  // Close search popup when Escape key is pressed
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
    <header className="w-full max-w-full sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200 shadow-xs select-none">
      {/* Top Notification Strip (Desktop Only — Crisp White Surface) */}
      <div className="hidden md:flex w-full bg-white text-stone-700 border-b border-stone-200 text-xs py-1.5 px-3 sm:px-4 font-medium items-center justify-between overflow-hidden">
        <div className="flex items-center space-x-2 min-w-0 flex-1">
          <span className="bg-red-700 text-white text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded shrink-0">
            {examTitle}
          </span>
          <span className="truncate text-[11px] sm:text-xs text-stone-600 min-w-0">
            {announcementText}
          </span>
        </div>
        <div className="hidden sm:flex items-center space-x-3 text-[11px] text-stone-500 shrink-0 ml-2">
          <span>Assamese & English Medium</span>
          <span className="text-stone-300">|</span>
          <a
            href="#contact"
            onClick={(e) => {
              e.preventDefault();
              if (onOpenPolicy) {
                onOpenPolicy('contact');
              } else {
                onNavigate('policy');
              }
            }}
            className="text-stone-700 hover:text-red-700 font-semibold transition-colors"
          >
            Help & Support
          </a>
        </div>
      </div>

      {/* Main Brand & Actions Header (Desktop Only: hidden md:block) */}
      <div className="hidden md:block w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-18 gap-2 sm:gap-4">
          
          {/* Logo & Brand Name */}
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center text-left focus:outline-none min-w-0 shrink cursor-pointer"
            aria-label="MKR Academy Home"
          >
            <BrandLogo settings={settings?.logo} variant="dark" size="md" />
          </button>

          {/* Search Bar - Desktop */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex flex-1 max-w-md relative items-center"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes by subject, chapter, or exam..."
              className="w-full bg-stone-100 hover:bg-stone-50 focus:bg-white text-stone-900 placeholder-stone-400 text-sm rounded-full pl-10 pr-10 py-2.5 border border-stone-200 focus:border-red-600 focus:outline-none transition-all"
            />
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-3 text-stone-400 hover:text-stone-600 text-xs"
              >
                Clear
              </button>
            )}
          </form>

          {/* Navigation Links - Desktop */}
          <nav className="flex items-center space-x-1 sm:space-x-2">
            <button
              onClick={() => onNavigate('home')}
              className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                currentView === 'home'
                  ? 'bg-red-50 text-red-700'
                  : 'text-stone-700 hover:text-red-700 hover:bg-stone-50'
              }`}
            >
              Home
            </button>

            <button
              onClick={() => onNavigate('browse')}
              className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                currentView === 'browse'
                  ? 'bg-red-50 text-red-700'
                  : 'text-stone-700 hover:text-red-700 hover:bg-stone-50'
              }`}
            >
              Study Notes
            </button>

            <button
              onClick={() => onNavigate('free-pdfs')}
              className={`flex items-center space-x-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                currentView === 'free-pdfs'
                  ? 'bg-emerald-50 text-emerald-800 font-bold'
                  : 'text-stone-700 hover:text-emerald-700 hover:bg-emerald-50/50'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>Free PDFs</span>
              <span className="bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase leading-none">
                Free
              </span>
            </button>

            <button
              onClick={() => onNavigate('previous-papers')}
              className={`flex items-center space-x-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                currentView === 'previous-papers'
                  ? 'bg-red-50 text-red-700 font-bold'
                  : 'text-stone-700 hover:text-red-700 hover:bg-stone-50'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              <span>PYQs</span>
            </button>

            {/* My Purchases Button */}
            <button
              onClick={() => onNavigate('purchases')}
              className={`relative flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                currentView === 'purchases'
                  ? 'bg-red-50 text-red-700'
                  : 'text-stone-700 hover:text-red-700 hover:bg-stone-50'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>My Purchases</span>
              {purchaseCount > 0 && (
                <span className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full min-w-4 text-center">
                  {purchaseCount}
                </span>
              )}
            </button>

            {/* Admin Link */}
            {isAdmin && (
              <button
                onClick={() => onNavigate('admin')}
                className={`flex items-center space-x-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  currentView === 'admin'
                    ? 'bg-stone-900 text-white'
                    : 'bg-red-100 text-red-800 hover:bg-red-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            )}

            {/* Staff Panel Switcher (active staff_admin only) */}
            {isStaffAdmin && !isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className={`flex items-center space-x-1 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentView === 'staff'
                    ? 'bg-stone-900 text-white'
                    : 'bg-red-100 text-red-800 hover:bg-red-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Staff Panel</span>
              </button>
            )}

            {/* Profile & Account Controls (Header) */}
            <div className="flex items-center space-x-2">
              {user ? (
                <button
                  onClick={() => onNavigate('profile')}
                  type="button"
                  aria-label="Student Profile Page"
                  className={`flex items-center space-x-1.5 sm:space-x-2 p-1 sm:px-3 sm:py-1.5 rounded-xl border transition-all cursor-pointer ${
                    currentView === 'profile'
                      ? 'bg-red-50 border-red-300 text-red-800'
                      : 'bg-white hover:bg-stone-100 text-stone-800 border-stone-200'
                  }`}
                  title="My Profile"
                >
                  <div className="w-7 h-7 rounded-full bg-red-700 text-white flex items-center justify-center font-bold text-xs uppercase shadow-xs">
                    {(profile?.displayName || user.displayName || user.email || 'S')[0]}
                  </div>
                  <span className="hidden md:inline text-xs sm:text-sm font-semibold max-w-[110px] truncate">
                    {profile?.displayName || user.displayName || 'Profile'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center space-x-1.5 sm:space-x-2">
                  <button
                    onClick={() => onOpenAuth('login')}
                    className={`px-3 py-1.5 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer ${
                      currentView === 'auth'
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    Log In
                  </button>
                  <button
                    onClick={() => onOpenAuth('register')}
                    className="px-3 py-1.5 text-xs sm:text-sm font-bold bg-red-700 hover:bg-red-800 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    Sign Up
                  </button>
                </div>
              )}
              <ThreeDotMenu
                variant="desktop"
                currentView={currentView}
                purchaseCount={purchaseCount}
                settings={settings}
                onNavigate={onNavigate}
                onOpenProfile={onOpenProfile}
                onOpenAuth={onOpenAuth}
                onOpenPolicy={onOpenPolicy}
              />
            </div>
          </nav>
        </div>
      </div>

      {/* ==============================================================
          MOBILE RED HEADER (Mobile Only: md:hidden)
          Hamburger, Dynamic App Logo from Admin Panel, MKR ACADEMY Name,
          Configured Mobile Number, and Search Icon.
          ============================================================== */}
      <div className="md:hidden bg-red-700 text-white px-3 py-2.5 shadow-md flex items-center justify-between gap-2 border-b border-red-800">
        {/* Left: Existing Menu Icon (beside Logo, Name & Mobile Number) -> Opens Student Account Menu */}
        <ThreeDotMenu
          variant="mobile"
          triggerIcon="menu"
          currentView={currentView}
          purchaseCount={purchaseCount}
          settings={settings}
          onNavigate={onNavigate}
          onOpenProfile={onOpenProfile}
          onOpenAuth={onOpenAuth}
          onOpenPolicy={onOpenPolicy}
        />

        {/* Center-Left: Dynamic Logo, Brand Name & Configured Mobile Number */}
        <div
          onClick={() => onNavigate('home')}
          className="flex items-center space-x-2 min-w-0 flex-1 cursor-pointer"
        >
          <div className="h-9 w-auto min-w-9 max-w-[72px] rounded-lg bg-white/10 border border-white/25 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
            {!mobileLogoError ? (
              <img
                src={mobileLogoUrl}
                alt={brandTitle}
                referrerPolicy="no-referrer"
                onError={() => setMobileLogoError(true)}
                className="h-full w-auto max-w-full object-contain"
              />
            ) : (
              <BookOpen className="w-5 h-5 text-white" />
            )}
          </div>

          <div className="flex flex-col min-w-0 leading-tight">
            <span className="font-black text-sm tracking-tight text-white uppercase truncate">
              {brandTitle}
            </span>
            {/* Display configured mobile number instead of tagline */}
            <a
              href={`tel:${contactNumberClean}`}
              onClick={(e) => e.stopPropagation()}
              className="text-[10.5px] text-red-100 font-semibold tracking-wide flex items-center space-x-1 hover:text-white transition-colors truncate"
              title="Click to call MKR Academy"
            >
              <Phone className="w-2.5 h-2.5 shrink-0 text-red-200" />
              <span>{displayMobileNumber}</span>
            </a>
          </div>
        </div>

        {/* Right: Quick Staff Panel Switcher (staff only) + Search Icon */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isStaffAdmin && !isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              aria-label="Open Staff Panel"
              className="px-2 py-1 rounded-lg bg-white text-red-800 hover:bg-red-50 active:bg-red-100 text-[11px] font-extrabold flex items-center gap-1 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Staff</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
            className={`p-1.5 rounded-lg text-white hover:bg-red-800 active:bg-red-900 transition-colors cursor-pointer relative ${
              mobileSearchOpen ? 'bg-red-800 ring-1 ring-white/30' : ''
            }`}
            aria-label="Search study notes"
          >
            <Search className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Expandable Mobile Search Box (when search icon is tapped) */}
      {mobileSearchOpen && (
        <div className="md:hidden p-2.5 bg-stone-50 border-b border-stone-200 animate-in fade-in slide-in-from-top-1 duration-150">
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes, chapters, exams..."
              className="w-full bg-white text-stone-900 placeholder-stone-400 text-xs rounded-xl pl-8 pr-12 py-2 border border-stone-300 focus:outline-none focus:border-red-600 shadow-xs"
            />
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1.5 text-stone-400 hover:text-stone-600 text-xs py-0.5 px-1 font-medium"
              >
                Clear
              </button>
            )}
          </form>
        </div>
      )}

    </header>

      {/* ==============================================================
          FIXED MOBILE BOTTOM NAVIGATION BAR (Mobile Only: md:hidden)
          Rendered outside <header> so backdrop-filter never traps position: fixed.
          Exactly 5 items:
          1. Home
          2. Notes
          3. Free PDFs (Green "FREE" badge above icon)
          4. Purchases (Red badge for purchase count)
          5. Profile
          ============================================================== */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Mobile bottom navigation"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            paddingBottom: 'env(safe-area-inset-bottom, 0px)'
          }}
          className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-stone-200 shadow-[0_-4px_18px_rgba(0,0,0,0.09)] md:hidden select-none pb-safe"
        >
          <div className="grid grid-cols-5 items-center w-full max-w-lg mx-auto min-h-[68px] py-1.5 px-2 gap-1">
            {/* 1. Home */}
            <button
              onClick={() => onNavigate('home')}
              type="button"
              aria-label="Home"
              className={`flex flex-col items-center justify-center py-1.5 px-1 min-h-[54px] rounded-xl text-xs leading-tight transition-colors cursor-pointer active:bg-stone-100 ${
                currentView === 'home'
                  ? 'text-red-700 font-bold'
                  : 'text-stone-600 hover:text-stone-900 font-medium'
              }`}
            >
              <Home className={`w-6 h-6 transition-transform ${currentView === 'home' ? 'text-red-700 scale-105' : 'text-stone-500'}`} />
              <span className="mt-1 whitespace-nowrap">Home</span>
            </button>

            {/* 2. Notes */}
            <button
              onClick={() => onNavigate('browse')}
              type="button"
              aria-label="Notes"
              className={`flex flex-col items-center justify-center py-1.5 px-1 min-h-[54px] rounded-xl text-xs leading-tight transition-colors cursor-pointer active:bg-stone-100 ${
                currentView === 'browse'
                  ? 'text-red-700 font-bold'
                  : 'text-stone-600 hover:text-stone-900 font-medium'
              }`}
            >
              <BookOpen className={`w-6 h-6 transition-transform ${currentView === 'browse' ? 'text-red-700 scale-105' : 'text-stone-500'}`} />
              <span className="mt-1 whitespace-nowrap">Notes</span>
            </button>

            {/* 3. Free PDFs with Green "FREE" badge above icon */}
            <button
              onClick={() => onNavigate('free-pdfs')}
              type="button"
              aria-label="Free PDFs"
              className={`flex flex-col items-center justify-center py-1.5 px-1 min-h-[54px] rounded-xl text-xs leading-tight transition-colors cursor-pointer relative active:bg-stone-100 ${
                currentView === 'free-pdfs'
                  ? 'text-emerald-700 font-bold'
                  : 'text-stone-600 hover:text-stone-900 font-medium'
              }`}
            >
              <span className="bg-emerald-600 text-white text-[8.5px] font-black px-1.5 py-0.5 rounded-full uppercase leading-none shadow-xs -mt-1.5 mb-0.5">
                FREE
              </span>
              <Sparkles className={`w-6 h-6 transition-transform ${currentView === 'free-pdfs' ? 'text-emerald-600 scale-105' : 'text-stone-500'}`} />
              <span className="mt-0.5 whitespace-nowrap">Free PDFs</span>
            </button>

            {/* 4. Purchases with Red notification badge */}
            <button
              onClick={() => onNavigate('purchases')}
              type="button"
              aria-label="My Purchases"
              className={`flex flex-col items-center justify-center py-1.5 px-1 min-h-[54px] rounded-xl text-xs leading-tight transition-colors cursor-pointer relative active:bg-stone-100 ${
                currentView === 'purchases'
                  ? 'text-red-700 font-bold'
                  : 'text-stone-600 hover:text-stone-900 font-medium'
              }`}
            >
              <div className="relative">
                <ShoppingBag className={`w-6 h-6 transition-transform ${currentView === 'purchases' ? 'text-red-700 scale-105' : 'text-stone-500'}`} />
                {purchaseCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 bg-red-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-xs">
                    {purchaseCount > 9 ? '9+' : purchaseCount}
                  </span>
                )}
              </div>
              <span className="mt-1 whitespace-nowrap">Purchases</span>
            </button>

            {/* 5. Profile */}
            <button
              onClick={() => onNavigate('profile')}
              type="button"
              aria-label="Profile"
              className={`flex flex-col items-center justify-center py-1.5 px-1 min-h-[54px] rounded-xl text-xs leading-tight transition-colors cursor-pointer active:bg-stone-100 ${
                currentView === 'profile'
                  ? 'text-red-700 font-bold'
                  : 'text-stone-600 hover:text-stone-900 font-medium'
              }`}
            >
              <User className={`w-6 h-6 transition-transform ${currentView === 'profile' ? 'text-red-700 scale-105' : 'text-stone-500'}`} />
              <span className="mt-1 whitespace-nowrap">Profile</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
};
