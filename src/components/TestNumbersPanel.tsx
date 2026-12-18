import { useState, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import { AlertCircle, ArrowUpRight, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { type TestPhoneEntry } from '../lib/firestoreService';
import {
  CODE_PATTERN,
  MAX_CODE_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_NOTES_LENGTH,
  normalizeE164,
  PHONE_PATTERN,
  sanitizeVerificationCode,
} from '../lib/validation';

interface TestNumbersPanelProps {
  user: User | null;
  entries: TestPhoneEntry[];
  loading: boolean;
  onCreate: (input: {
    label: string;
    phoneNumber: string;
    verificationCode: string;
    notes?: string;
  }) => Promise<void>;
  onUpdate: (
    entryId: string,
    input: {
      label: string;
      phoneNumber: string;
      verificationCode: string;
      notes?: string;
    }
  ) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
  onUseInVerify: (phoneNumber: string, verificationCode: string) => void;
  onSignInWithGoogle: () => Promise<void>;
}

export function TestNumbersPanel({
  user,
  entries,
  loading,
  onCreate,
  onUpdate,
  onDelete,
  onUseInVerify,
  onSignInWithGoogle,
}: TestNumbersPanelProps) {
  const [label, setLabel] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [notes, setNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setLabel('');
    setPhoneInput('');
    setCodeInput('');
    setNotes('');
    setEditingId(null);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedLabel = label.trim();
    const normalizedPhone = normalizeE164('+1', phoneInput);
    const cleanedCode = sanitizeVerificationCode(codeInput);

    if (!trimmedLabel) {
      setError('Enter a short label for this test number.');
      return;
    }
    if (!PHONE_PATTERN.test(normalizedPhone)) {
      setError('Enter a valid international E.164 phone number (e.g. +16505553434).');
      return;
    }
    if (!CODE_PATTERN.test(cleanedCode)) {
      setError('Verification code must be exactly 6 digits.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        label: trimmedLabel,
        phoneNumber: normalizedPhone,
        verificationCode: cleanedCode,
        notes: notes.trim() || undefined,
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save test number.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (entry: TestPhoneEntry) => {
    setEditingId(entry.id);
    setLabel(entry.label);
    setPhoneInput(entry.phoneNumber);
    setCodeInput(entry.verificationCode);
    setNotes(entry.notes ?? '');
    setError(null);
  };

  const loadFirebaseSample = () => {
    setLabel('Firebase Sample US');
    setPhoneInput('+1 650-555-3434');
    setCodeInput('654321');
    setNotes('Matches the fictional test number example in Firebase documentation.');
    setError(null);
  };

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-xl mx-auto">
        <h2 className="text-lg font-semibold text-slate-900">Save fictional test numbers</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Sign in with Google or verify a phone number to store your Firebase Console test phone
          numbers and 6-digit verification codes privately in your account.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void onSignInWithGoogle()}
            className="h-11 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
          <button
            type="button"
            onClick={() => onUseInVerify('+16505553434', '654321')}
            className="h-11 px-5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Try +1 650-555-3434 in Verify
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add / edit form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {editingId ? 'Edit test number' : 'Add test number'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Pair each number with the exact 6-digit code added in Firebase Console.
            </p>
          </div>
          {!editingId && (
            <button
              type="button"
              onClick={loadFirebaseSample}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
            >
              Use sample
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="test-label" className="block text-sm font-medium text-slate-800">
            Label
          </label>
          <input
            id="test-label"
            type="text"
            maxLength={MAX_LABEL_LENGTH}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="QA Test Account"
            className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="test-phone" className="block text-sm font-medium text-slate-800">
            Phone number (E.164)
          </label>
          <input
            id="test-phone"
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="+1 650-555-3434"
            className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="test-code" className="block text-sm font-medium text-slate-800">
            6-digit verification code
          </label>
          <input
            id="test-code"
            type="text"
            inputMode="numeric"
            maxLength={MAX_CODE_LENGTH}
            value={codeInput}
            onChange={(e) => setCodeInput(sanitizeVerificationCode(e.target.value))}
            placeholder="654321"
            className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white font-mono text-base tracking-[0.2em] text-slate-900 tabular-nums placeholder:text-slate-400 placeholder:tracking-[0.2em] focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="test-notes" className="block text-sm font-medium text-slate-800">
            Notes (optional)
          </label>
          <input
            id="test-notes"
            type="text"
            maxLength={MAX_NOTES_LENGTH}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Configured in Firebase Auth > Phone"
            className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
          />
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer disabled:bg-slate-400 whitespace-nowrap shrink-0"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{editingId ? 'Save changes' : 'Save test number'}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="h-11 px-4 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* Saved list */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-slate-900">Saved Test Numbers</h3>
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            {entries.length} {entries.length === 1 ? 'number' : 'numbers'}
          </span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm text-slate-600">No saved test numbers yet.</p>
            <button
              type="button"
              onClick={loadFirebaseSample}
              className="text-sm font-medium text-slate-900 underline underline-offset-4 cursor-pointer"
            >
              Load Firebase example (+1 650-555-3434 / 654321)
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-semibold text-slate-900 truncate">{entry.label}</div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                    <span className="font-mono text-slate-800 tabular-nums">
                      {entry.phoneNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Code:{' '}
                      <span className="font-mono font-medium text-slate-900 tabular-nums">
                        {entry.verificationCode}
                      </span>
                    </span>
                  </div>
                  {entry.notes && (
                    <p className="text-xs text-slate-500 truncate">{entry.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUseInVerify(entry.phoneNumber, entry.verificationCode)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Use</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(entry)}
                    aria-label={`Edit ${entry.label}`}
                    className="p-2 text-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(entry.id)}
                    aria-label={`Delete ${entry.label}`}
                    className="p-2 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
