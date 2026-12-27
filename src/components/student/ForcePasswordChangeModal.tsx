import React, { useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { ShieldCheck, KeyRound, Eye, EyeOff, Loader2, AlertCircle, LogOut, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

/**
 * Full-screen mandatory password change gate shown to admin-created student accounts
 * on their first login (when profile.mustChangePassword === true).
 */
export const ForcePasswordChangeModal: React.FC = () => {
  const { user, profile, staffProfile, isStaffAdmin, updateProfileData, clearStaffMustChangePassword, logout } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsRelogin, setNeedsRelogin] = useState(false);
  const [done, setDone] = useState(false);

  const mustChangeStaff = Boolean(isStaffAdmin && staffProfile?.mustChangePassword);
  const mustChangeStudent = Boolean(profile?.mustChangePassword);

  if (!user || (!mustChangeStaff && !mustChangeStudent)) return null;

  const displayName = mustChangeStaff
    ? staffProfile?.displayName || 'Staff Member'
    : profile?.displayName || 'Student';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsRelogin(false);

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.');
      return;
    }

    setBusy(true);
    try {
      await updatePassword(user, newPassword);
      if (mustChangeStaff) {
        await clearStaffMustChangePassword();
      }
      if (mustChangeStudent) {
        await updateProfileData({
          mustChangePassword: false,
          passwordChangedAt: new Date().toISOString()
        });
      }
      setNewPassword('');
      setConfirmPassword('');
      setDone(true);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/requires-recent-login') {
        setNeedsRelogin(true);
        setError('For security, please sign out and sign back in with your temporary password, then set your new password.');
      } else if (code === 'auth/weak-password') {
        setError('Password is too weak. Please mix uppercase, lowercase, numbers, and symbols.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network error while updating password. Please check your connection and retry.');
      } else {
        setError(err?.message || 'Could not update your password. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[11000] bg-stone-900/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Set your new password"
    >
      <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="bg-gradient-to-r from-red-800 to-red-700 text-white px-6 py-5 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mx-auto">
            {done ? <CheckCircle2 className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          </div>
          <h2 className="text-lg font-extrabold">Set Your New Password</h2>
          <p className="text-xs text-red-100 leading-relaxed">
            Welcome to MKR Academy, <strong>{displayName}</strong>! Please replace your temporary password to secure your account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              New Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full pl-9 pr-10 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                autoComplete="new-password"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label={showNew ? 'Hide password' : 'Show password'}
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Confirm New Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="w-full pl-9 pr-10 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-red-600 focus:bg-white"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || needsRelogin}
            className="w-full py-3 rounded-xl bg-red-700 hover:bg-red-800 disabled:bg-stone-300 text-white text-sm font-bold flex items-center justify-center space-x-2 cursor-pointer transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{busy ? 'Updating Password...' : 'Save Password & Continue'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => logout()}
            className="w-full py-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-600 text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </form>
      </div>
    </div>
  );
};
