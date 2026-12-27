import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDocFromServer,
  setLogLevel,
  type Firestore
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { appLogger, withTimeout } from '../utils/appLogger';

const getEnvVar = (key: string): string | undefined => {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return (import.meta.env as any)[key];
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
};

export const resolvedFirebaseConfig = {
  apiKey: getEnvVar('VITE_FIREBASE_API_KEY') || firebaseConfig.apiKey,
  authDomain: getEnvVar('VITE_FIREBASE_AUTH_DOMAIN') || firebaseConfig.authDomain,
  projectId: getEnvVar('VITE_FIREBASE_PROJECT_ID') || firebaseConfig.projectId,
  storageBucket: getEnvVar('VITE_FIREBASE_STORAGE_BUCKET') || firebaseConfig.storageBucket,
  messagingSenderId: getEnvVar('VITE_FIREBASE_MESSAGING_SENDER_ID') || firebaseConfig.messagingSenderId,
  appId: getEnvVar('VITE_FIREBASE_APP_ID') || firebaseConfig.appId,
  measurementId: getEnvVar('VITE_FIREBASE_MEASUREMENT_ID') || firebaseConfig.measurementId,
};

// Provisioned Firestore Database ID from configuration
export const firestoreDatabaseId =
  getEnvVar('VITE_FIREBASE_DATABASE_ID') ||
  (firebaseConfig as any).firestoreDatabaseId;

interface MkrFirebaseSingleton {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
}

const globalStore = globalThis as typeof globalThis & {
  __MKR_FIREBASE_SINGLETON__?: MkrFirebaseSingleton;
};

function getOrInitializeFirebase(): MkrFirebaseSingleton {
  if (globalStore.__MKR_FIREBASE_SINGLETON__) {
    return globalStore.__MKR_FIREBASE_SINGLETON__;
  }

  const firebaseApp = getApps().length === 0 ? initializeApp(resolvedFirebaseConfig) : getApp();
  const firebaseAuth = getAuth(firebaseApp);

  const isBrowser = typeof window !== 'undefined';

  let firestoreDb: Firestore;
  try {
    firestoreDb = isBrowser
      ? initializeFirestore(
          firebaseApp,
          { experimentalForceLongPolling: true },
          firestoreDatabaseId
        )
      : initializeFirestore(firebaseApp, {}, firestoreDatabaseId);
  } catch (initErr) {
    appLogger.firebaseWarn('Firestore already initialized; reusing existing instance', initErr);
    firestoreDb = firestoreDatabaseId
      ? getFirestore(firebaseApp, firestoreDatabaseId)
      : getFirestore(firebaseApp);
  }

  const firebaseStorage = getStorage(firebaseApp);

  // Suppress internal gRPC idle stream disconnect logs
  try {
    setLogLevel('error');
  } catch {
    // Ignore in environments where setLogLevel might not be permitted
  }

  const singleton: MkrFirebaseSingleton = {
    app: firebaseApp,
    auth: firebaseAuth,
    db: firestoreDb,
    storage: firebaseStorage,
  };

  globalStore.__MKR_FIREBASE_SINGLETON__ = singleton;
  return singleton;
}

const firebaseInstances = getOrInitializeFirebase();

export const app = firebaseInstances.app;
export const auth = firebaseInstances.auth;
export const db = firebaseInstances.db;
export const storage = firebaseInstances.storage;

// Authorized Super Admin Email
export const ADMIN_EMAIL = 'muktar9085mkr@gmail.com';

// Operation types for Firestore logging
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Standardized error handling required by Firebase integration skill
 */
export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo: currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    }
  };
  appLogger.firebase('Firestore Error', error, { operationType, path });
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Check if a Firestore error means the server actually responded (reachable & configured)
 */
function isReachablePermissionError(error: any): boolean {
  const code = error?.code || '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

/**
 * Lightweight REST check against the provisioned Firestore database to distinguish
 * a genuine configuration error (400/404) from a transient browser/proxy WebChannel blip.
 */
async function verifyFirestoreConfigViaRest(): Promise<'ok' | 'invalid-config' | 'unreachable'> {
  if (typeof fetch === 'undefined') return 'unreachable';
  const projectId = resolvedFirebaseConfig.projectId;
  const apiKey = resolvedFirebaseConfig.apiKey;
  const dbId = firestoreDatabaseId || '(default)';
  if (!projectId || !apiKey) return 'invalid-config';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/appSettings/public?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (res.ok || res.status === 403) return 'ok';
    if (res.status === 400 || res.status === 404) return 'invalid-config';
    return 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Test connectivity on app boot as per Firebase skill mandate with safe retry & fallback
 */
export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    appLogger.firebaseWarn('Device is offline; skipping startup Firestore probe and using cache');
    return false;
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await withTimeout(
        getDocFromServer(doc(db, 'test', 'connection')),
        10000,
        'Firestore connection test'
      );
      return true;
    } catch (error: any) {
      if (isReachablePermissionError(error)) {
        return true;
      }

      const msg = error instanceof Error ? error.message : String(error || '');
      const code = error?.code || '';
      const isTransient =
        code === 'unavailable' ||
        code === 'deadline-exceeded' ||
        msg.includes('the client is offline') ||
        msg.includes('timed out');

      if (attempt === 1 && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      if (msg.includes('the client is offline') || code === 'unavailable') {
        const restStatus = await verifyFirestoreConfigViaRest();
        if (restStatus === 'invalid-config') {
          console.error('Please check your Firebase configuration.');
        } else if (restStatus === 'ok') {
          appLogger.firebaseWarn('Firestore REST endpoint reachable; streaming transport recovering');
          return true;
        } else {
          appLogger.firebaseWarn('Cloud Firestore temporarily unreachable; operating with local fallback');
        }
        return false;
      }

      appLogger.firebaseWarn('Firestore connectivity check delayed (using fallback/cache)', error);
      return false;
    }
  }

  return false;
}
