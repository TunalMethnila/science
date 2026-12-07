import { FormEvent, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Printer,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { PageView, RegistrationStatus } from '../types/club';
import {
  DuplicateRegistrationError,
  lookupRegistrationStatus,
  submitStudentRegistration,
} from '../utils/clubService';
import { copyTextToClipboard, formatDisplayDate } from '../utils/eventHelpers';

interface RegisterPageProps {
  onNavigate: (page: PageView) => void;
  onNotify?: (message: string) => void;
}

interface SubmittedReceipt {
  refNumber: string;
  fullName: string;
  grade: string;
  interest: string;
  submittedAt: string;
}

const SCIENCE_INTERESTS = [
  'General Science',
  'Physics & Astronomy',
  'Chemistry & Materials',
  'Biology & Environmental Science',
  'Robotics & Computing',
];

const MAX_MOTIVATION_LEN = 600;

export function RegisterPage({ onNavigate, onNotify }: RegisterPageProps) {
  const [fullName, setFullName] = useState('');
  const [grade, setGrade] = useState('');
  const [contact, setContact] = useState('');
  const [interest, setInterest] = useState(SCIENCE_INTERESTS[0]);
  const [motivation, setMotivation] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [isDuplicateError, setIsDuplicateError] = useState(false);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // Status check state
  const [showStatusCheck, setShowStatusCheck] = useState(false);
  const [checkName, setCheckName] = useState('');
  const [checkContact, setCheckContact] = useState('');
  const [checking, setChecking] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    found: boolean;
    refNumber?: string;
    status?: RegistrationStatus;
    submittedAt?: string;
  } | null>(null);

  const handleCopyRef = async (refNumber: string) => {
    const ok = await copyTextToClipboard(refNumber);
    if (ok) {
      setCopiedRef(true);
      onNotify?.(`Reference ${refNumber} copied.`);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } else {
      onNotify?.('Could not copy reference number.');
    }
  };

  const runLookup = async (nameToCheck: string, contactToCheck: string) => {
    if (!nameToCheck.trim() || !contactToCheck.trim()) return;
    setChecking(true);
    setLookupResult(null);
    try {
      const res = await lookupRegistrationStatus(nameToCheck, contactToCheck);
      if (res) {
        setLookupResult({ found: true, ...res });
      } else {
        setLookupResult({ found: false });
      }
    } catch {
      setLookupResult({ found: false });
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsDuplicateError(false);
    if (!fullName.trim() || !grade.trim() || !contact.trim()) {
      setError('Please enter your full name, grade/class, and contact information.');
      return;
    }
    if (!guardianConsent) {
      setError(
        'Please confirm parent/guardian or teacher permission before submitting.',
      );
      return;
    }

    setSubmitting(true);
    setError('');
    const submittedName = fullName.trim();
    const submittedGrade = grade.trim();
    const submittedInterest = interest;
    try {
      const { refNumber } = await submitStudentRegistration({
        fullName: submittedName,
        grade: submittedGrade,
        contact: contact.trim(),
        interest: submittedInterest,
        motivation: motivation.trim(),
        guardianConsent,
      });

      setReceipt({
        refNumber,
        fullName: submittedName,
        grade: submittedGrade,
        interest: submittedInterest,
        submittedAt: new Date().toISOString().slice(0, 10),
      });
      onNotify?.(`Registration submitted (${refNumber}).`);
      setFullName('');
      setGrade('');
      setContact('');
      setMotivation('');
      setGuardianConsent(false);
    } catch (err) {
      if (err instanceof DuplicateRegistrationError) {
        setIsDuplicateError(true);
        setError(
          `A registration for this student already exists (Reference: ${err.refNumber}, Status: ${err.status.toUpperCase()}).`,
        );
      } else {
        setError('Unable to submit registration right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJumpToDuplicateLookup = () => {
    const targetName = fullName.trim();
    const targetContact = contact.trim();
    setCheckName(targetName);
    setCheckContact(targetContact);
    setShowStatusCheck(true);
    void runLookup(targetName, targetContact);
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    await runLookup(checkName, checkContact);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-12 space-y-8">
      <div className="no-print">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-400 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Home</span>
        </button>

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-50 text-balance">
          Join Sivali Junior Science Club
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-400">
          Student membership registration is stored securely in the central club database for review by the club Admin.
        </p>
      </div>

      {/* Mode Switch: Apply vs Check Status */}
      <div className="no-print glass-panel-subtle inline-flex rounded-lg p-1 gap-1">
        <button
          type="button"
          onClick={() => setShowStatusCheck(false)}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            !showStatusCheck
              ? 'bg-slate-100 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          New Application
        </button>
        <button
          type="button"
          onClick={() => setShowStatusCheck(true)}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            showStatusCheck
              ? 'bg-slate-100 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Check Application Status
        </button>
      </div>

      {showStatusCheck ? (
        <div className="glass-panel rounded-lg p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-100">
              Application Status Lookup
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Enter the exact full name and contact number/email used during registration to view your reference number and approval status.
            </p>
          </div>

          <form onSubmit={handleLookup} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lookup-name"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Student Full Name
              </label>
              <input
                id="lookup-name"
                type="text"
                required
                value={checkName}
                onChange={(e) => setCheckName(e.target.value)}
                placeholder="Enter full name"
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="lookup-contact"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Contact Number or Email
              </label>
              <input
                id="lookup-contact"
                type="text"
                required
                value={checkContact}
                onChange={(e) => setCheckContact(e.target.value)}
                placeholder="Enter contact used"
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={checking}
                className="inline-flex items-center gap-2 rounded-md bg-slate-100 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-white disabled:opacity-60 transition-colors"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{checking ? 'Checking...' : 'Check Status'}</span>
              </button>
            </div>
          </form>

          {lookupResult && (
            <div className="rounded-lg border border-slate-700/70 bg-[#070B14]/80 p-4 text-xs">
              {lookupResult.found ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-slate-400">Reference Number</p>
                    <div className="mt-0.5 flex items-center gap-2">
                      <p className="font-mono text-sm font-semibold tabular-nums text-cyan-300">
                        {lookupResult.refNumber}
                      </p>
                      {lookupResult.refNumber && (
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(lookupResult.refNumber!)}
                          aria-label="Copy reference number"
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
                        >
                          {copiedRef ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedRef ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                    {lookupResult.submittedAt && (
                      <p className="mt-1 text-slate-400 font-mono tabular-nums">
                        Submitted {formatDisplayDate(lookupResult.submittedAt)}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-slate-400">Status</p>
                    <p
                      className={`mt-0.5 font-semibold capitalize ${
                        lookupResult.status === 'approved'
                          ? 'text-emerald-400'
                          : lookupResult.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {lookupResult.status}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-slate-300">
                  No matching registration was found for that name and contact.
                </p>
              )}
            </div>
          )}
        </div>
      ) : receipt ? (
        <div className="glass-panel rounded-lg border-emerald-500/35 p-6 sm:p-8 space-y-6">
          <div className="text-center">
            <CheckCircle2
              className="mx-auto h-10 w-10 text-emerald-400 no-print"
              aria-hidden="true"
            />
            <p className="hidden print:block text-xs font-semibold text-slate-700 mb-1">
              Sivali Junior Science Club · Membership Confirmation Slip
            </p>
            <h2 className="mt-3 font-display text-xl sm:text-2xl font-semibold text-slate-100 print-dark-text">
              Registration Submitted
            </h2>
            <p className="mt-3 text-xs text-slate-400 print-dark-text">
              Reference Number
            </p>
            <div className="mt-1 inline-flex items-center gap-2">
              <p className="font-mono text-lg font-bold tabular-nums text-cyan-300 print-dark-text">
                {receipt.refNumber}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyRef(receipt.refNumber)}
                aria-label="Copy reference number"
                className="no-print inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0A0D14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
              >
                {copiedRef ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedRef ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <dl className="mx-auto max-w-md divide-y divide-slate-800 border-t border-b border-slate-800 text-xs">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-400 print-dark-text">Student</dt>
              <dd className="font-medium text-slate-100 print-dark-text text-right">
                {receipt.fullName}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-400 print-dark-text">Grade / Class</dt>
              <dd className="font-medium text-slate-100 print-dark-text text-right">
                {receipt.grade}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-400 print-dark-text">Interest Area</dt>
              <dd className="font-medium text-slate-100 print-dark-text text-right">
                {receipt.interest}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-400 print-dark-text">Submitted</dt>
              <dd className="font-mono tabular-nums text-slate-200 print-dark-text text-right">
                {formatDisplayDate(receipt.submittedAt)}
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-400 print-dark-text">Status</dt>
              <dd className="font-semibold text-amber-300 print-dark-text text-right">
                Pending Admin Review
              </dd>
            </div>
          </dl>

          <p className="text-center text-xs text-slate-400 max-w-md mx-auto print-dark-text">
            Save this reference number. You can check your approval status anytime from the Register page using your name and contact details.
          </p>

          <div className="no-print flex flex-wrap justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0D111A] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Slip</span>
            </button>
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="rounded-md border border-slate-700 bg-[#0D111A] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
            >
              Submit Another
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="rounded-md bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white transition-colors"
            >
              Return Home
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="glass-panel rounded-lg p-6 sm:p-8 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-200 space-y-2"
            >
              <p>{error}</p>
              {isDuplicateError && (
                <button
                  type="button"
                  onClick={handleJumpToDuplicateLookup}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-cyan-200 transition-colors"
                >
                  <span>Check status with these details</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reg-fullname"
                className="block text-sm font-medium text-slate-200 mb-1.5"
              >
                Student Full Name
              </label>
              <input
                id="reg-fullname"
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter student full name"
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="reg-grade"
                className="block text-sm font-medium text-slate-200 mb-1.5"
              >
                Grade / Class
              </label>
              <input
                id="reg-grade"
                type="text"
                required
                maxLength={40}
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="e.g. Grade 8-B"
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reg-contact"
                className="block text-sm font-medium text-slate-200 mb-1.5"
              >
                Parent / Student Contact Number or Email
              </label>
              <input
                id="reg-contact"
                type="text"
                required
                maxLength={120}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Phone number or email"
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="reg-interest"
                className="block text-sm font-medium text-slate-200 mb-1.5"
              >
                Area of Interest
              </label>
              <select
                id="reg-interest"
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
                className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {SCIENCE_INTERESTS.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label
                htmlFor="reg-motivation"
                className="block text-sm font-medium text-slate-200"
              >
                Why would you like to join? (Optional)
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {motivation.length} / {MAX_MOTIVATION_LEN}
              </span>
            </div>
            <textarea
              id="reg-motivation"
              rows={3}
              maxLength={MAX_MOTIVATION_LEN}
              value={motivation}
              onChange={(e) => setMotivation(e.target.value)}
              placeholder="Share your science interests or projects you want to explore..."
              className="w-full rounded-md border border-slate-700/80 bg-[#070B14]/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Privacy Notice & Guardian Consent */}
          <div className="rounded-lg border border-slate-700/70 bg-[#070B14]/70 p-4 space-y-3 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-200">
                  Student Privacy Notice:
                </span>{' '}
                Information submitted here is used solely by Sivali Junior Science Club Teachers-in-Charge and Admin to coordinate club membership and session updates. It is never published publicly.
              </p>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={guardianConsent}
                onChange={(e) => setGuardianConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-[#0F141F] text-cyan-400 focus:ring-cyan-400"
              />
              <span className="text-slate-200 leading-snug">
                I confirm that my parent/guardian and class teacher approve my application to join Sivali Junior Science Club.
              </span>
            </label>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-100 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-white transition-colors disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Registration'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
