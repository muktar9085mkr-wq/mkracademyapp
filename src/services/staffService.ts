/**
 * MKR Academy - Staff Admin Management & Sales Analytics Service
 * Starter Tier–compatible Client SDK service enforced by hardened firestore.rules.
 *
 * Security guarantees:
 * - Only Super Admin can create, activate/deactivate, or remove staff_accounts.
 * - Passwords are NEVER stored in Firestore, localStorage, sessionStorage, or logs.
 * - Staff creation uses a temporary in-memory secondary Firebase App instance so
 *   the Super Admin session stays signed in.
 * - Staff activity logs are immutable append-only records in staff_activity_logs.
 */

import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  sendPasswordResetEmail,
  setPersistence,
  inMemoryPersistence
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit
} from 'firebase/firestore';
import { auth, db, resolvedFirebaseConfig } from '../firebase/config';
import {
  DailySalesPoint,
  Order,
  StaffAccount,
  StaffActivityAction,
  StaffActivityLog,
  StaffSalesSummary
} from '../types';
import {
  generateTemporaryPassword,
  isValidEmail,
  normalizeEmail,
  normalizeIndianPhone
} from './adminStudentService';
import { logAdminActivity } from './auditService';

const STAFF_COLLECTION = 'staff_accounts';
const STAFF_LOGS_COLLECTION = 'staff_activity_logs';

function randomIdSuffix(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0].toString(36).slice(0, 7);
}

/**
 * Super Admin: Fetch all staff admin accounts
 */
export async function getAllStaffAccounts(): Promise<StaffAccount[]> {
  const snap = await getDocs(query(collection(db, STAFF_COLLECTION), limit(200)));
  const items = snap.docs.map((d) => d.data() as StaffAccount);
  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Super Admin: Create a new staff admin account without signing out Super Admin.
 * Password is never stored anywhere.
 */
export async function createStaffAccountAsSuperAdmin(params: {
  displayName: string;
  email: string;
  phoneNumber?: string;
  temporaryPassword: string;
  superAdminUid: string;
  superAdminEmail: string;
}): Promise<StaffAccount> {
  const name = params.displayName.trim();
  const normalizedEmail = normalizeEmail(params.email);
  const phone = normalizeIndianPhone(params.phoneNumber);
  const password = params.temporaryPassword;

  if (name.length < 2) {
    throw new Error('Staff name must be at least 2 characters.');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Please enter a valid Gmail address for the staff member.');
  }
  if (!password || password.length < 8) {
    throw new Error('Temporary password must be at least 8 characters long.');
  }
  if (phone && phone.length !== 10) {
    throw new Error('Phone number must be 10 digits (or leave it empty).');
  }

  // Prevent duplicate staff email
  const existingStaff = await getAllStaffAccounts();
  if (existingStaff.some((s) => normalizeEmail(s.email) === normalizedEmail)) {
    throw new Error('A staff account with this Gmail already exists.');
  }

  const secondaryAppName = `mkr-staff-prov-${Date.now()}-${randomIdSuffix()}`;
  let secondaryApp: FirebaseApp | null = null;
  let secondaryAuth: ReturnType<typeof getAuth> | null = null;

  try {
    secondaryApp = initializeApp(resolvedFirebaseConfig, secondaryAppName);
    secondaryAuth = getAuth(secondaryApp);
    try {
      await setPersistence(secondaryAuth, inMemoryPersistence);
    } catch {
      // Safe fallback
    }

    const cred = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, password);
    await updateProfile(cred.user, { displayName: name });
    const newUid = cred.user.uid;

    // Immediately sign out secondary auth BEFORE writing staff_accounts with Super Admin session
    await signOut(secondaryAuth).catch(() => {});

    const now = new Date().toISOString();
    const staffDoc: StaffAccount = {
      uid: newUid,
      displayName: name,
      email: normalizedEmail,
      phoneNumber: phone,
      role: 'staff_admin',
      active: true,
      mustChangePassword: true,
      createdByUid: params.superAdminUid,
      createdByEmail: params.superAdminEmail,
      createdAt: now,
      updatedAt: now
    };

    // Written via Super Admin primary `db` session (strictly enforced by firestore.rules)
    await setDoc(doc(db, STAFF_COLLECTION, newUid), staffDoc);

    await logAdminActivity({
      action: 'CREATE_STAFF_ADMIN',
      targetId: newUid,
      targetType: 'user',
      details: {
        staffEmail: normalizedEmail,
        staffName: name,
        role: 'staff_admin'
      }
    });

    return staffDoc;
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error(
        'This Gmail is already registered in Firebase Auth. Use a fresh Gmail for this staff account.'
      );
    }
    if (code === 'auth/invalid-email') {
      throw new Error('The email address format is invalid.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('Password is too weak. Please use at least 8 mixed characters.');
    }
    throw new Error(err?.message || 'Could not create staff admin account.');
  } finally {
    if (secondaryAuth) {
      await signOut(secondaryAuth).catch(() => {});
    }
    if (secondaryApp) {
      await deleteApp(secondaryApp).catch(() => {});
    }
  }
}

/**
 * Super Admin: Activate or deactivate a staff account immediately.
 * Deactivation takes effect instantly on Firestore rules (isActiveStaffAdmin checks active == true).
 */
export async function setStaffActiveStatus(params: {
  staff: StaffAccount;
  active: boolean;
  superAdminEmail: string;
}): Promise<void> {
  const now = new Date().toISOString();
  await updateDoc(doc(db, STAFF_COLLECTION, params.staff.uid), {
    active: params.active,
    updatedAt: now
  });

  await logAdminActivity({
    action: params.active ? 'ACTIVATE_STAFF_ADMIN' : 'DEACTIVATE_STAFF_ADMIN',
    targetId: params.staff.uid,
    targetType: 'user',
    details: {
      staffEmail: params.staff.email,
      staffName: params.staff.displayName,
      active: params.active,
      by: params.superAdminEmail
    }
  });
}

/**
 * Super Admin: Remove staff admin access completely from /staff_accounts.
 */
export async function removeStaffAccess(params: {
  staff: StaffAccount;
  superAdminEmail: string;
}): Promise<void> {
  await deleteDoc(doc(db, STAFF_COLLECTION, params.staff.uid));

  await logAdminActivity({
    action: 'REMOVE_STAFF_ADMIN',
    targetId: params.staff.uid,
    targetType: 'user',
    details: {
      staffEmail: params.staff.email,
      staffName: params.staff.displayName,
      removedBy: params.superAdminEmail
    }
  });
}

/**
 * Super Admin: Trigger a secure Firebase password reset email for a staff account.
 */
export async function sendStaffPasswordReset(staffEmail: string, superAdminEmail: string): Promise<void> {
  const normalized = normalizeEmail(staffEmail);
  if (!isValidEmail(normalized)) {
    throw new Error('Staff email address is invalid.');
  }
  await sendPasswordResetEmail(auth, normalized);
  await logAdminActivity({
    action: 'SEND_STAFF_PASSWORD_RESET',
    targetId: normalized,
    targetType: 'user',
    details: { staffEmail: normalized, by: superAdminEmail }
  });
}

/**
 * Append an immutable staff activity log entry (never stores passwords).
 */
export async function logStaffActivity(params: {
  staffUid: string;
  staffEmail: string;
  staffName?: string;
  action: StaffActivityAction;
  studentUid?: string;
  studentEmail?: string;
  studentName?: string;
  productIds?: string[];
  productTitles?: string[];
  amountPaise?: number;
  paymentReference?: string;
  remark?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const logId = `slog_${Date.now()}_${randomIdSuffix()}`;

  const payload: StaffActivityLog = {
    id: logId,
    staffUid: params.staffUid,
    staffEmail: params.staffEmail.slice(0, 150),
    action: params.action,
    createdAt: now
  };

  if (params.staffName) payload.staffName = params.staffName.slice(0, 100);
  if (params.studentUid) payload.studentUid = params.studentUid.slice(0, 128);
  if (params.studentEmail) payload.studentEmail = params.studentEmail.slice(0, 150);
  if (params.studentName) payload.studentName = params.studentName.slice(0, 100);
  if (params.productIds && params.productIds.length > 0) {
    payload.productIds = params.productIds.slice(0, 50);
  }
  if (params.productTitles && params.productTitles.length > 0) {
    payload.productTitles = params.productTitles.slice(0, 50);
  }
  if (typeof params.amountPaise === 'number' && Number.isFinite(params.amountPaise) && params.amountPaise >= 0) {
    payload.amountPaise = Math.round(params.amountPaise);
  }
  if (params.paymentReference) {
    payload.paymentReference = params.paymentReference.trim().slice(0, 128);
  }
  if (params.remark) {
    payload.remark = params.remark.trim().slice(0, 500);
  }

  try {
    await setDoc(doc(db, STAFF_LOGS_COLLECTION, logId), payload);
  } catch (err) {
    console.warn('Could not write staff activity log:', err);
  }
}

/**
 * Super Admin: Fetch all staff activity logs (latest 200)
 */
export async function getAllStaffActivityLogs(maxRecords = 200): Promise<StaffActivityLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, STAFF_LOGS_COLLECTION), orderBy('createdAt', 'desc'), limit(maxRecords))
    );
    return snap.docs.map((d) => d.data() as StaffActivityLog);
  } catch {
    // Fallback without orderBy if index isn't built yet
    const snap = await getDocs(query(collection(db, STAFF_LOGS_COLLECTION), limit(maxRecords)));
    return snap.docs
      .map((d) => d.data() as StaffActivityLog)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

/**
 * Staff Admin: Fetch ONLY their own activity logs (enforced by firestore.rules)
 */
export async function getOwnStaffActivityLogs(staffUid: string, maxRecords = 100): Promise<StaffActivityLog[]> {
  if (!staffUid) return [];
  const snap = await getDocs(
    query(
      collection(db, STAFF_LOGS_COLLECTION),
      where('staffUid', '==', staffUid),
      limit(maxRecords)
    )
  );
  return snap.docs
    .map((d) => d.data() as StaffActivityLog)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Staff Admin: Fetch ONLY their own manually approved orders (strictly enforced by firestore.rules)
 */
export async function getOwnManualOrders(staffUid: string): Promise<Order[]> {
  if (!staffUid) return [];
  const snap = await getDocs(
    query(
      collection(db, 'orders'),
      where('approvedByAdminUid', '==', staffUid),
      where('approvalMethod', '==', 'admin_manual'),
      limit(500)
    )
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Order))
    .filter((o) => o.status === 'manually_approved')
    .sort((a, b) => new Date(b.approvedAt || b.createdAt).getTime() - new Date(a.approvedAt || a.createdAt).getTime());
}

/**
 * Formats a Date into local YYYY-MM-DD key
 */
function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes exact Last 14 Days + Daily Selling breakdown from manual orders.
 * Pass `staffUid` to filter for a single staff member, or omit to aggregate all manual staff sales.
 */
export function computeStaffSalesSummary(
  orders: Order[],
  options?: { staffUid?: string; onlyManual?: boolean; days?: number }
): StaffSalesSummary {
  const days = options?.days ?? 14;
  const onlyManual = options?.onlyManual ?? true;
  const targetUid = options?.staffUid;

  const relevant = orders.filter((o) => {
    const isPaid = o.status === 'manually_approved' || (!onlyManual && o.status === 'paid');
    if (!isPaid) return false;
    if (onlyManual && o.approvalMethod !== 'admin_manual' && o.status !== 'manually_approved') {
      return false;
    }
    if (targetUid && o.approvedByAdminUid !== targetUid) {
      return false;
    }
    return true;
  });

  // Build ordered daily buckets for the last N days (oldest -> newest)
  const buckets = new Map<string, DailySalesPoint>();
  const orderedKeys: string[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - i);
    const key = toDateKey(dt);
    const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    orderedKeys.push(key);
    buckets.set(key, {
      dateKey: key,
      label,
      count: 0,
      amountPaise: 0,
      amountRupees: 0
    });
  }

  const todayKey = toDateKey(today);
  let allTimeOrders = 0;
  let allTimePaise = 0;

  for (const order of relevant) {
    const amount = Number(order.amountPaise || 0);
    allTimeOrders += 1;
    allTimePaise += amount;

    const rawDate = order.approvedAt || order.createdAt;
    const dt = new Date(rawDate);
    if (isNaN(dt.getTime())) continue;
    const key = toDateKey(dt);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.amountPaise += amount;
      bucket.amountRupees = Math.round(bucket.amountPaise / 100);
    }
  }

  const dailyBreakdown = orderedKeys.map((k) => buckets.get(k)!);
  const totalOrders14d = dailyBreakdown.reduce((sum, d) => sum + d.count, 0);
  const totalRevenuePaise14d = dailyBreakdown.reduce((sum, d) => sum + d.amountPaise, 0);
  const todayBucket = buckets.get(todayKey);

  return {
    totalOrders14d,
    totalRevenuePaise14d,
    totalRevenueRupees14d: Math.round(totalRevenuePaise14d / 100),
    todayOrders: todayBucket?.count ?? 0,
    todayRevenueRupees: todayBucket?.amountRupees ?? 0,
    allTimeOrders,
    allTimeRevenueRupees: Math.round(allTimePaise / 100),
    dailyBreakdown
  };
}

export { generateTemporaryPassword };
