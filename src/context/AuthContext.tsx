import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  updateProfile as updateFirebaseProfile
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, ADMIN_EMAIL, testConnection } from '../firebase/config';
import { UserProfile, AppUserRole, StaffAccount } from '../types';
import { recordUserSession } from '../services/sessionService';
import { appLogger, withTimeout } from '../utils/appLogger';
import {
  isAndroidWebViewApp,
  hasNativeGoogleSignInBridge,
  requestNativeAndroidGoogleSignIn,
  clearNativeAndroidGoogleSession
} from '../services/androidBridge';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  staffProfile: StaffAccount | null;
  userRole: AppUserRole;
  isAdmin: boolean; // Strictly true ONLY for super_admin
  isSuperAdmin: boolean;
  isStaffAdmin: boolean;
  loading: boolean;
  authInitialized: boolean;
  authError: string | null;
  clearError: () => void;
  retryAuthSync: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, name: string, phone: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateProfileData: (data: Partial<UserProfile>) => Promise<void>;
  clearStaffMustChangePassword: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function buildFallbackProfile(firebaseUser: User, isUserAdmin: boolean): UserProfile {
  return {
    uid: firebaseUser.uid,
    displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student',
    email: firebaseUser.email || '',
    phoneNumber: firebaseUser.phoneNumber || '',
    role: isUserAdmin ? 'admin' : 'student',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffAccount | null>(null);
  const [userRole, setUserRole] = useState<AppUserRole>('student');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearError = () => setAuthError(null);

  // Check admin privileges via email or admin document (bounded timeout so UI never freezes)
  const checkIsAdmin = useCallback(async (currentUser: User | null): Promise<boolean> => {
    if (!currentUser || !currentUser.email) return false;

    // Hardcoded authoritative bootstrap admin email
    if (currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      return true;
    }

    try {
      const adminDoc = await withTimeout(
        getDoc(doc(db, 'admins', currentUser.uid)),
        5000,
        'Admin status lookup'
      );
      if (adminDoc.exists()) {
        return true;
      }
    } catch (err) {
      appLogger.authWarn('Admin document check skipped due to timeout or permissions', err);
    }

    return false;
  }, []);

  // Sync profile & authoritative RBAC role (super_admin | staff_admin | student)
  const syncProfile = useCallback(async (firebaseUser: User) => {
    const isEmailBootstrapAdmin =
      firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

    try {
      const isUserSuperAdmin = await checkIsAdmin(firebaseUser);
      setIsAdmin(isUserSuperAdmin);

      let activeStaffDoc: StaffAccount | null = null;
      if (!isUserSuperAdmin) {
        try {
          const staffSnap = await withTimeout(
            getDoc(doc(db, 'staff_accounts', firebaseUser.uid)),
            5000,
            'Staff status lookup'
          );
          if (staffSnap.exists()) {
            const candidate = staffSnap.data() as StaffAccount;
            if (candidate.role === 'staff_admin' && candidate.active === true) {
              activeStaffDoc = candidate;
            }
          }
        } catch (staffErr) {
          appLogger.authWarn('Staff account check skipped due to timeout or permissions', staffErr);
        }
      }

      setStaffProfile(activeStaffDoc);
      setUserRole(
        isUserSuperAdmin
          ? 'super_admin'
          : activeStaffDoc
          ? 'staff_admin'
          : 'student'
      );

      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await withTimeout(getDoc(userRef), 6000, 'Profile fetch');

      if (userSnap.exists()) {
        const existing = userSnap.data() as UserProfile;
        if ((!existing.displayName || existing.displayName === 'Student') && firebaseUser.displayName) {
          try {
            await withTimeout(
              updateDoc(userRef, {
                displayName: firebaseUser.displayName,
                updatedAt: new Date().toISOString()
              }),
              4000,
              'Profile display name sync'
            );
            existing.displayName = firebaseUser.displayName;
          } catch {
            // Non-fatal
          }
        }
        setProfile(existing);
      } else {
        const newProfile = buildFallbackProfile(firebaseUser, isUserSuperAdmin);
        setProfile(newProfile);
        if (!activeStaffDoc) {
          await withTimeout(setDoc(userRef, newProfile), 6000, 'Profile creation');
        }
      }

      if (isUserSuperAdmin) {
        try {
          await withTimeout(
            setDoc(
              doc(db, 'admins', firebaseUser.uid),
              {
                email: firebaseUser.email,
                addedAt: new Date().toISOString(),
                role: 'superadmin'
              },
              { merge: true }
            ),
            4000,
            'Admin record bootstrap'
          );
        } catch (e) {
          appLogger.authWarn('Could not bootstrap admins collection doc', e);
        }
      }
    } catch (err: any) {
      appLogger.authWarn('Profile sync fell back to Firebase Auth user data', err, {
        uid: firebaseUser.uid
      });
      setIsAdmin((prev) => prev || isEmailBootstrapAdmin);
      if (isEmailBootstrapAdmin) {
        setUserRole('super_admin');
      }
      setProfile((prev) => prev || buildFallbackProfile(firebaseUser, isEmailBootstrapAdmin));
    }
  }, [checkIsAdmin]);

  const retryAuthSync = useCallback(async () => {
    const current = auth.currentUser;
    if (current) {
      setUser(current);
      await syncProfile(current);
    }
    setAuthInitialized(true);
    setLoading(false);
  }, [syncProfile]);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | null = null;

    // Non-blocking connectivity check
    testConnection().catch(() => {});

    // Hard safety timeout so public/protected routes NEVER remain stuck on initial auth check
    const authWatchdog = setTimeout(() => {
      if (isMounted) {
        appLogger.authWarn('Auth initialization safety timer elapsed; releasing UI');
        setLoading(false);
        setAuthInitialized(true);
      }
    }, 7000);

    const startAuthFlow = async () => {
      // Resolve redirect sign-in first (if returning from Google OAuth redirect) without blocking forever
      try {
        const redirectResult = await withTimeout(
          getRedirectResult(auth),
          5000,
          'OAuth redirect check'
        );
        if (isMounted && redirectResult && redirectResult.user) {
          setUser(redirectResult.user);
          await syncProfile(redirectResult.user);
        }
      } catch (err: any) {
        if (isMounted && err && err.code) {
          appLogger.auth('Redirect sign-in error', err, { code: err.code });
          const msg = getFriendlyErrorMessage(err.code, err.message);
          setAuthError(msg);
        }
      }

      if (!isMounted) return;

      // Single source of truth for authentication state
      try {
        unsubscribe = onAuthStateChanged(
          auth,
          async (currentUser) => {
            if (!isMounted) return;
            setUser(currentUser);

            // Immediately set baseline fallback state so UI stays responsive even if Firestore is slow
            if (currentUser) {
              const bootstrapAdmin =
                currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
              setProfile((prev) =>
                prev && prev.uid === currentUser.uid
                  ? prev
                  : buildFallbackProfile(currentUser, bootstrapAdmin)
              );
              if (bootstrapAdmin) setIsAdmin(true);

              try {
                await syncProfile(currentUser);
                recordUserSession(currentUser).catch(() => {});
              } catch (err) {
                appLogger.authWarn('Could not sync user profile in onAuthStateChanged', err);
              }
            } else {
              setProfile(null);
              setStaffProfile(null);
              setUserRole('student');
              setIsAdmin(false);
            }

            if (isMounted) {
              clearTimeout(authWatchdog);
              setLoading(false);
              setAuthInitialized(true);
            }
          },
          (authErr) => {
            appLogger.auth('onAuthStateChanged listener error', authErr);
            if (isMounted) {
              clearTimeout(authWatchdog);
              setLoading(false);
              setAuthInitialized(true);
            }
          }
        );
      } catch (listenerErr) {
        appLogger.auth('Failed to attach onAuthStateChanged listener', listenerErr);
        if (isMounted) {
          clearTimeout(authWatchdog);
          setLoading(false);
          setAuthInitialized(true);
        }
      }
    };

    startAuthFlow();

    return () => {
      isMounted = false;
      clearTimeout(authWatchdog);
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [syncProfile]);

  const loginWithEmail = async (email: string, pass: string) => {
    setLoading(true);
    setAuthError(null);
    try {
      const res = await signInWithEmailAndPassword(auth, email.trim(), pass);
      setUser(res.user);
      await syncProfile(res.user);
    } catch (err: any) {
      const message = getFriendlyErrorMessage(err.code);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const registerWithEmail = async (email: string, pass: string, name: string, phone: string) => {
    setLoading(true);
    setAuthError(null);
    try {
      const cleanedPhone = phone.replace(/\D/g, '');
      if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
        throw new Error('Please enter a valid 10-digit Indian mobile number');
      }

      const res = await createUserWithEmailAndPassword(auth, email.trim(), pass);
      await updateFirebaseProfile(res.user, { displayName: name.trim() });

      const isUserAdmin = res.user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

      const newProfile: UserProfile = {
        uid: res.user.uid,
        displayName: name.trim(),
        email: email.trim(),
        phoneNumber: cleanedPhone,
        role: isUserAdmin ? 'admin' : 'student',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'users', res.user.uid), newProfile);
      setUser(res.user);
      setProfile(newProfile);
      setIsAdmin(isUserAdmin);
    } catch (err: any) {
      const message = getFriendlyErrorMessage(err.code) || err.message;
      setAuthError(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async () => {
    setLoading(true);
    setAuthError(null);
    try {
      // MKR Academy Android APK: Use native Android Credential Manager Google Account Picker
      if (isAndroidWebViewApp()) {
        if (!hasNativeGoogleSignInBridge()) {
          throw new Error(
            'Native Google Account picker requires the updated MKR Academy Android App. Please update the app or sign in using email and password.'
          );
        }

        const nativeResult = await requestNativeAndroidGoogleSignIn();
        const credential = nativeResult.rawNonce
          ? new OAuthProvider('google.com').credential({
              idToken: nativeResult.idToken,
              rawNonce: nativeResult.rawNonce
            })
          : GoogleAuthProvider.credential(nativeResult.idToken);

        const res = await signInWithCredential(auth, credential);
        if (res && res.user) {
          setUser(res.user);
          await syncProfile(res.user);
        }
        return;
      }

      // Website (Desktop & Mobile Browsers): Preserve standard Firebase Web Google Sign-In
      const provider = new GoogleAuthProvider();
      provider.addScope('email');
      provider.addScope('profile');
      provider.setCustomParameters({
        prompt: 'select_account'
      });

      let res;
      try {
        res = await signInWithPopup(auth, provider);
      } catch (popupErr: any) {
        console.warn('signInWithPopup encountered an issue:', popupErr);
        // If popup was blocked by browser or in restricted iframe, fallback to redirect
        if (
          popupErr.code === 'auth/popup-blocked' ||
          popupErr.code === 'auth/cancelled-popup-request' ||
          (popupErr.message && popupErr.message.includes('popup'))
        ) {
          try {
            await signInWithRedirect(auth, provider);
            return;
          } catch (redirectErr: any) {
            console.error('signInWithRedirect also failed:', redirectErr);
            throw popupErr;
          }
        }
        throw popupErr;
      }

      if (res && res.user) {
        setUser(res.user);
        await syncProfile(res.user);
      }
    } catch (err: any) {
      console.error('Google Sign-In Error:', err);
      const message = getFriendlyErrorMessage(err.code, err.message);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await signOut(auth);
      if (isAndroidWebViewApp()) {
        clearNativeAndroidGoogleSession();
      }
      setUser(null);
      setProfile(null);
      setStaffProfile(null);
      setUserRole('student');
      setIsAdmin(false);
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (email: string) => {
    setLoading(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      const message = getFriendlyErrorMessage(err.code);
      setAuthError(message);
      throw new Error(message);
    } finally {
      setLoading(false);
    }
  };

  const updateProfileData = async (data: Partial<UserProfile>) => {
    if (!user) throw new Error('Not authenticated');
    try {
      const userRef = doc(db, 'users', user.uid);
      const updated = {
        ...data,
        updatedAt: new Date().toISOString()
      };
      await updateDoc(userRef, updated);
      setProfile(prev => prev ? { ...prev, ...updated } : null);
    } catch (err: any) {
      throw new Error(err.message || 'Failed to update profile');
    }
  };

  const clearStaffMustChangePassword = async () => {
    if (!user) throw new Error('Not authenticated');
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'staff_accounts', user.uid), {
      mustChangePassword: false,
      passwordChangedAt: now,
      updatedAt: now
    });
    setStaffProfile((prev) =>
      prev ? { ...prev, mustChangePassword: false, passwordChangedAt: now, updatedAt: now } : null
    );
  };

  const isSuperAdmin = userRole === 'super_admin' || isAdmin;
  const isStaffAdmin = userRole === 'staff_admin' && Boolean(staffProfile?.active);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        staffProfile,
        userRole,
        isAdmin: isSuperAdmin,
        isSuperAdmin,
        isStaffAdmin,
        loading,
        authInitialized,
        authError,
        clearError,
        retryAuthSync,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        logout,
        resetPassword,
        updateProfileData,
        clearStaffMustChangePassword
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

function getFriendlyErrorMessage(code?: string, fallbackMessage?: string): string {
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This user account has been disabled.';
    case 'auth/user-not-found':
      return 'No account found with this email.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please login instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion. Please try again.';
    case 'auth/popup-blocked':
      return 'Google sign-in popup was blocked by your browser. Please allow popups or try again.';
    case 'auth/cancelled-popup-request':
      return 'Google sign-in request was cancelled. Please try again.';
    case 'auth/unauthorized-domain':
      return `Domain (${currentHost}) is not authorized for Google Sign-In in Firebase. Please add "${currentHost}" in Firebase Console > Authentication > Settings > Authorized domains.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in Firebase Console. Please enable the Google provider in Firebase Console > Authentication > Sign-in method.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with the same email address using a different sign-in method.';
    case 'CANCELLED':
      return 'Google sign-in was cancelled. Please select a Google account to continue.';
    case 'NO_CREDENTIAL':
      return 'No Google account found on this device. Please add a Gmail account in Android Settings and try again.';
    case 'NETWORK_ERROR':
      return 'Network connection error. Please check your internet connection and try again.';
    case 'auth/network-request-failed':
      return 'Network connection error. Please check your internet connection and try again.';
    default:
      if (fallbackMessage && !fallbackMessage.includes('[object Object]')) {
        return fallbackMessage;
      }
      return 'Authentication failed. Please verify your details and try again.';
  }
}
