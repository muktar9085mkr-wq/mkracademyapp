import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  UserPlus,
  UserCheck,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShoppingBag,
  Copy,
  Check,
  MessageCircle,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Phone,
  Mail,
  User
} from 'lucide-react';
import { Product, UserProfile } from '../../types';
import { getAllProductsAdmin } from '../../services/productService';
import {
  generateTemporaryPassword,
  findStudentByEmailAdmin,
  createStudentAccountAsAdmin,
  getStudentActiveProductIdsAdmin,
  grantManualProductsAdmin,
  buildStudentWhatsAppShareUrl,
  normalizeEmail,
  isValidEmail
} from '../../services/adminStudentService';
import { logStaffActivity } from '../../services/staffService';

interface AdminCreateStudentPurchaseModalProps {
  isOpen?: boolean;
  onClose: () => void;
  products: Product[];
  adminEmail: string;
  actorUid?: string;
  actorName?: string;
  actorRole?: 'super_admin' | 'staff_admin';
  onComplete?: () => void;
  variant?: 'page' | 'modal';
}

type ModalStep = 'check' | 'create' | 'assign' | 'share';

export const AdminCreateStudentPurchaseModal: React.FC<AdminCreateStudentPurchaseModalProps> = ({
  isOpen = true,
  onClose,
  products: initialProducts,
  adminEmail,
  actorUid,
  actorName,
  actorRole = 'super_admin',
  onComplete,
  variant = 'page'
}) => {
  const [step, setStep] = useState<ModalStep>('check');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Check student
  const [emailInput, setEmailInput] = useState('');
  const [foundStudent, setFoundStudent] = useState<UserProfile | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  // Step 2: Create account (temporary password lives ONLY in React memory)
  const [studentName, setStudentName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [wasNewlyCreated, setWasNewlyCreated] = useState(false);

  // Step 3: Assign products
  const [activeStudent, setActiveStudent] = useState<UserProfile | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>(initialProducts);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [ownedProductIds, setOwnedProductIds] = useState<Set<string>>(new Set());
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [productSearch, setProductSearch] = useState('');
  const [paymentAmountInput, setPaymentAmountInput] = useState('');
  const [paymentRefInput, setPaymentRefInput] = useState('');
  const [assignRemark, setAssignRemark] = useState('');

  // Step 4: Share summary
  const [assignedProducts, setAssignedProducts] = useState<Product[]>([]);
  const [skippedProducts, setSkippedProducts] = useState<Product[]>([]);
  const [grantedTotalRupees, setGrantedTotalRupees] = useState<number>(0);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';

  // Wipe all sensitive in-memory state when closed or unmounted
  const resetState = () => {
    setStep('check');
    setBusy(false);
    setError(null);
    setEmailInput('');
    setFoundStudent(null);
    setCheckedOnce(false);
    setStudentName('');
    setPhoneInput('');
    setTempPassword('');
    setShowPassword(true);
    setWasNewlyCreated(false);
    setActiveStudent(null);
    setOwnedProductIds(new Set());
    setSelectedProductIds(new Set());
    setProductSearch('');
    setPaymentAmountInput('');
    setPaymentRefInput('');
    setAssignRemark('');
    setAssignedProducts([]);
    setSkippedProducts([]);
    setGrantedTotalRupees(0);
    setCopiedField(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetState();
    } else if (initialProducts.length > 0) {
      setCatalogProducts(initialProducts);
    }
    return () => {
      // Ensure temp password never lingers in memory after unmount
      setTempPassword('');
    };
  }, [isOpen, initialProducts]);

  // Close on Escape only when rendered as a modal popup
  useEffect(() => {
    if (!isOpen || variant === 'page') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, variant, busy, onClose]);

  const loadProductsAndOwned = async (studentUid: string) => {
    setCatalogLoading(true);
    try {
      const [fetchedProducts, ownedIds] = await Promise.all([
        initialProducts.length > 0 ? Promise.resolve(initialProducts) : getAllProductsAdmin(),
        getStudentActiveProductIdsAdmin(studentUid)
      ]);
      setCatalogProducts(fetchedProducts.filter((p) => !p.isFree));
      setOwnedProductIds(ownedIds);
    } catch (err: any) {
      setError(err?.message || 'Could not load products from Firestore.');
    } finally {
      setCatalogLoading(false);
    }
  };

  const handleCheckStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeEmail(emailInput);
    if (!isValidEmail(normalized)) {
      setError('Please enter a valid student Gmail address.');
      return;
    }

    setBusy(true);
    try {
      const existing = await findStudentByEmailAdmin(normalized);
      setCheckedOnce(true);
      setFoundStudent(existing);
      if (!existing) {
        setEmailInput(normalized);
        setTempPassword(generateTemporaryPassword(12));
        setStep('create');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to check student email.');
    } finally {
      setBusy(false);
    }
  };

  const handleUseExistingStudent = async () => {
    if (!foundStudent) return;
    setError(null);
    setWasNewlyCreated(false);
    setTempPassword(''); // Never expose or fabricate password for existing users
    setActiveStudent(foundStudent);
    setStep('assign');
    await loadProductsAndOwned(foundStudent.uid);
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await createStudentAccountAsAdmin({
        name: studentName,
        email: emailInput,
        phoneNumber: phoneInput,
        temporaryPassword: tempPassword,
        adminEmail,
        actorUid,
        actorName,
        actorRole
      });

      setActiveStudent(result.student);
      setWasNewlyCreated(true);
      setStep('assign');
      await loadProductsAndOwned(result.student.uid);
    } catch (err: any) {
      if (err?.code === 'mkr/student-already-exists' && err?.existingStudent) {
        setFoundStudent(err.existingStudent);
        setCheckedOnce(true);
        setStep('check');
        setError('This Gmail already belongs to an existing student account. Shown below.');
      } else {
        setError(err?.message || 'Could not create the student account.');
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleProduct = (productId: string) => {
    if (ownedProductIds.has(productId)) return;
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = catalogProducts.filter((p) => !p.isFree);
    if (!q) return list;
    return list.filter(
      (p) =>
        p.title?.toLowerCase().includes(q) ||
        p.subject?.toLowerCase().includes(q) ||
        p.classLevel?.toLowerCase().includes(q)
    );
  }, [catalogProducts, productSearch]);

  const selectedCatalogTotalRupees = useMemo(() => {
    return Math.round(
      catalogProducts
        .filter((p) => selectedProductIds.has(p.id))
        .reduce((sum, p) => sum + Number(p.sellingPricePaise || 0), 0) / 100
    );
  }, [catalogProducts, selectedProductIds]);

  const handleGrantProducts = async () => {
    if (!activeStudent) return;
    setError(null);
    const chosen = catalogProducts.filter((p) => selectedProductIds.has(p.id));
    if (chosen.length === 0) {
      setError('Select at least one note/product to grant manual access.');
      return;
    }

    const parsedAmount = paymentAmountInput.trim() === '' ? undefined : Number(paymentAmountInput);
    if (parsedAmount !== undefined && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
      setError('Please enter a valid payment amount (0 or higher).');
      return;
    }

    setBusy(true);
    try {
      const res = await grantManualProductsAdmin({
        student: activeStudent,
        products: chosen,
        adminEmail,
        actorUid,
        actorName,
        actorRole,
        paymentReference: paymentRefInput,
        customTotalAmountRupees: parsedAmount,
        remark: assignRemark
      });
      setAssignedProducts(res.grantedProducts);
      setSkippedProducts(res.skippedProducts);
      setGrantedTotalRupees(Math.round(res.totalAmountPaise / 100));
      setStep('share');
      onComplete?.();
    } catch (err: any) {
      setError(err?.message || 'Could not grant manual purchase access.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (field: 'email' | 'password', value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2500);
    } catch {
      setError('Clipboard copy failed. Please copy the value manually.');
    }
  };

  const whatsappUrl = activeStudent
    ? buildStudentWhatsAppShareUrl({
        studentName: activeStudent.displayName || studentName,
        email: activeStudent.email,
        temporaryPassword: wasNewlyCreated ? tempPassword : null,
        phoneNumber: activeStudent.phoneNumber || phoneInput,
        assignedTitles: assignedProducts.map((p) => p.title),
        siteUrl
      })
    : '#';

  if (!isOpen) return null;

  const steps: { id: ModalStep; label: string }[] = [
    { id: 'check', label: '1. Check' },
    { id: 'create', label: '2. Account' },
    { id: 'assign', label: '3. Notes' },
    { id: 'share', label: '4. Share' }
  ];
  const currentIdx = steps.findIndex((s) => s.id === step);

  const isPage = variant === 'page';

  const cardContent = (
    <div
      className={
        isPage
          ? 'bg-white rounded-2xl border border-stone-200/90 shadow-xs w-full overflow-hidden flex flex-col animate-in fade-in'
          : 'bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col'
      }
    >
      {/* Header */}
      <div
        className={
          isPage
            ? 'bg-gradient-to-r from-red-800 to-red-700 text-white px-5 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0'
            : 'bg-gradient-to-r from-red-800 to-red-700 text-white px-5 py-4 flex items-center justify-between shrink-0'
        }
      >
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold leading-tight">
              Create Student &amp; Manual Purchase
            </h2>
            <p className="text-xs text-red-100">
              Admin-safe provisioning (your admin session stays active)
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className={
            isPage
              ? 'px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shrink-0 self-start sm:self-auto'
              : 'w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer shrink-0'
          }
          aria-label={isPage ? 'Go back' : 'Close modal'}
        >
          {isPage ? (
            <>
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </>
          ) : (
            <X className="w-4 h-4" />
          )}
        </button>
      </div>

        {/* Stepper */}
        <div className="px-5 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
          {steps.map((s, idx) => {
            const isActive = s.id === step;
            const isDone = idx < currentIdx || (step === 'create' && false);
            return (
              <div
                key={s.id}
                className={`flex items-center space-x-1.5 text-[11px] font-bold whitespace-nowrap px-2.5 py-1 rounded-full ${
                  isActive
                    ? 'bg-red-700 text-white'
                    : isDone
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'text-stone-400'
                }`}
              >
                {isDone && !isActive && <CheckCircle2 className="w-3 h-3" />}
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: CHECK STUDENT */}
          {step === 'check' && (
            <form onSubmit={handleCheckStudent} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  Student Gmail Address
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        setCheckedOnce(false);
                        setFoundStudent(null);
                      }}
                      placeholder="student@gmail.com"
                      className="w-full pl-9 pr-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                      autoFocus
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                    <span>Check Student</span>
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 mt-1.5">
                  We will check whether this Gmail already has an MKR Academy profile. Existing students skip account creation to prevent duplicates.
                </p>
              </div>

              {checkedOnce && foundStudent && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="inline-block text-[10px] font-black uppercase tracking-wide text-emerald-700">
                          Existing Student Found
                        </span>
                        <h3 className="text-sm font-extrabold text-stone-900">
                          {foundStudent.displayName || 'Student'}
                        </h3>
                        <p className="text-xs font-mono text-stone-600">{foundStudent.email}</p>
                        {foundStudent.phoneNumber && (
                          <p className="text-[11px] font-mono text-stone-500">
                            +91 {foundStudent.phoneNumber}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleUseExistingStudent}
                    className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <span>Continue to Select Notes</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </form>
          )}

          {/* STEP 2: CREATE NEW STUDENT ACCOUNT */}
          {step === 'create' && (
            <form onSubmit={handleCreateStudent} className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                No existing profile found for <strong>{emailInput}</strong>. Create a new student account below, then assign their notes.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Student Full Name <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="e.g. Rahul Das"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Mobile Number (Optional, for WhatsApp)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="10-digit WhatsApp number"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 font-mono focus:outline-none focus:border-red-600 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Gmail Address <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 font-mono focus:outline-none focus:border-red-600 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-stone-700 flex items-center space-x-1">
                    <KeyRound className="w-3.5 h-3.5 text-red-600" />
                    <span>Temporary Password <span className="text-red-600">*</span></span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setTempPassword(generateTemporaryPassword(12))}
                    className="text-[11px] font-bold text-red-700 hover:text-red-800 flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Generate Strong Password</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-3 pr-10 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm font-mono text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-700 p-0.5 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 mt-1 flex items-center space-x-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Never stored in Firestore. Student will be asked to set a new password on first login.</span>
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setStep('check');
                  }}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold flex items-center space-x-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>{busy ? 'Creating Account...' : 'Create Account & Select Notes'}</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: ASSIGN PRODUCTS */}
          {step === 'assign' && activeStudent && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-extrabold text-stone-900 truncate">
                      {activeStudent.displayName || 'Student'}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        wasNewlyCreated
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {wasNewlyCreated ? 'New Account Created' : 'Existing Student'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-stone-500 truncate">{activeStudent.email}</p>
                </div>
                <span className="text-[11px] font-bold text-red-700 shrink-0">
                  {selectedProductIds.size} selected
                </span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search notes by title or subject..."
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                />
              </div>

              {catalogLoading ? (
                <div className="py-10 text-center text-xs text-stone-500 flex items-center justify-center space-x-2">
                  <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                  <span>Loading products...</span>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-500 border border-dashed border-stone-300 rounded-2xl">
                  No paid notes/products found matching your search.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {filteredProducts.map((product) => {
                    const alreadyOwned = ownedProductIds.has(product.id);
                    const checked = selectedProductIds.has(product.id);
                    const priceRupees = Math.round((product.sellingPricePaise || 0) / 100);
                    return (
                      <label
                        key={product.id}
                        className={`flex items-center space-x-3 p-3 rounded-xl border transition-colors ${
                          alreadyOwned
                            ? 'bg-emerald-50/50 border-emerald-200 opacity-80 cursor-not-allowed'
                            : checked
                            ? 'bg-red-50 border-red-400 cursor-pointer'
                            : 'bg-white border-stone-200 hover:bg-stone-50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={alreadyOwned}
                          checked={alreadyOwned || checked}
                          onChange={() => toggleProduct(product.id)}
                          className="w-4 h-4 accent-red-700 shrink-0"
                        />
                        {product.coverImagePath ? (
                          <img
                            src={product.coverImagePath}
                            alt=""
                            className="w-9 h-11 rounded-lg object-cover border border-stone-200 shrink-0 bg-stone-100"
                          />
                        ) : (
                          <div className="w-9 h-11 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                            <ShoppingBag className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-stone-900 truncate">
                            {product.title}
                          </div>
                          <div className="text-[11px] text-stone-500 flex items-center space-x-2">
                            <span>{product.subject}</span>
                            {product.published === false && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 rounded">
                                Draft
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {alreadyOwned ? (
                            <span className="text-[10px] font-black uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                              Owned
                            </span>
                          ) : (
                            <span className="text-xs font-extrabold text-stone-900">
                              ₹{priceRupees}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Confirmed Payment Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paymentAmountInput}
                    onChange={(e) => setPaymentAmountInput(e.target.value)}
                    placeholder={`Default: ₹${selectedCatalogTotalRupees} (note price)`}
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 font-semibold focus:outline-none focus:border-red-600"
                  />
                  <p className="text-[10px] text-stone-500 mt-1">
                    Leave blank to automatically record ₹{selectedCatalogTotalRupees} in Admin revenue.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    UPI / Transaction Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={paymentRefInput}
                    onChange={(e) => setPaymentRefInput(e.target.value)}
                    placeholder="e.g. UTR 412345678901"
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 font-mono focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    Payment Note / Remark (Optional)
                  </label>
                  <input
                    type="text"
                    value={assignRemark}
                    onChange={(e) => setAssignRemark(e.target.value)}
                    placeholder="e.g. Paid via UPI directly / WhatsApp order"
                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                <span className="text-[11px] text-stone-500">
                  Saved against UID <code className="font-mono text-[10px]">{activeStudent.uid.slice(0, 8)}...</code>
                </span>
                <button
                  type="button"
                  disabled={busy || selectedProductIds.size === 0}
                  onClick={handleGrantProducts}
                  className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>
                    {busy ? 'Assigning...' : `Grant Access (${selectedProductIds.size})`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: WHATSAPP SHARING & CREDENTIALS */}
          {step === 'share' && activeStudent && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start space-x-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <h3 className="text-sm font-extrabold text-emerald-900">
                    {wasNewlyCreated
                      ? 'Student Account Created & Notes Assigned!'
                      : 'Manual Purchase Access Granted!'}
                  </h3>
                  <p className="text-xs text-emerald-800">
                    {assignedProducts.length} note(s) granted to <strong>{activeStudent.displayName}</strong>.
                    {skippedProducts.length > 0 && ` (${skippedProducts.length} already active, skipped)`}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Student Name</span>
                  <span className="font-bold text-stone-900">{activeStudent.displayName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Website URL</span>
                  <span className="font-mono text-stone-800 truncate">{siteUrl}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Gmail</span>
                  <span className="font-mono font-bold text-stone-900">{activeStudent.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Recorded Amount</span>
                  <span className="font-extrabold text-emerald-700">₹{grantedTotalRupees.toLocaleString('en-IN')}</span>
                </div>
                {paymentRefInput.trim() && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-500 font-semibold">Transaction Ref</span>
                    <span className="font-mono text-stone-800">{paymentRefInput.trim()}</span>
                  </div>
                )}
                {wasNewlyCreated && tempPassword && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200">
                    <span className="text-stone-500 font-semibold">Temporary Password</span>
                    <span className="font-mono font-extrabold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg select-all">
                      {tempPassword}
                    </span>
                  </div>
                )}
                {assignedProducts.length > 0 && (
                  <div className="pt-2 border-t border-stone-200">
                    <span className="text-stone-500 font-semibold block mb-1">Assigned Notes</span>
                    <ul className="space-y-1 text-stone-800 font-medium">
                      {assignedProducts.map((p) => (
                        <li key={p.id} className="flex items-center space-x-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">{p.title}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {wasNewlyCreated && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start space-x-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Copy or share the temporary password now. It is <strong>not saved</strong> anywhere and will be cleared when you leave this page. The student will be required to change it on first login.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (actorRole === 'staff_admin' && actorUid && activeStudent) {
                      logStaffActivity({
                        staffUid: actorUid,
                        staffEmail: adminEmail,
                        staffName: actorName,
                        action: 'whatsapp_shared',
                        studentUid: activeStudent.uid,
                        studentEmail: activeStudent.email,
                        studentName: activeStudent.displayName,
                        productTitles: assignedProducts.map((p) => p.title),
                        amountPaise: grantedTotalRupees * 100
                      }).catch(() => {});
                    }
                  }}
                  className="sm:col-span-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-2 shadow-sm transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Share Login Details on WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => handleCopy('email', activeStudent.email)}
                  className="py-2.5 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 font-bold text-xs flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  {copiedField === 'email' ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>Gmail Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Gmail</span>
                    </>
                  )}
                </button>

                {wasNewlyCreated && tempPassword && (
                  <button
                    type="button"
                    onClick={() => handleCopy('password', tempPassword)}
                    className="py-2.5 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 font-bold text-xs flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    {copiedField === 'password' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Password Copied</span>
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>Copy Temporary Password</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={resetState}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold cursor-pointer"
                >
                  Create / Assign Another Student
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
  );

  if (isPage) {
    return <div className="w-full max-w-4xl mx-auto">{cardContent}</div>;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Create Student Account and Assign Manual Purchase"
    >
      {cardContent}
    </div>
  );
};
