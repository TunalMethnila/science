import { FormEvent, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Settings, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { MemberAccount } from '../types/club';
import {
  RateLimitError,
  bootstrapAdminPassword,
  fetchAuthStatus,
  loginWithNameAndPassword,
} from '../utils/clubService';

interface AdminSettingsModalProps {
  open: boolean;
  loggedInMember: MemberAccount | null;
  onClose: () => void;
  onOpenAdminSettings: () => void;
  onAdminAuthenticated: (member: MemberAccount) => void;
}

export function AdminSettingsModal({
  open,
  loggedInMember,
  onClose,
  onOpenAdminSettings,
  onAdminAuthenticated,
}: AdminSettingsModalProps) {
  const [step, setStep] = useState<'confirm' | 'password'>('confirm');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const isAlreadyAdmin =
    loggedInMember?.tier === 'admin' || loggedInMember?.role === 'Admin';

  useEffect(() => {
    if (!open) {
      setStep('confirm');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setError('');
      setSubmitting(false);
      return;
    }

    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (active) setAdminClaimed(res.adminClaimed);
      })
      .catch(() => {
        if (active) setAdminClaimed(true);
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open && step === 'password') {
      const id = window.setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [open, step, adminClaimed]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setSecondsRemaining(0);
      return;
    }
    const updateTimer = () => {
      setSecondsRemaining(
        Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)),
      );
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  const handleConfirmYes = () => {
    setError('');
    if (isAlreadyAdmin) {
      onClose();
      onOpenAdminSettings();
      return;
    }
    setStep('password');
  };

  const handleAdminSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (Date.now() < cooldownUntil) {
      setError(
        `Too many failed attempts. Please wait ${secondsRemaining}s before trying again.`,
      );
      return;
    }
    if (!password) {
      setError('Please enter the Admin password.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const member = await loginWithNameAndPassword({
        name: 'Admin',
        password,
        selectedRole: 'Admin',
        portal: 'top-board',
      });
      setPassword('');
      onClose();
      onAdminAuthenticated(member);
    } catch (err) {
      if (err instanceof RateLimitError) {
        setCooldownUntil(Date.now() + err.retryAfterSeconds * 1000);
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Invalid Admin password. Please try again.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Admin password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const adminAccount = await bootstrapAdminPassword(password);
      setAdminClaimed(true);
      setPassword('');
      setConfirmPassword('');
      onClose();
      onAdminAuthenticated(adminAccount);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save Admin password. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const showInitialClaim = adminClaimed === false;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-settings-modal-title"
        >
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-sm rounded-lg border border-slate-800 bg-[#0D111A] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-800 bg-[#131926] text-cyan-400">
                  {step === 'confirm' ? (
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div>
                  <h2
                    id="admin-settings-modal-title"
                    className="font-display text-lg font-semibold text-slate-50"
                  >
                    {step === 'confirm'
                      ? 'Site Settings'
                      : showInitialClaim
                        ? 'Set Admin Password'
                        : 'Admin Verification'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {step === 'confirm' ? (
              <div className="mt-5 space-y-5">
                <p className="text-sm text-slate-300 leading-relaxed">
                  Do you want to edit settings?
                </p>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-slate-700 bg-[#101520] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
                  >
                    No
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmYes}
                    className="rounded-md bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors"
                  >
                    Yes
                  </button>
                </div>
              </div>
            ) : showInitialClaim ? (
              <form onSubmit={handleClaimAdmin} className="mt-5 space-y-4">
                <p className="text-xs text-slate-400 leading-relaxed">
                  First-time setup: create a password for the Admin account to
                  manage club settings and officers.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="settings-admin-new-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Create Admin Password (min. 8 characters)
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      ref={passwordInputRef}
                      id="settings-admin-new-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Admin password"
                      className="w-full rounded-md border border-slate-700 bg-[#070B14] py-2.5 pl-9 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-admin-confirm-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Confirm Admin Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="settings-admin-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat Admin password"
                      className="w-full rounded-md border border-slate-700 bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-slate-700 bg-[#101520] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{submitting ? 'Saving...' : 'Save & Continue'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleAdminSignIn} className="mt-5 space-y-4">
                <p className="text-xs text-slate-400 leading-relaxed">
                  Enter the Admin password to edit club settings.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="settings-admin-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Admin Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      ref={passwordInputRef}
                      id="settings-admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Admin password"
                      className="w-full rounded-md border border-slate-700 bg-[#070B14] py-2.5 pl-9 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-slate-700 bg-[#101520] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || secondsRemaining > 0}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Verifying...'
                        : secondsRemaining > 0
                          ? `Wait ${secondsRemaining}s`
                          : 'Continue'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
