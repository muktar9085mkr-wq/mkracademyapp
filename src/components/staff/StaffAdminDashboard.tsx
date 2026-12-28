import React, { useState, useEffect, useMemo } from 'react';
import {
  UserPlus,
  Search,
  MessageCircle,
  Copy,
  Check,
  LogOut,
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  Loader2,
  ShoppingBag,
  Activity,
  BarChart3,
  Ban,
  Mail,
  Phone,
  AlertCircle,
  CheckCircle2,
  Store
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../context/AuthContext';
import { Order, Product, Purchase, StaffActivityLog, UserProfile } from '../../types';
import { getPublishedProducts } from '../../services/productService';
import {
  findStudentByEmailAdmin,
  normalizeEmail,
  normalizeIndianPhone,
  revokeManualPurchaseAdmin
} from '../../services/adminStudentService';
import {
  computeStaffSalesSummary,
  getOwnManualOrders,
  getOwnStaffActivityLogs,
  logStaffActivity
} from '../../services/staffService';
import { AdminCreateStudentPurchaseModal } from '../admin/AdminCreateStudentPurchaseModal';
import { StaffSalesBreakdownCard } from '../admin/StaffSalesBreakdownCard';

interface StaffAdminDashboardProps {
  onBackToStore: () => void;
}

type StaffTab = 'overview' | 'create-assign' | 'student-lookup' | 'activity';

export const StaffAdminDashboard: React.FC<StaffAdminDashboardProps> = ({ onBackToStore }) => {
  const { user, staffProfile, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<StaffTab>('overview');
  const [products, setProducts] = useState<Product[]>([]);
  const [ownOrders, setOwnOrders] = useState<Order[]>([]);
  const [ownLogs, setOwnLogs] = useState<StaffActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Student Lookup state
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupStudent, setLookupStudent] = useState<UserProfile | null>(null);
  const [lookupPurchases, setLookupPurchases] = useState<Purchase[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const staffUid = user?.uid || '';
  const staffEmail = staffProfile?.email || user?.email || '';
  const staffName = staffProfile?.displayName || user?.displayName || 'Staff Admin';
  const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const showNotice = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadStaffData = async () => {
    if (!staffUid) return;
    setLoading(true);
    try {
      const [catalog, orders, logs] = await Promise.all([
        getPublishedProducts(),
        getOwnManualOrders(staffUid),
        getOwnStaffActivityLogs(staffUid, 100)
      ]);
      setProducts(catalog);
      setOwnOrders(orders);
      setOwnLogs(logs);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not load your staff dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStaffData();
  }, [staffUid]);

  const ownSalesSummary = useMemo(
    () => computeStaffSalesSummary(ownOrders, { staffUid, onlyManual: true, days: 14 }),
    [ownOrders, staffUid]
  );

  const handleLookupStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupStudent(null);
    setLookupPurchases([]);
    const normalized = normalizeEmail(lookupEmail);
    if (!normalized) {
      setLookupError('Please enter a student Gmail address.');
      return;
    }

    setLookupBusy(true);
    try {
      const student = await findStudentByEmailAdmin(normalized);
      if (!student) {
        setLookupError('No registered student found with this Gmail. Use "Create Student & Assign" to register them.');
        return;
      }
      setLookupStudent(student);
      const purSnap = await getDocs(
        query(collection(db, 'purchases'), where('uid', '==', student.uid))
      );
      const list = purSnap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Purchase))
        .sort((a, b) => new Date(b.purchasedAt || b.createdAt).getTime() - new Date(a.purchasedAt || a.createdAt).getTime());
      setLookupPurchases(list);
    } catch (err: any) {
      setLookupError(err?.message || 'Could not search student.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleRevokeOwnPurchase = async (purchase: Purchase) => {
    if (!lookupStudent) return;
    setRevokingId(purchase.id);
    try {
      await revokeManualPurchaseAdmin({
        purchaseId: purchase.id,
        productTitle: purchase.productTitle,
        studentUid: lookupStudent.uid,
        studentEmail: lookupStudent.email,
        adminEmail: staffEmail,
        actorUid: staffUid,
        actorName: staffName,
        actorRole: 'staff_admin',
        reason: 'Revoked by Staff Admin'
      });
      setLookupPurchases((prev) =>
        prev.map((p) =>
          p.id === purchase.id ? { ...p, entitlementStatus: 'revoked' } : p
        )
      );
      setConfirmRevokeId(null);
      showNotice('success', `Revoked access to "${purchase.productTitle}".`);
      loadStaffData();
    } catch (err: any) {
      showNotice('error', err?.message || 'You can only revoke manual purchases that you approved.');
    } finally {
      setRevokingId(null);
    }
  };

  const buildStudentWhatsApp = (student: UserProfile, mode: 'login' | 'payment' | 'notes') => {
    const activeNotes = lookupPurchases
      .filter((p) => p.entitlementStatus !== 'revoked')
      .map((p, idx) => `${idx + 1}. ${p.productTitle}`);

    let lines: string[] = [];
    if (mode === 'payment') {
      lines = [
        `Hello ${student.displayName || 'Student'},`,
        '',
        'To complete your MKR Academy notes order, please pay using our approved UPI payment details shared by our team and send the payment screenshot / UTR reference.',
        '',
        `Account Gmail: ${student.email}`,
        `Website: ${siteUrl}`
      ];
    } else if (mode === 'notes') {
      lines = [
        `Hello ${student.displayName || 'Student'},`,
        '',
        'Your assigned MKR Academy study materials are active inside My Purchases:',
        ...(activeNotes.length > 0 ? activeNotes : ['(No active notes assigned yet)']),
        '',
        `Website: ${siteUrl}/purchases`,
        `Login Gmail: ${student.email}`
      ];
    } else {
      lines = [
        `Hello ${student.displayName || 'Student'},`,
        '',
        'Here are your MKR Academy login details:',
        `Website: ${siteUrl}/login`,
        `Registered Gmail: ${student.email}`,
        'Use your password (or tap Forgot Password to reset it anytime).'
      ];
    }

    const encoded = encodeURIComponent(lines.join('\n'));
    const phone = normalizeIndianPhone(student.phoneNumber);
    return phone.length === 10
      ? `https://wa.me/91${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
  };

  const logWhatsAppClick = (student: UserProfile, label: string) => {
    logStaffActivity({
      staffUid,
      staffEmail,
      staffName,
      action: 'whatsapp_shared',
      studentUid: student.uid,
      studentEmail: student.email,
      studentName: student.displayName,
      remark: label
    }).catch(() => {});
  };

  const handleCopyGmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      showNotice('error', 'Clipboard copy failed.');
    }
  };

  const tabs: { id: StaffTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'My 14-Day Sales', icon: BarChart3 },
    { id: 'create-assign', label: 'Create Student & Assign', icon: UserPlus },
    { id: 'student-lookup', label: 'Student Lookup & WhatsApp', icon: Search },
    { id: 'activity', label: 'My Activity Log', icon: Activity }
  ];

  const actionLabel: Record<StaffActivityLog['action'], string> = {
    student_created: 'Student Created',
    manual_purchase_granted: 'Notes Assigned',
    manual_purchase_revoked: 'Access Revoked',
    whatsapp_shared: 'WhatsApp Shared'
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
      {/* Restricted Staff Header */}
      <header className="bg-gradient-to-r from-red-900 via-red-800 to-red-700 text-white shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h1 className="text-sm sm:text-base font-extrabold truncate">MKR Academy — Staff Panel</h1>
                <span className="text-[10px] font-black uppercase tracking-wide bg-white/20 px-2 py-0.5 rounded-full shrink-0">
                  Limited Access
                </span>
              </div>
              <p className="text-[11px] text-red-100 truncate">
                {staffName} ({staffEmail})
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={onBackToStore}
              className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap cursor-pointer transition-colors"
              aria-label="Switch to Store"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>Store</span>
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="px-3 py-1.5 rounded-xl bg-stone-900/40 hover:bg-stone-900/60 text-white text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Staff Navigation Strip */}
        <div className="border-t border-white/15 bg-black/10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1.5 py-2 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white text-red-800 shadow-xs'
                      : 'text-red-50 hover:bg-white/15'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold flex items-center space-x-2 border ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* TAB 1: MY 14-DAY SALES & DAILY SELLING */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-stone-900">
                  Welcome, {staffName}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  You can register students, approve manual UPI notes orders, and communicate via WhatsApp. Only your own manual sales are shown below.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('create-assign')}
                  className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>New Student / Assign</span>
                </button>
                <button
                  type="button"
                  onClick={loadStaffData}
                  disabled={loading}
                  className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-red-700' : ''}`} />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center text-xs text-stone-500 flex items-center justify-center space-x-2">
                <Loader2 className="w-4 h-4 animate-spin text-red-700" />
                <span>Loading your sales summary...</span>
              </div>
            ) : (
              <StaffSalesBreakdownCard
                title="My Manual Notes Sales — Last 14 Days"
                subtitle="Daily count & amount for orders you approved after payment confirmation."
                summary={ownSalesSummary}
              />
            )}

            {/* Recent Own Approved Orders */}
            <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200">
                <h3 className="text-sm font-extrabold text-stone-900">Recent Manual Approvals ({ownOrders.length})</h3>
              </div>
              {ownOrders.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-400">
                  No manual sales approved yet. Click &ldquo;New Student / Assign&rdquo; after receiving payment.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[600px]">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold">
                      <tr>
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Student</th>
                        <th className="py-2.5 px-4">Note</th>
                        <th className="py-2.5 px-4">Ref</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {ownOrders.slice(0, 20).map((ord) => (
                        <tr key={ord.id} className="hover:bg-stone-50">
                          <td className="py-2.5 px-4 whitespace-nowrap text-stone-600">
                            {new Date(ord.approvedAt || ord.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-stone-900">{ord.studentName || 'Student'}</div>
                            <div className="text-[10px] font-mono text-stone-500">{ord.studentEmail}</div>
                          </td>
                          <td className="py-2.5 px-4 text-stone-800 max-w-xs truncate">
                            {ord.productTitleSnapshot}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] text-stone-500">
                            {ord.paymentReference || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-extrabold text-emerald-700">
                            ₹{Math.round((ord.amountPaise || 0) / 100).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CREATE STUDENT & MANUAL PURCHASE (FULL PAGE) */}
        {activeTab === 'create-assign' && (
          <AdminCreateStudentPurchaseModal
            variant="page"
            isOpen={true}
            products={products}
            adminEmail={staffEmail}
            actorUid={staffUid}
            actorName={staffName}
            actorRole="staff_admin"
            onClose={() => setActiveTab('overview')}
            onComplete={() => {
              loadStaffData();
            }}
          />
        )}

        {/* TAB 3: STUDENT LOOKUP & WHATSAPP COMMUNICATION */}
        {activeTab === 'student-lookup' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-stone-900 flex items-center space-x-2">
                  <Search className="w-4 h-4 text-red-700" />
                  <span>Search Student &amp; WhatsApp Communication</span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Look up a student by Gmail to check their assigned notes or share login and payment instructions on WhatsApp.
                </p>
              </div>

              <form onSubmit={handleLookupStudent} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    placeholder="student@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer shrink-0"
                >
                  {lookupBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Search</span>
                </button>
              </form>

              {lookupError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                  {lookupError}
                </div>
              )}
            </div>

            {lookupStudent && (
              <div className="bg-white rounded-2xl border border-stone-200 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
                  <div>
                    <h3 className="text-base font-extrabold text-stone-900">
                      {lookupStudent.displayName || 'Student'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 mt-1">
                      <span className="font-mono flex items-center space-x-1">
                        <Mail className="w-3.5 h-3.5 text-stone-400" />
                        <span>{lookupStudent.email}</span>
                      </span>
                      {lookupStudent.phoneNumber && (
                        <span className="font-mono flex items-center space-x-1">
                          <Phone className="w-3.5 h-3.5 text-stone-400" />
                          <span>+91 {lookupStudent.phoneNumber}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyGmail(lookupStudent.email)}
                    className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
                  >
                    {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedEmail ? 'Gmail Copied' : 'Copy Gmail'}</span>
                  </button>
                </div>

                {/* WhatsApp Actions */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <a
                    href={buildStudentWhatsApp(lookupStudent, 'login')}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => logWhatsAppClick(lookupStudent, 'Shared login reminder')}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center space-x-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Share Login Info</span>
                  </a>
                  <a
                    href={buildStudentWhatsApp(lookupStudent, 'payment')}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => logWhatsAppClick(lookupStudent, 'Shared payment instructions')}
                    className="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center space-x-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Payment Instructions</span>
                  </a>
                  <a
                    href={buildStudentWhatsApp(lookupStudent, 'notes')}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => logWhatsAppClick(lookupStudent, 'Shared assigned notes list')}
                    className="py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-bold flex items-center justify-center space-x-1.5"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <span>Share Assigned Notes</span>
                  </a>
                </div>

                {/* Assigned Notes */}
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold text-stone-900 flex items-center space-x-1.5">
                    <ShoppingBag className="w-4 h-4 text-red-700" />
                    <span>Assigned Notes ({lookupPurchases.length})</span>
                  </h4>
                  {lookupPurchases.length === 0 ? (
                    <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-center text-xs text-stone-400">
                      No notes assigned to this student yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {lookupPurchases.map((pur) => {
                        const isRevoked = pur.entitlementStatus === 'revoked';
                        const canRevoke =
                          !isRevoked &&
                          pur.approvalMethod === 'admin_manual' &&
                          pur.approvedByAdminUid === staffUid;
                        return (
                          <div
                            key={pur.id}
                            className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-stone-900 truncate">{pur.productTitle}</div>
                              <div className="text-[10px] text-stone-500">
                                {pur.approvalMethod === 'admin_manual' ? 'Manual Approval' : 'Online Payment'} •{' '}
                                {new Date(pur.purchasedAt || pur.createdAt).toLocaleDateString('en-IN')}
                              </div>
                            </div>
                            <div className="flex items-center space-x-2 shrink-0">
                              <span
                                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  isRevoked
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {pur.entitlementStatus || 'active'}
                              </span>
                              {canRevoke && (
                                confirmRevokeId === pur.id ? (
                                  <div className="flex items-center space-x-1">
                                    <button
                                      type="button"
                                      disabled={revokingId === pur.id}
                                      onClick={() => handleRevokeOwnPurchase(pur)}
                                      className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRevokeId(null)}
                                      className="px-2 py-0.5 rounded-lg bg-stone-200 text-stone-700 text-[10px] font-bold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRevokeId(pur.id)}
                                    className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold flex items-center space-x-1 cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Revoke</span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: MY ACTIVITY LOG */}
        {activeTab === 'activity' && (
          <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-stone-900">My Activity History ({ownLogs.length})</h2>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="text-xs font-bold text-red-700 flex items-center space-x-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Overview</span>
              </button>
            </div>
            {ownLogs.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-400">No activity recorded yet.</div>
            ) : (
              <div className="divide-y divide-stone-100">
                {ownLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-stone-900">{actionLabel[log.action]}</span>
                      {log.studentEmail && (
                        <span className="ml-2 font-mono text-stone-600">{log.studentEmail}</span>
                      )}
                      {log.productTitles && log.productTitles.length > 0 && (
                        <div className="text-[11px] text-stone-500 mt-0.5">{log.productTitles.join(', ')}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {typeof log.amountPaise === 'number' && (
                        <div className="font-extrabold text-emerald-700">
                          ₹{Math.round(log.amountPaise / 100).toLocaleString('en-IN')}
                        </div>
                      )}
                      <div className="text-[10px] text-stone-400">
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
