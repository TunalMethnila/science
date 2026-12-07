import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  ClubRole,
  MemberAccount,
  PageView,
  PortalContext,
  PublicOfficer,
  TOP_BOARD_ROLES,
} from '../types/club';
import {
  RateLimitError,
  bootstrapAdminPassword,
  fetchAuthStatus,
  loginWithNameAndPassword,
} from '../utils/clubService';

interface RolePortalPageProps {
  portal: PortalContext;
  officers: PublicOfficer[];
  loggedInMember: MemberAccount | null;
  onNavigate: (page: PageView) => void;
  onAuthComplete: (member: MemberAccount) => void;
}

export function RolePortalPage({
  portal,
  officers,
  loggedInMember,
  onNavigate,
  onAuthComplete,
}: RolePortalPageProps) {
  const [selectedRole, setSelectedRole] = useState<ClubRole | 'Any' | null>(null);
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [adminClaimed, setAdminClaimed] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const portalTitle = portal === 'top-board' ? 'Top Board' : 'Committee';
  const portalSubtitle =
    portal === 'top-board'
      ? 'Select your Top Board role and sign in with your name and password.'
      : 'Sign in as a Committee Member (read-only access) or select a Top Board role below.';

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (active) setAdminClaimed(res.adminClaimed);
      })
      .catch(() => {
        if (active) setAdminClaimed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setSecondsRemaining(0);
      return;
    }
    const updateTimer = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setSecondsRemaining(rem);
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!selectedRole) return;
    const focusTimer = window.setTimeout(() => {
      if (selectedRole === 'Committee Member' || loginName.trim()) {
        passwordInputRef.current?.focus();
      } else {
        nameInputRef.current?.focus();
      }
    }, 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRole(null);
        setError('');
        setPassword('');
        setConfirmPassword('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // Focus only when switching role selection
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRole]);

  const handlePasswordSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (Date.now() < cooldownUntil) {
      setError(
        `Too many failed attempts. Please wait ${secondsRemaining}s before trying again.`,
      );
      return;
    }

    const isCommitteeShared = selectedRole === 'Committee Member';
    const cleanName = isCommitteeShared ? 'Committee Member' : loginName.trim();
    if (!cleanName || !password) {
      setError(
        isCommitteeShared
          ? 'Please enter the Committee password.'
          : 'Please enter both your name and password.',
      );
      return;
    }

    setSigningIn(true);
    setError('');
    try {
      const member = await loginWithNameAndPassword({
        name: cleanName,
        password,
        selectedRole,
        portal,
      });
      setPassword('');
      onAuthComplete(member);
    } catch (err) {
      if (err instanceof RateLimitError) {
        setCooldownUntil(Date.now() + err.retryAfterSeconds * 1000);
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Invalid name or password. Please check your credentials and try again.',
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleClaimAdminPassword = async (e: FormEvent) => {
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

    setSigningIn(true);
    try {
      const adminAccount = await bootstrapAdminPassword(password);
      setAdminClaimed(true);
      setPassword('');
      setConfirmPassword('');
      onAuthComplete(adminAccount);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save Admin password. Please try again.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  if (loggedInMember) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="glass-panel rounded-lg p-8 text-center space-y-4">
          <ShieldCheck className="mx-auto h-10 w-10 text-cyan-400" />
          <h1 className="font-display text-2xl font-bold text-slate-50">
            Signed in as {loggedInMember.name}
          </h1>
          <p className="text-sm text-slate-300">
            Role: <span className="text-cyan-300">{loggedInMember.role}</span>
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="rounded-lg bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-white"
            >
              Open Club Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="glass-panel-subtle rounded-lg px-4 py-2.5 text-sm text-slate-200"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showInitialAdminClaim =
    selectedRole === 'Admin' && adminClaimed === false;

  const selectedOfficerPlaceholder =
    selectedRole && selectedRole !== 'Any' && selectedRole !== 'Committee Member'
      ? officers.find((o) => o.role === selectedRole)?.name || 'Enter your name'
      : 'Enter your name';

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <button
        type="button"
        onClick={() => {
          if (selectedRole) {
            setSelectedRole(null);
            setError('');
            setPassword('');
            setConfirmPassword('');
          } else {
            onNavigate('home');
          }
        }}
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-400 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {selectedRole ? `Back to ${portalTitle} Roles` : 'Back to Home'}
        </span>
      </button>

      {!selectedRole ? (
        <div className="space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-800/80 pb-6">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-50">
                {portalTitle}
              </h1>
              <p className="mt-2 text-sm sm:text-base text-slate-400">
                {portalSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedRole('Any');
                setLoginName('');
                setError('');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-colors self-start sm:self-auto shrink-0"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In with Name &amp; Password</span>
            </button>
          </div>

          {portal === 'committee' && (
            <section
              aria-labelledby="committee-members-heading"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="committee-members-heading"
                  className="font-display text-xl font-semibold text-cyan-300"
                >
                  Committee Members
                </h2>
                <span className="text-xs text-slate-400">
                  Read-only access to Budget &amp; Projects
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => {
                    setSelectedRole('Committee Member');
                    setLoginName('');
                  }}
                  className="glass-panel group flex items-center justify-between rounded-lg border-slate-700 px-5 py-4 text-left transition-colors duration-150 hover:border-cyan-400/60 hover:bg-[#131926]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Users
                      className="h-4 w-4 text-cyan-400 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="block font-display text-base font-medium text-slate-100 truncate">
                        Committee Member
                      </span>
                      <span className="block text-xs text-slate-400 truncate">
                        Sign in with Committee password
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 text-cyan-400 transition-transform duration-150 group-hover:translate-x-0.5 shrink-0"
                    aria-hidden="true"
                  />
                </motion.button>
              </div>
            </section>
          )}

          {/* Top Board Roles Grid */}
          <section aria-labelledby="board-roles-heading" className="space-y-4">
            {portal === 'committee' && (
              <h2
                id="board-roles-heading"
                className="font-display text-xl font-semibold text-slate-100"
              >
                Top Board Roles
              </h2>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {TOP_BOARD_ROLES.filter((role) => role !== 'Admin').map((role, index) => {
                const assignedOfficer = officers.find((o) => o.role === role);

                return (
                  <motion.button
                    key={role}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.2,
                      delay: index * 0.03,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    onClick={() => {
                      setSelectedRole(role);
                      if (assignedOfficer?.name) {
                        setLoginName(assignedOfficer.name);
                      } else {
                        setLoginName('');
                      }
                    }}
                    className="glass-panel group flex items-center justify-between rounded-lg px-5 py-4 text-left transition-colors duration-150 hover:border-slate-600 hover:bg-[#131926]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="font-mono text-xs tabular-nums text-cyan-400/80 group-hover:text-cyan-300 shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <span className="block font-display text-base font-medium text-slate-100 truncate">
                          {role}
                        </span>
                        {assignedOfficer && (
                          <span className="block text-xs text-slate-400 truncate">
                            {assignedOfficer.name}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-cyan-300 shrink-0"
                      aria-hidden="true"
                    />
                  </motion.button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-md pt-2"
        >
          <div className="glass-panel rounded-lg p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-xs font-medium text-cyan-400">
                {portalTitle} Portal
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-50">
                {selectedRole === 'Any' ? 'Club Member Sign In' : selectedRole}
              </h1>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                {showInitialAdminClaim
                  ? 'First-time setup: choose a password for the Admin account. Once saved, you can change it or create passwords for other officers anytime from the dashboard.'
                  : selectedRole === 'Committee Member'
                    ? 'Enter the Committee password for read-only access to Club Budget & Projects.'
                    : portal === 'committee' &&
                        selectedRole !== 'Admin' &&
                        selectedRole !== 'Any'
                      ? 'Enter your name and password assigned by the Admin.'
                      : 'Enter your name and password to access this role.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
              >
                {error}
              </div>
            )}

            {showInitialAdminClaim ? (
              <form onSubmit={handleClaimAdminPassword} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-claim-name"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Account Name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-claim-name"
                      type="text"
                      value="Admin"
                      readOnly
                      className="w-full rounded-lg border border-slate-700 bg-[#070B14]/70 py-2.5 pl-9 pr-3 text-sm text-slate-300 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-claim-password"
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
                      id="admin-claim-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Admin password"
                      className="w-full rounded-lg border border-slate-700 bg-[#070B14]/90 py-2.5 pl-9 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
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
                    htmlFor="admin-claim-confirm"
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
                      id="admin-claim-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat Admin password"
                      className="w-full rounded-lg border border-slate-700 bg-[#070B14]/90 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {signingIn
                      ? 'Setting up Admin...'
                      : 'Set Admin Password & Enter'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handlePasswordSignIn} className="space-y-4">
                {selectedRole !== 'Committee Member' && (
                  <div>
                    <label
                      htmlFor="portal-login-name"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Name
                    </label>
                    <div className="relative">
                      <User
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        ref={nameInputRef}
                        id="portal-login-name"
                        type="text"
                        required
                        autoComplete="username"
                        value={loginName}
                        onChange={(e) => setLoginName(e.target.value)}
                        placeholder={selectedOfficerPlaceholder}
                        className="w-full rounded-lg border border-slate-700 bg-[#070B14]/90 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="portal-login-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      ref={passwordInputRef}
                      id="portal-login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-700 bg-[#070B14]/90 py-2.5 pl-9 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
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

                <button
                  type="submit"
                  disabled={signingIn || secondsRemaining > 0}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {signingIn
                      ? 'Signing In...'
                      : secondsRemaining > 0
                        ? `Try again in ${secondsRemaining}s`
                        : 'Sign In'}
                  </span>
                </button>
              </form>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-4">
              Forgot a password? Contact the club Admin to set a new password for your account.
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
}
