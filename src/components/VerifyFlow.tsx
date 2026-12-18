import { useEffect, useRef, useState } from 'react';
import {
  type ConfirmationResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { auth, firebaseProjectId } from '../lib/firebase';
import { type TestPhoneEntry, type VerificationLog } from '../lib/firestoreService';
import {
  CODE_PATTERN,
  COUNTRY_OPTIONS,
  formatFirebaseAuthError,
  normalizeE164,
  parsePhoneForInputs,
  PHONE_PATTERN,
} from '../lib/validation';
import { VerificationCodeInput } from './VerificationCodeInput';

declare global {
  interface Window {
    recaptchaVerifier?: RecaptchaVerifier;
  }
}

interface VerifyFlowProps {
  user: User | null;
  testNumbers: TestPhoneEntry[];
  logs: VerificationLog[];
  logsLoading: boolean;
  prefillRequest: { phoneNumber: string; verificationCode?: string; nonce: number } | null;
  onLogAttempt: (entry: {
    phoneNumber: string;
    method: 'firebase_phone_auth' | 'firebase_test_number';
    outcome: 'code_sent' | 'verified' | 'failed';
    errorCode?: string;
  }) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onOpenSetupGuide: () => void;
  onSignOut: () => Promise<void>;
}

const RESEND_COOLDOWN_SECONDS = 30;

function formatLogTime(timestamp: VerificationLog['createdAt']): string {
  if (!timestamp) return 'Just now';
  try {
    return timestamp.toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function VerifyFlow({
  user,
  testNumbers,
  logs,
  logsLoading,
  prefillRequest,
  onLogAttempt,
  onDeleteLog,
  onOpenSetupGuide,
  onSignOut,
}: VerifyFlowProps) {
  const [dialCode, setDialCode] = useState('+1');
  const [localPhone, setLocalPhone] = useState('');
  const [code, setCode] = useState('');
  const [referenceCode, setReferenceCode] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [sentToNumber, setSentToNumber] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [phoneError, setPhoneError] = useState<{ message: string; showSetupHint?: boolean } | null>(null);
  const [codeError, setCodeError] = useState<{ message: string; showSetupHint?: boolean } | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);

  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  const fullE164 = normalizeE164(dialCode, localPhone);
  const isPhoneValid = PHONE_PATTERN.test(fullE164);
  const isCodeValid = CODE_PATTERN.test(code);

  const matchedTestNumber = testNumbers.find((entry) => entry.phoneNumber === fullE164);

  useEffect(() => {
    if (!prefillRequest) return;
    const parsed = parsePhoneForInputs(prefillRequest.phoneNumber);
    setDialCode(parsed.dial);
    setLocalPhone(parsed.local);
    if (prefillRequest.verificationCode) {
      setReferenceCode(prefillRequest.verificationCode);
      setCode('');
    } else {
      setReferenceCode(null);
    }
    setPhoneError(null);
    setCodeError(null);
    setStatusMessage(`Loaded ${prefillRequest.phoneNumber} into the phone field.`);
    setVerifiedPhone(null);
  }, [prefillRequest]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    return () => {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch {
          // Ignore verifier cleanup errors during unmount.
        }
        delete window.recaptchaVerifier;
      }
    };
  }, []);

  const ensureRecaptcha = (): RecaptchaVerifier => {
    if (window.recaptchaVerifier) {
      try {
        window.recaptchaVerifier.clear();
      } catch {
        // Ignore stale verifier clear error.
      }
      delete window.recaptchaVerifier;
    }

    if (!recaptchaContainerRef.current) {
      throw new Error('Verification container is not ready. Reload the page and try again.');
    }

    recaptchaContainerRef.current.innerHTML = '';
    const verifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
      size: 'invisible',
      callback: () => {
        // reCAPTCHA solved; signInWithPhoneNumber proceeds automatically.
      },
      'expired-callback': () => {
        setPhoneError({
          message: 'reCAPTCHA expired before sending. Click Send Code to try again.',
        });
      },
    });
    window.recaptchaVerifier = verifier;
    return verifier;
  };

  const handleSendCode = async () => {
    setPhoneError(null);
    setCodeError(null);
    setStatusMessage(null);
    setVerifiedPhone(null);

    if (!isPhoneValid) {
      setPhoneError({
        message: 'Enter a valid international phone number (for example, +1 650-555-3434).',
      });
      return;
    }

    setSending(true);
    const method = matchedTestNumber ? 'firebase_test_number' : 'firebase_phone_auth';

    try {
      const verifier = ensureRecaptcha();
      const result = await signInWithPhoneNumber(auth, fullE164, verifier);
      setConfirmationResult(result);
      setSentToNumber(fullE164);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStatusMessage(
        `Verification code sent to ${fullE164}. Enter the 6-digit code in step 02.`
      );
      if (user) {
        await onLogAttempt({
          phoneNumber: fullE164,
          method,
          outcome: 'code_sent',
        });
      }
    } catch (error) {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch {
          // Ignore verifier reset failure.
        }
        delete window.recaptchaVerifier;
      }
      const mapped = formatFirebaseAuthError(error, firebaseProjectId);
      setPhoneError({ message: mapped.message, showSetupHint: mapped.showSetupHint });
      if (user) {
        await onLogAttempt({
          phoneNumber: fullE164,
          method,
          outcome: 'failed',
          errorCode: mapped.code,
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleVerifyCode = async (overrideCode?: string) => {
    const codeToVerify = overrideCode ?? code;
    setCodeError(null);
    setStatusMessage(null);

    if (!CODE_PATTERN.test(codeToVerify)) {
      setCodeError({
        message: 'Enter all 6 digits of your verification code.',
      });
      return;
    }

    if (!confirmationResult) {
      setCodeError({
        message: 'Send a verification code in step 01 first so Firebase can validate this code.',
        showSetupHint: true,
      });
      return;
    }

    setVerifying(true);
    const activePhone = sentToNumber ?? fullE164;
    const method = matchedTestNumber ? 'firebase_test_number' : 'firebase_phone_auth';

    try {
      const credential = await confirmationResult.confirm(codeToVerify);
      const confirmedPhone = credential.user.phoneNumber ?? activePhone;
      setVerifiedPhone(confirmedPhone);
      setConfirmationResult(null);
      setStatusMessage(`Phone number ${confirmedPhone} verified successfully.`);
      setCode('');
      setReferenceCode(null);

      // Log attempt after credential sign-in settles with current user.
      await onLogAttempt({
        phoneNumber: confirmedPhone,
        method,
        outcome: 'verified',
      });
    } catch (error) {
      const mapped = formatFirebaseAuthError(error, firebaseProjectId);
      setCodeError({ message: mapped.message, showSetupHint: mapped.showSetupHint });
      if (user) {
        await onLogAttempt({
          phoneNumber: activePhone,
          method,
          outcome: 'failed',
          errorCode: mapped.code,
        });
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleUseReferenceCode = () => {
    const targetCode = referenceCode ?? matchedTestNumber?.verificationCode;
    if (targetCode) {
      setCode(targetCode);
      setCodeError(null);
    }
  };

  const activeReference = referenceCode ?? matchedTestNumber?.verificationCode ?? null;

  return (
    <div className="space-y-8">
      {/* Verified session summary when signed in */}
      {user && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {user.phoneNumber
                  ? `Verified phone: ${user.phoneNumber}`
                  : `Signed in as ${user.email || user.displayName || 'Account'}`}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                UID: {user.uid}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Sign out
          </button>
        </div>
      )}

      {/* Primary Two-Step Verification Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Step 01: Phone Number */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">01. Phone Number</h2>
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                Enter your mobile number or a fictional test number from Firebase Console.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="country-dial" className="block text-sm font-medium text-slate-800">
                Country code &amp; number
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  id="country-dial"
                  value={dialCode}
                  onChange={(e) => {
                    setDialCode(e.target.value);
                    setPhoneError(null);
                  }}
                  className="h-12 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200 sm:w-48 shrink-0"
                >
                  {COUNTRY_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.dial}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <input
                  id="phone-number-input"
                  type="tel"
                  autoComplete="tel"
                  value={localPhone}
                  onChange={(e) => {
                    setLocalPhone(e.target.value);
                    setPhoneError(null);
                    setReferenceCode(null);
                  }}
                  placeholder="650-555-3434"
                  className={`flex-1 h-12 px-4 rounded-lg border bg-white font-mono text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                    phoneError
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
                      : 'border-slate-300 focus:border-slate-900 focus:ring-slate-200'
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-0.5">
                <span>
                  E.164 format:{' '}
                  <span className="font-mono text-slate-700 tabular-nums">
                    {localPhone.trim() ? fullE164 : `${dialCode}…`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDialCode('+1');
                    setLocalPhone('650-555-3434');
                    setReferenceCode('654321');
                    setPhoneError(null);
                  }}
                  className="text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Try sample (+1 650-555-3434)
                </button>
              </div>
            </div>

            {matchedTestNumber && (
              <p className="text-xs text-slate-600 leading-relaxed">
                Matches saved test number <span className="font-medium text-slate-900">{matchedTestNumber.label}</span>
                {' · '}
                Expected code:{' '}
                <span className="font-mono text-slate-900 tabular-nums">
                  {matchedTestNumber.verificationCode}
                </span>
              </p>
            )}

            {phoneError && (
              <div role="alert" className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="leading-snug">{phoneError.message}</p>
                  {phoneError.showSetupHint && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="text-xs font-medium text-red-800 underline underline-offset-4 hover:text-red-950 cursor-pointer"
                      >
                        Open setup guide
                      </button>
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-red-800 underline underline-offset-4 hover:text-red-950"
                      >
                        Open Console ({firebaseProjectId})
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-6 mt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div ref={recaptchaContainerRef} id="recaptcha-container" />
            <button
              type="button"
              onClick={() => void handleSendCode()}
              disabled={sending || cooldown > 0}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer disabled:bg-slate-400 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending code</span>
                </>
              ) : cooldown > 0 ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span className="tabular-nums">Resend in {cooldown}s</span>
                </>
              ) : confirmationResult ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Resend code</span>
                </>
              ) : (
                <>
                  <span>Send verification code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <span className="text-xs text-slate-500">
              {confirmationResult && sentToNumber
                ? `Active session for ${sentToNumber}`
                : 'Uses invisible reCAPTCHA'}
            </span>
          </div>
        </section>

        {/* Step 02: Verification Code Input (always visible) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">02. Verification Code</h2>
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                {sentToNumber
                  ? `Enter the 6-digit code sent to ${sentToNumber}.`
                  : 'Enter the 6-digit verification code from your SMS or Firebase test number.'}
              </p>
            </div>

            <VerificationCodeInput
              value={code}
              onChange={(next) => {
                setCode(next);
                setCodeError(null);
              }}
              onComplete={(completedCode) => {
                if (confirmationResult && !verifying) {
                  void handleVerifyCode(completedCode);
                }
              }}
              disabled={verifying}
              hasError={Boolean(codeError)}
            />

            {activeReference && (
              <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
                <span>
                  Test code reference:{' '}
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {activeReference}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleUseReferenceCode}
                  className="text-slate-700 hover:text-slate-950 font-medium underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Fill code
                </button>
              </div>
            )}

            {statusMessage && !codeError && (
              <div role="status" className="flex items-start gap-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-3">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <p className="leading-snug">{statusMessage}</p>
              </div>
            )}

            {codeError && (
              <div role="alert" className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="leading-snug">{codeError.message}</p>
                  {codeError.showSetupHint && (
                    <button
                      type="button"
                      onClick={onOpenSetupGuide}
                      className="text-xs font-medium text-red-800 underline underline-offset-4 hover:text-red-950 cursor-pointer"
                    >
                      Check Phone Auth setup guide
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-6 mt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => void handleVerifyCode()}
              disabled={verifying || !isCodeValid}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify code</span>
                </>
              )}
            </button>

            <span className="text-xs text-slate-500 tabular-nums">
              {verifiedPhone
                ? `Last verified: ${verifiedPhone}`
                : `${code.length} of 6 digits entered`}
            </span>
          </div>
        </section>
      </div>

      {/* Recent Verification History (only visible when signed in or when logs exist) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Verification History</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {user
                ? 'Synced privately to your account.'
                : 'Sign in with Google or verify a phone number to keep a history log.'}
            </p>
          </div>
          {user && (
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
              {logs.length} {logs.length === 1 ? 'attempt' : 'attempts'}
            </span>
          )}
        </div>

        {!user ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No saved history while signed out.
          </div>
        ) : logsLoading ? (
          <div className="px-6 py-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            Verification attempts will appear here once you send or confirm a code.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-6">Phone number</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Result</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {log.phoneNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {log.method === 'firebase_test_number' ? 'Test number' : 'Phone auth'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.outcome === 'verified' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verified</span>
                        </span>
                      ) : log.outcome === 'code_sent' ? (
                        <span className="text-slate-700">Code sent</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{log.errorCode || 'Failed'}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatLogTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void onDeleteLog(log.id)}
                        aria-label={`Delete log for ${log.phoneNumber}`}
                        className="inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
