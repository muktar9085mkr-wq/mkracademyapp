/**
 * MKR Academy - Admin Student Provisioning & Manual Purchase Service
 * Starter Tier–compatible Client SDK flow using a temporary in-memory secondary
 * Firebase App instance so the administrator session is never interrupted.
 *
 * Security guarantees:
 * - Temporary passwords are generated with Web Crypto CSPRNG (zero Math.random).
 * - Temporary passwords are NEVER written to Firestore, localStorage, sessionStorage,
 *   audit logs, or console output.
 * - Initial users/{uid} creation uses the secondary auth context (satisfies existing
 *   firestore.rules with role: 'student' and no isAdmin field).
 * - Manual purchases are written deterministically (pur_{uid}_{productId}) under the
 *   admin's authenticated session to prevent duplicates.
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
  getDoc,
  getDocs,
  initializeFirestore,
  getFirestore,
  query,
  setDoc,
  updateDoc,
  where,
  limit,
  type Firestore
} from 'firebase/firestore';
import { auth, db, resolvedFirebaseConfig, firestoreDatabaseId } from '../firebase/config';
import { Product, Purchase, UserProfile } from '../types';
import { logAdminActivity } from './auditService';
import { logStaffActivity } from './staffService';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnpqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '@#$%&*!?';
const ALL_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SYMBOL_CHARS;

function randomIndex(max: number): number {
  const arr = new Uint32Array(1);
  const limitVal = Math.floor(0xffffffff / max) * max;
  let value = 0;
  do {
    crypto.getRandomValues(arr);
    value = arr[0];
  } while (value >= limitVal);
  return value % max;
}

/**
 * Generates a cryptographically strong temporary password (min 8 chars, default 12).
 * Uses unambiguous characters so students can type it accurately from WhatsApp.
 */
export function generateTemporaryPassword(length = 12): string {
  const finalLength = Math.max(8, Math.min(32, Math.floor(length)));
  const chars: string[] = [
    UPPER_CHARS[randomIndex(UPPER_CHARS.length)],
    LOWER_CHARS[randomIndex(LOWER_CHARS.length)],
    DIGIT_CHARS[randomIndex(DIGIT_CHARS.length)],
    SYMBOL_CHARS[randomIndex(SYMBOL_CHARS.length)]
  ];

  while (chars.length < finalLength) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)]);
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function normalizeIndianPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(-10);
}

/**
 * Checks Firestore users collection for an existing student profile by email.
 */
export async function findStudentByEmailAdmin(email: string): Promise<UserProfile | null> {
  const normalized = normalizeEmail(email);
  if (!normalized || !isValidEmail(normalized)) {
    throw new Error('Please enter a valid Gmail or email address.');
  }

  // 1. Direct exact query
  const q = query(collection(db, 'users'), where('email', '==', normalized), limit(1));
  const snap = await getDocs(q);
  if (!snap.empty) {
    const docSnap = snap.docs[0];
    return { ...(docSnap.data() as UserProfile), uid: docSnap.id };
  }

  // 2. Fallback case-insensitive match for any legacy mixed-case email records
  const allSnap = await getDocs(query(collection(db, 'users'), limit(500)));
  for (const docSnap of allSnap.docs) {
    const data = docSnap.data() as UserProfile;
    if (data.email && normalizeEmail(data.email) === normalized) {
      return { ...data, uid: docSnap.id };
    }
  }

  return null;
}

export interface CreateStudentInput {
  name: string;
  email: string;
  phoneNumber?: string;
  temporaryPassword: string;
  adminEmail: string;
  actorUid?: string;
  actorName?: string;
  actorRole?: 'super_admin' | 'staff_admin';
}

export interface CreateStudentResult {
  student: UserProfile;
}

/**
 * Creates a Firebase Auth student account and Firestore student profile using
 * a temporary in-memory secondary Firebase App instance so the admin stays signed in.
 * Never persists the temporary password anywhere.
 */
export async function createStudentAccountAsAdmin(
  input: CreateStudentInput
): Promise<CreateStudentResult> {
  const trimmedName = input.name.trim();
  const normalizedEmail = normalizeEmail(input.email);
  const cleanedPhone = normalizeIndianPhone(input.phoneNumber);
  const tempPassword = input.temporaryPassword;

  if (trimmedName.length < 2) {
    throw new Error('Please enter the student name (at least 2 characters).');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Please enter a valid Gmail address.');
  }
  if (!tempPassword || tempPassword.length < 8) {
    throw new Error('Temporary password must be at least 8 characters long.');
  }
  if (cleanedPhone && cleanedPhone.length !== 10) {
    throw new Error('Mobile number must be 10 digits (or leave it empty).');
  }

  // Guard against duplicate Firestore profile before creating Auth account
  const existing = await findStudentByEmailAdmin(normalizedEmail);
  if (existing) {
    const dupErr: any = new Error('An account with this email already exists.');
    dupErr.code = 'mkr/student-already-exists';
    dupErr.existingStudent = existing;
    throw dupErr;
  }

  const secondaryAppName = `mkr-prov-${Date.now()}-${randomIndex(999999)}`;
  let secondaryApp: FirebaseApp | null = null;
  let secondaryAuth: ReturnType<typeof getAuth> | null = null;

  try {
    secondaryApp = initializeApp(resolvedFirebaseConfig, secondaryAppName);
    secondaryAuth = getAuth(secondaryApp);

    // Ensure the temporary student session stays strictly in memory
    try {
      await setPersistence(secondaryAuth, inMemoryPersistence);
    } catch {
      // Proceed cleanly if environment already uses in-memory persistence
    }

    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      normalizedEmail,
      tempPassword
    );
    const createdUser = credential.user;

    await updateProfile(createdUser, { displayName: trimmedName });

    // Write users/{newUid} using the secondary app's Firestore instance so
    // request.auth.uid == newUid matches the existing firestore.rules allow create policy.
    let secondaryDb: Firestore;
    try {
      secondaryDb = initializeFirestore(
        secondaryApp,
        { experimentalForceLongPolling: true },
        firestoreDatabaseId
      );
    } catch {
      secondaryDb = firestoreDatabaseId
        ? getFirestore(secondaryApp, firestoreDatabaseId)
        : getFirestore(secondaryApp);
    }

    const now = new Date().toISOString();
    const profileDoc: UserProfile = {
      uid: createdUser.uid,
      displayName: trimmedName,
      email: normalizedEmail,
      phoneNumber: cleanedPhone,
      role: 'student',
      status: 'active',
      isVerified: false,
      emailVerified: false,
      mustChangePassword: true,
      createdByAdmin: true,
      createdByAdminEmail: input.adminEmail,
      createdAt: now,
      updatedAt: now
    };

    await setDoc(doc(secondaryDb, 'users', createdUser.uid), profileDoc);

    const actorRole = input.actorRole || 'super_admin';
    if (actorRole === 'staff_admin' && input.actorUid) {
      await logStaffActivity({
        staffUid: input.actorUid,
        staffEmail: input.adminEmail,
        staffName: input.actorName,
        action: 'student_created',
        studentUid: createdUser.uid,
        studentEmail: normalizedEmail,
        studentName: trimmedName
      });
    } else {
      // Audit log (never includes password)
      await logAdminActivity({
        action: 'CREATE_STUDENT_ACCOUNT',
        targetId: createdUser.uid,
        targetType: 'user',
        details: {
          studentEmail: normalizedEmail,
          studentName: trimmedName,
          createdByAdminEmail: input.adminEmail,
          mustChangePassword: true
        }
      });
    }

    return { student: profileDoc };
  } catch (err: any) {
    if (err?.code === 'mkr/student-already-exists') {
      throw err;
    }
    const code = err?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error(
        'This Gmail is already registered in Firebase Authentication. If it is not showing in the student directory, ask the student to sign in once or use Forgot Password to access it.'
      );
    }
    if (code === 'auth/invalid-email') {
      throw new Error('The email address format is invalid.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('The temporary password is too weak. Please use at least 8 mixed characters.');
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error('Email/Password sign-in is not enabled in Firebase Authentication Console.');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Network error while creating the student account. Please check your connection and retry.');
    }
    throw new Error(err?.message || 'Could not create student account. Please try again.');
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
 * Fetches IDs of products where the student already holds an active purchase entitlement.
 */
export async function getStudentActiveProductIdsAdmin(uid: string): Promise<Set<string>> {
  const activeIds = new Set<string>();
  if (!uid) return activeIds;
  const q = query(collection(db, 'purchases'), where('uid', '==', uid));
  const snap = await getDocs(q);
  for (const docSnap of snap.docs) {
    const data = docSnap.data() as Purchase;
    if (data.entitlementStatus !== 'revoked' && data.productId) {
      activeIds.add(data.productId);
    }
  }
  return activeIds;
}

export interface GrantManualProductsInput {
  student: UserProfile;
  products: Product[];
  adminEmail: string;
  actorUid?: string;
  actorName?: string;
  actorRole?: 'super_admin' | 'staff_admin';
  paymentReference?: string;
  customTotalAmountRupees?: number; // Optional override for total collected; defaults to sum of product selling prices
  remark?: string;
}

export interface GrantManualProductsResult {
  grantedProducts: Product[];
  skippedProducts: Product[];
  purchaseIds: string[];
  orderIds: string[];
  totalAmountPaise: number;
}

/**
 * Assigns one or more products to a student via deterministic active purchase
 * entitlement documents (pur_{uid}_{productId}) AND records matching manually_approved
 * orders in /orders so note prices automatically count in Admin Panel revenue and
 * staff 14-day / daily selling analytics.
 */
export async function grantManualProductsAdmin(
  input: GrantManualProductsInput
): Promise<GrantManualProductsResult> {
  const { student, products, adminEmail, remark } = input;
  if (!student?.uid) {
    throw new Error('Student UID is missing.');
  }
  if (!products.length) {
    throw new Error('Please select at least one note/product to assign.');
  }

  const actorUid = input.actorUid || auth.currentUser?.uid || 'unknown';
  const actorRole: 'super_admin' | 'staff_admin' = input.actorRole || 'super_admin';
  const paymentRef = (input.paymentReference || '').trim().slice(0, 128);
  const now = new Date().toISOString();
  const cleanRemark = (remark?.trim() || 'Assigned manually after payment confirmation').slice(0, 500);
  const grantedProducts: Product[] = [];
  const skippedProducts: Product[] = [];
  const purchaseIds: string[] = [];
  const orderIds: string[] = [];

  // Determine which products aren't already active first
  const toGrant: Product[] = [];
  for (const product of products) {
    const purchaseId = `pur_${student.uid}_${product.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const existingSnap = await getDoc(doc(db, 'purchases', purchaseId));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Purchase;
      if (existingData.entitlementStatus === 'active') {
        skippedProducts.push(product);
        continue;
      }
    }
    toGrant.push(product);
  }

  // Distribute optional custom total amount across notes proportionally, otherwise use each note's selling price
  const catalogTotalPaise = toGrant.reduce((s, p) => s + Math.max(0, Number(p.sellingPricePaise || 0)), 0);
  const hasCustomTotal =
    typeof input.customTotalAmountRupees === 'number' &&
    Number.isFinite(input.customTotalAmountRupees) &&
    input.customTotalAmountRupees >= 0;
  const targetTotalPaise = hasCustomTotal
    ? Math.round(input.customTotalAmountRupees! * 100)
    : catalogTotalPaise;

  let allocatedSoFar = 0;
  let totalAmountPaise = 0;

  for (let i = 0; i < toGrant.length; i++) {
    const product = toGrant[i];
    const purchaseId = `pur_${student.uid}_${product.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const purchaseRef = doc(db, 'purchases', purchaseId);

    const productPricePaise = Math.max(0, Math.round(Number(product.sellingPricePaise || 0)));
    let lineAmountPaise = productPricePaise;
    if (hasCustomTotal) {
      if (i === toGrant.length - 1) {
        lineAmountPaise = Math.max(0, targetTotalPaise - allocatedSoFar);
      } else if (catalogTotalPaise > 0) {
        lineAmountPaise = Math.round((productPricePaise / catalogTotalPaise) * targetTotalPaise);
      } else {
        lineAmountPaise = Math.round(targetTotalPaise / Math.max(1, toGrant.length));
      }
      allocatedSoFar += lineAmountPaise;
    }

    const orderRefId = `man_${Date.now()}_${i}_${randomIndex(9999)}`;

    // 1. Write manually_approved order (counted in Admin revenue & 14-day/daily staff sales)
    const orderPayload: Record<string, any> = {
      id: orderRefId,
      uid: student.uid,
      studentName: (student.displayName || 'Student').slice(0, 100),
      studentEmail: (student.email || '').slice(0, 150),
      studentPhone: (student.phoneNumber || '').slice(0, 20),
      productId: product.id,
      productTitleSnapshot: (product.title || 'Study Material').slice(0, 250),
      amountPaise: lineAmountPaise,
      currency: 'INR',
      status: 'manually_approved',
      approvalMethod: 'admin_manual',
      approvedByAdminUid: actorUid,
      approvedByAdminEmail: adminEmail.slice(0, 150),
      approvedByRole: actorRole,
      approvalRemark: cleanRemark,
      approvedAt: now,
      createdAt: now,
      updatedAt: now
    };
    if (paymentRef) orderPayload.paymentReference = paymentRef;

    await setDoc(doc(db, 'orders', orderRefId), orderPayload);

    // 2. Write active student purchase entitlement
    const purchasePayload: Record<string, any> = {
      id: purchaseId,
      uid: student.uid,
      productId: product.id,
      orderId: orderRefId,
      paymentStatus: 'PAID',
      productTitle: product.title || 'Study Material',
      coverImagePath: product.coverImagePath || '',
      entitlementStatus: 'active',
      purchasedAt: now,
      createdAt: now,
      approvalMethod: 'admin_manual',
      approvedByAdminUid: actorUid,
      approvedByAdminEmail: adminEmail.slice(0, 150),
      approvedByRole: actorRole,
      amountPaise: lineAmountPaise,
      approvedAt: now,
      approvalRemark: cleanRemark
    };
    if (paymentRef) purchasePayload.paymentReference = paymentRef;
    if (product.driveFileLink) purchasePayload.driveFileLink = product.driveFileLink;
    if (product.pdfStoragePath) purchasePayload.pdfStoragePath = product.pdfStoragePath;
    if (Array.isArray(product.pdfList) && product.pdfList.length > 0) {
      purchasePayload.pdfList = product.pdfList;
    }

    await setDoc(purchaseRef, purchasePayload);
    grantedProducts.push(product);
    purchaseIds.push(purchaseId);
    orderIds.push(orderRefId);
    totalAmountPaise += lineAmountPaise;
  }

  if (grantedProducts.length > 0) {
    if (actorRole === 'staff_admin') {
      await logStaffActivity({
        staffUid: actorUid,
        staffEmail: adminEmail,
        staffName: input.actorName,
        action: 'manual_purchase_granted',
        studentUid: student.uid,
        studentEmail: student.email,
        studentName: student.displayName,
        productIds: grantedProducts.map((p) => p.id),
        productTitles: grantedProducts.map((p) => p.title),
        amountPaise: totalAmountPaise,
        paymentReference: paymentRef || undefined,
        remark: cleanRemark
      });
    } else {
      await logAdminActivity({
        action: 'ADMIN_MANUAL_PURCHASE_GRANT',
        targetId: student.uid,
        targetType: 'order',
        details: {
          studentEmail: student.email,
          studentName: student.displayName,
          grantedCount: grantedProducts.length,
          skippedCount: skippedProducts.length,
          totalAmountRupees: Math.round(totalAmountPaise / 100),
          paymentReference: paymentRef || undefined,
          productIds: grantedProducts.map((p) => p.id),
          productTitles: grantedProducts.map((p) => p.title),
          approvalRemark: cleanRemark,
          adminEmail
        }
      });
    }
  }

  return { grantedProducts, skippedProducts, purchaseIds, orderIds, totalAmountPaise };
}

/**
 * Revokes an active (or manually granted) purchase entitlement while preserving
 * the purchase record for audit history.
 */
export async function revokeManualPurchaseAdmin(params: {
  purchaseId: string;
  productTitle: string;
  studentUid: string;
  studentEmail?: string;
  adminEmail: string;
  actorUid?: string;
  actorName?: string;
  actorRole?: 'super_admin' | 'staff_admin';
  reason?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const reason = (params.reason?.trim() || 'Access revoked').slice(0, 500);

  await updateDoc(doc(db, 'purchases', params.purchaseId), {
    entitlementStatus: 'revoked',
    revokedAt: now,
    revokedBy: params.adminEmail,
    revokeReason: reason
  });

  if (params.actorRole === 'staff_admin' && params.actorUid) {
    await logStaffActivity({
      staffUid: params.actorUid,
      staffEmail: params.adminEmail,
      staffName: params.actorName,
      action: 'manual_purchase_revoked',
      studentUid: params.studentUid,
      studentEmail: params.studentEmail,
      productTitles: [params.productTitle],
      remark: reason
    });
  } else {
    await logAdminActivity({
      action: 'REVOKE_MANUAL_PURCHASE',
      targetId: params.purchaseId,
      targetType: 'order',
      details: {
        studentUid: params.studentUid,
        productTitle: params.productTitle,
        reason,
        adminEmail: params.adminEmail
      }
    });
  }
}

/**
 * Sends a Firebase Authentication password reset email directly to the student's Gmail.
 * Safe on Starter Tier — no Admin SDK or plaintext password handling required.
 */
export async function sendStudentPasswordResetAdmin(
  email: string,
  adminEmail: string
): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!isValidEmail(normalized)) {
    throw new Error('Student email address is invalid.');
  }

  await sendPasswordResetEmail(auth, normalized);

  await logAdminActivity({
    action: 'SEND_PASSWORD_RESET',
    targetId: normalized,
    targetType: 'user',
    details: {
      studentEmail: normalized,
      adminEmail
    }
  });
}

export interface WhatsAppShareParams {
  studentName: string;
  email: string;
  temporaryPassword?: string | null;
  phoneNumber?: string;
  assignedTitles: string[];
  siteUrl: string;
}

/**
 * Builds a properly URL-encoded WhatsApp share link containing login details
 * and assigned notes. Opens cleanly via an <a target="_blank" rel="noopener noreferrer">.
 */
export function buildStudentWhatsAppShareUrl(params: WhatsAppShareParams): string {
  const notesBlock =
    params.assignedTitles.length > 0
      ? params.assignedTitles.map((title, idx) => `${idx + 1}. ${title}`).join('\n')
      : 'Your assigned notes are available inside My Purchases.';

  const lines: string[] = [
    `Hello ${params.studentName || 'Student'},`,
    '',
    'Your MKR Academy account & study materials are ready!',
    '',
    `Website: ${params.siteUrl}`,
    `Gmail: ${params.email}`
  ];

  if (params.temporaryPassword) {
    lines.push(`Temporary Password: ${params.temporaryPassword}`);
  } else {
    lines.push('Password: Use your existing password (or tap Forgot Password on login)');
  }

  lines.push(
    '',
    'Assigned Notes:',
    notesBlock
  );

  if (params.temporaryPassword) {
    lines.push(
      '',
      'Important: Please change your password immediately after your first login for security.'
    );
  }

  lines.push('', 'Happy Learning,', 'MKR Academy');

  const encodedText = encodeURIComponent(lines.join('\n'));
  const cleanPhone = normalizeIndianPhone(params.phoneNumber);
  if (cleanPhone.length === 10) {
    return `https://wa.me/91${cleanPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}
