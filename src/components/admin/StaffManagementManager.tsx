import React, { useState, useEffect, useMemo } from 'react';
import {
  UserCog,
  UserPlus,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  MessageCircle,
  Activity,
  Phone,
  Mail,
  User,
  BarChart3
} from 'lucide-react';
import { Order, StaffAccount, StaffActivityLog } from '../../types';
import {
  getAllStaffAccounts,
  createStaffAccountAsSuperAdmin,
  setStaffActiveStatus,
  removeStaffAccess,
  sendStaffPasswordReset,
  getAllStaffActivityLogs,
  computeStaffSalesSummary,
  generateTemporaryPassword
} from '../../services/staffService';
import { StaffSalesBreakdownCard } from './StaffSalesBreakdownCard';
import { normalizeIndianPhone } from '../../services/adminStudentService';

interface StaffManagementManagerProps {
  orders: Order[];
  superAdminUid: string;
  superAdminEmail: string;
}

export const StaffManagementManager: React.FC<StaffManagementManagerProps> = ({
  orders,
  superAdminUid,
  superAdminEmail
}) => {
  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [activityLogs, setActivityLogs] = useState<StaffActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSubView, setActiveSubView] = useState<'roster' | 'create' | 'logs'>('roster');
  const [selectedStaffUid, setSelectedStaffUid] = useState<string | null>(null);

  // Create form state (temporary password lives ONLY in memory)
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateTemporaryPassword(12));
  const [showPassword, setShowPassword] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdResult, setCreatedResult] = useState<{ staff: StaffAccount; password: string } | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  // Action feedback & confirm state
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [staff, logs] = await Promise.all([
        getAllStaffAccounts(),
        getAllStaffActivityLogs(200)
      ]);
      setStaffList(staff);
      setActivityLogs(logs);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not load staff management data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => {
      // Clear any in-memory credentials on unmount
      setTempPassword('');
      setCreatedResult(null);
    };
  }, []);

  const overallManualSummary = useMemo(
    () => computeStaffSalesSummary(orders, { onlyManual: true, days: 14 }),
    [orders]
  );

  const staffSalesMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStaffSalesSummary>>();
    for (const s of staffList) {
      map.set(s.uid, computeStaffSalesSummary(orders, { staffUid: s.uid, onlyManual: true, days: 14 }));
    }
    return map;
  }, [staffList, orders]);

  const selectedStaff = staffList.find((s) => s.uid === selectedStaffUid) || null;
  const selectedStaffSummary = selectedStaff ? staffSalesMap.get(selectedStaff.uid) || null : null;

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const passwordSnapshot = tempPassword;
      const created = await createStaffAccountAsSuperAdmin({
        displayName: staffName,
        email: staffEmail,
        phoneNumber: staffPhone,
        temporaryPassword: passwordSnapshot,
        superAdminUid,
        superAdminEmail
      });
      setCreatedResult({ staff: created, password: passwordSnapshot });
      setStaffList((prev) => [created, ...prev]);
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setTempPassword(generateTemporaryPassword(12));
      showToast('success', `Staff Admin account created for ${created.displayName}.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to create staff admin account.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (staff: StaffAccount) => {
    setBusyUid(staff.uid);
    try {
      const next = !staff.active;
      await setStaffActiveStatus({ staff, active: next, superAdminEmail });
      setStaffList((prev) =>
        prev.map((s) => (s.uid === staff.uid ? { ...s, active: next } : s))
      );
      showToast(
        'success',
        `${staff.displayName} has been ${next ? 'activated' : 'deactivated'}. Access update is live immediately.`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Could not update staff status.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleResetPassword = async (staff: StaffAccount) => {
    setBusyUid(staff.uid);
    try {
      await sendStaffPasswordReset(staff.email, superAdminEmail);
      showToast('success', `Password reset link sent to ${staff.email}.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not send password reset email.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemoveStaff = async (staff: StaffAccount) => {
    setBusyUid(staff.uid);
    try {
      await removeStaffAccess({ staff, superAdminEmail });
      setStaffList((prev) => prev.filter((s) => s.uid !== staff.uid));
      if (selectedStaffUid === staff.uid) setSelectedStaffUid(null);
      setConfirmRemoveUid(null);
      showToast('success', `Staff admin access removed for ${staff.displayName}.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Could not remove staff access.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCopy = async (field: 'email' | 'password', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      showToast('error', 'Clipboard copy failed. Please copy manually.');
    }
  };

  const buildStaffWhatsAppUrl = (staff: StaffAccount, password: string) => {
    const msg = [
      `Hello ${staff.displayName},`,
      '',
      'Your MKR Academy Staff Admin account is ready.',
      `Login URL: ${siteUrl}/login`,
      `Staff Dashboard: ${siteUrl}/staff`,
      `Gmail: ${staff.email}`,
      `Temporary Password: ${password}`,
      '',
      'Please change your password right after your first login.'
    ].join('\n');
    const phone = normalizeIndianPhone(staff.phoneNumber);
    const encoded = encodeURIComponent(msg);
    return phone.length === 10
      ? `https://wa.me/91${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
  };

  const actionLabelMap: Record<StaffActivityLog['action'], string> = {
    student_created: 'Student Created',
    manual_purchase_granted: 'Notes Assigned',
    manual_purchase_revoked: 'Access Revoked',
    whatsapp_shared: 'WhatsApp Shared'
  };

  const actionBadgeClass: Record<StaffActivityLog['action'], string> = {
    student_created: 'bg-blue-50 text-blue-700 border-blue-200',
    manual_purchase_granted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    manual_purchase_revoked: 'bg-rose-50 text-rose-700 border-rose-200',
    whatsapp_shared: 'bg-teal-50 text-teal-700 border-teal-200'
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 flex items-center space-x-2">
              <UserCog className="w-5 h-5 text-red-700" />
              <span>Staff Management &amp; Limited Access</span>
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Create limited Staff Admin accounts who can only create students, approve manual notes purchases, and share login details on WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCreatedResult(null);
                setActiveSubView('create');
              }}
              className="px-3.5 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Staff Admin</span>
            </button>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-red-600' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Sub-view Switcher */}
        <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
          <button
            type="button"
            onClick={() => {
              setCreatedResult(null);
              setActiveSubView('roster');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              activeSubView === 'roster'
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Staff Accounts ({staffList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('create')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              activeSubView === 'create'
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Create Staff Account
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatedResult(null);
              setActiveSubView('logs');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer ${
              activeSubView === 'logs'
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Staff Activity Logs ({activityLogs.length})</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center space-x-2 border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Combined Manual Sales (Last 14 Days + Daily Selling) */}
      {activeSubView === 'roster' && (
        <StaffSalesBreakdownCard
          title="All Manual Approvals — 14-Day & Daily Sales"
          subtitle="Includes manual sales approved by both Super Admin and Staff Admins (already counted in main Admin Revenue alongside Razorpay orders)."
          summary={overallManualSummary}
        />
      )}

      {/* ROSTER VIEW */}
      {activeSubView === 'roster' && (
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center text-xs text-stone-500 flex items-center justify-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin text-red-700" />
              <span>Loading staff accounts...</span>
            </div>
          ) : staffList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-stone-300 p-10 text-center space-y-3">
              <UserCog className="w-10 h-10 text-stone-300 mx-auto" />
              <div>
                <h3 className="text-sm font-extrabold text-stone-900">No Staff Admin Accounts Yet</h3>
                <p className="text-xs text-stone-500 mt-1">
                  Create a limited Staff Admin account to let team members verify manual UPI orders and share login details without touching store settings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubView('create')}
                className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
              >
                + Create First Staff Admin
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {staffList.map((staff) => {
                const sales = staffSalesMap.get(staff.uid);
                const isSelected = selectedStaffUid === staff.uid;
                const isBusy = busyUid === staff.uid;
                const isConfirmingRemove = confirmRemoveUid === staff.uid;
                return (
                  <div
                    key={staff.uid}
                    className={`bg-white rounded-2xl border p-5 space-y-4 transition-colors ${
                      isSelected ? 'border-red-500 ring-1 ring-red-200' : 'border-stone-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-stone-900 truncate">
                            {staff.displayName}
                          </h3>
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              staff.active
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-stone-100 text-stone-500 border border-stone-200'
                            }`}
                          >
                            {staff.active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-stone-600 truncate mt-0.5">{staff.email}</p>
                        {staff.phoneNumber && (
                          <p className="text-[11px] font-mono text-stone-400">+91 {staff.phoneNumber}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedStaffUid(isSelected ? null : staff.uid)}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold flex items-center space-x-1 cursor-pointer shrink-0"
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-red-700" />
                        <span>{isSelected ? 'Hide Daily' : 'Daily Sales'}</span>
                      </button>
                    </div>

                    {/* Per-Staff 14-Day Sales Strip */}
                    <div className="grid grid-cols-3 gap-2 text-center bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                      <div>
                        <div className="text-[10px] font-bold text-stone-400 uppercase">Today</div>
                        <div className="text-sm font-black text-stone-900">{sales?.todayOrders ?? 0}</div>
                        <div className="text-[10px] font-semibold text-emerald-700">
                          ₹{(sales?.todayRevenueRupees ?? 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="border-x border-stone-200">
                        <div className="text-[10px] font-bold text-stone-400 uppercase">Last 14 Days</div>
                        <div className="text-sm font-black text-red-700">{sales?.totalOrders14d ?? 0}</div>
                        <div className="text-[10px] font-semibold text-emerald-700">
                          ₹{(sales?.totalRevenueRupees14d ?? 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-stone-400 uppercase">All-Time</div>
                        <div className="text-sm font-black text-stone-900">{sales?.allTimeOrders ?? 0}</div>
                        <div className="text-[10px] font-semibold text-stone-600">
                          ₹{(sales?.allTimeRevenueRupees ?? 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-100">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(staff)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center space-x-1 cursor-pointer border disabled:opacity-60 ${
                          staff.active
                            ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {staff.active ? <ShieldOff className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                        <span>{staff.active ? 'Deactivate' : 'Activate'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetPassword(staff)}
                        className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold flex items-center space-x-1 cursor-pointer disabled:opacity-60"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Reset Password</span>
                      </button>

                      {isConfirmingRemove ? (
                        <div className="flex items-center space-x-1 ml-auto">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveStaff(staff)}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRemoveUid(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-700 text-[11px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRemoveUid(staff.uid)}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold flex items-center space-x-1 cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selected Staff Detailed Daily Breakdown */}
          {selectedStaff && selectedStaffSummary && (
            <StaffSalesBreakdownCard
              title={`${selectedStaff.displayName} — Daily Selling (Last 14 Days)`}
              subtitle={`Manual orders approved by ${selectedStaff.email}`}
              summary={selectedStaffSummary}
            />
          )}
        </div>
      )}

      {/* CREATE STAFF ACCOUNT VIEW */}
      {activeSubView === 'create' && (
        <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-5 sm:p-6 max-w-2xl">
          {createdResult ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start space-x-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-extrabold text-emerald-900">Staff Admin Account Created!</h3>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Share the login details below with <strong>{createdResult.staff.displayName}</strong>. They will automatically land on the restricted Staff Dashboard after login and must change their password on first sign-in.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Login URL</span>
                  <span className="font-mono text-stone-800">{siteUrl}/login</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500 font-semibold">Gmail</span>
                  <span className="font-mono font-bold text-stone-900">{createdResult.staff.email}</span>
                </div>
                <div className="flex justify-between gap-2 pt-2 border-t border-stone-200">
                  <span className="text-stone-500 font-semibold">Temporary Password</span>
                  <span className="font-mono font-extrabold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg select-all">
                    {createdResult.password}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Copy or share this temporary password now. It is <strong>never stored</strong> in Firestore or logs and will be cleared when you leave this view.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={buildStaffWhatsAppUrl(createdResult.staff, createdResult.password)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm:col-span-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center space-x-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Share Staff Login on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy('email', createdResult.staff.email)}
                  className="py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  {copiedField === 'email' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedField === 'email' ? 'Gmail Copied' : 'Copy Gmail'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('password', createdResult.password)}
                  className="py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  {copiedField === 'password' ? <Check className="w-4 h-4 text-emerald-600" /> : <KeyRound className="w-4 h-4" />}
                  <span>{copiedField === 'password' ? 'Password Copied' : 'Copy Password'}</span>
                </button>
              </div>

              <div className="flex justify-end pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => {
                    setCreatedResult(null);
                    setActiveSubView('roster');
                  }}
                  className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer"
                >
                  Back to Staff Accounts
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div>
                <h3 className="text-base font-extrabold text-stone-900">Create New Staff Admin Account</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Staff members receive role <code className="font-mono font-bold text-stone-700">staff_admin</code> enforced by Firestore security rules. They cannot access analytics, Razorpay, products, or settings.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Staff Full Name <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="e.g. Amit Kalita"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    WhatsApp Phone (Optional)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm font-mono text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Staff Login Gmail <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="staffmember@gmail.com"
                    className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm font-mono text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-stone-700">
                    Temporary Password <span className="text-red-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setTempPassword(generateTemporaryPassword(12))}
                    className="text-[11px] font-bold text-red-700 hover:text-red-800 flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Generate</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full pl-3 pr-10 py-2 bg-stone-50 border border-stone-300 rounded-xl text-sm font-mono text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-stone-500 mt-1">
                  Never stored in Firestore. Staff will be required to change this password on first login.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setActiveSubView('roster')}
                  className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>{creating ? 'Creating...' : 'Create Staff Account'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* STAFF ACTIVITY LOGS VIEW */}
      {activeSubView === 'logs' && (
        <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900">Immutable Staff Activity Logs</h3>
              <p className="text-xs text-stone-500">Every student creation, manual purchase approval, revocation, and WhatsApp share.</p>
            </div>
          </div>

          {activityLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-400">
              No staff activity recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Student Gmail</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-right">Amount / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {activityLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4 whitespace-nowrap text-stone-600">
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-stone-900">{log.staffName || 'Staff'}</div>
                        <div className="text-[10px] font-mono text-stone-500">{log.staffEmail}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${actionBadgeClass[log.action]}`}>
                          {actionLabelMap[log.action]}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-700">
                        {log.studentEmail || '—'}
                      </td>
                      <td className="py-3 px-4 text-stone-700 max-w-xs truncate">
                        {log.productTitles && log.productTitles.length > 0
                          ? log.productTitles.join(', ')
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {typeof log.amountPaise === 'number' ? (
                          <div className="font-extrabold text-emerald-700">
                            ₹{Math.round(log.amountPaise / 100).toLocaleString('en-IN')}
                          </div>
                        ) : (
                          <span className="text-stone-400">—</span>
                        )}
                        {log.paymentReference && (
                          <div className="text-[10px] font-mono text-stone-500">{log.paymentReference}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
