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

const resolvedFirebaseConfig = {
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

  let firestoreDb: Firestore;
  try {
    firestoreDb = initializeFirestore(
      firebaseApp,
      { experimentalAutoDetectLongPolling: true },
      firestoreDatabaseId
    );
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
 * Test connectivity on app boot as per Firebase skill mandate with safe cold-boot timeout
 */
export async function testConnection(): Promise<boolean> {
  try {
    await withTimeout(
      getDocFromServer(doc(db, 'test', 'connection')),
      12000,
      'Firestore connection test'
    );
    return true;
  } catch (error: any) {
    const msg = error instanceof Error ? error.message : String(error || '');
    const code = error?.code || '';

    // Server responded with permission-denied for /test/connection -> Firestore is online & reachable
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      return true;
    }

    if (msg.includes('the client is offline')) {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        console.error('Please check your Firebase configuration.');
      } else {
        appLogger.firebaseWarn('Firebase client is currently offline; using local fallback');
      }
      return false;
    }

    // Transient startup timeout or network delay is non-fatal (handled by fallback/cache)
    appLogger.firebaseWarn('Firestore connectivity check delayed (using fallback/cache)', error);
    return false;
  }
}
