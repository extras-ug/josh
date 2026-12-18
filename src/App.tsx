/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SetupGuidePanel } from './components/SetupGuidePanel';
import { TestNumbersPanel } from './components/TestNumbersPanel';
import { VerifyFlow } from './components/VerifyFlow';
import { auth, googleProvider } from './lib/firebase';
import {
  createTestNumber,
  createVerificationLog,
  deleteTestNumber,
  deleteVerificationLog,
  ensureUserProfile,
  listTestNumbers,
  listVerificationLogs,
  type TestPhoneEntry,
  updateTestNumber,
  type VerificationLog,
} from './lib/firestoreService';
import { formatFirebaseAuthError } from './lib/validation';

type ActiveTab = 'verify' | 'test-numbers' | 'setup';

function AppContent() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('verify');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [testNumbers, setTestNumbers] = useState<TestPhoneEntry[]>([]);
  const [testNumbersLoading, setTestNumbersLoading] = useState(false);
  const [logs, setLogs] = useState<VerificationLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [prefillRequest, setPrefillRequest] = useState<{
    phoneNumber: string;
    verificationCode?: string;
    nonce: number;
  } | null>(null);

  const refreshUserData = useCallback(async (currentUser: User) => {
    setTestNumbersLoading(true);
    setLogsLoading(true);
    try {
      await ensureUserProfile(currentUser);
      const [fetchedNumbers, fetchedLogs] = await Promise.all([
        listTestNumbers(currentUser.uid),
        listVerificationLogs(currentUser.uid),
      ]);
      setTestNumbers(fetchedNumbers);
      setLogs(fetchedLogs);
    } finally {
      setTestNumbersLoading(false);
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setTestNumbers([]);
        setLogs([]);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    void refreshUserData(user).catch((error) => {
      console.error('Failed to load user records:', error);
      setAuthError('Could not load saved data from Firestore. Check your connection and try again.');
    });
  }, [authReady, user, refreshUserData]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const mapped = formatFirebaseAuthError(error);
      if (mapped.code !== 'auth/popup-closed-by-user') {
        setAuthError(mapped.message);
      }
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  const handleCreateTestNumber = async (input: {
    label: string;
    phoneNumber: string;
    verificationCode: string;
    notes?: string;
  }) => {
    if (!user) return;
    await ensureUserProfile(user);
    const created = await createTestNumber(user.uid, input);
    setTestNumbers((prev) => [created, ...prev]);
  };

  const handleUpdateTestNumber = async (
    entryId: string,
    input: {
      label: string;
      phoneNumber: string;
      verificationCode: string;
      notes?: string;
    }
  ) => {
    if (!user) return;
    await updateTestNumber(user.uid, entryId, input);
    setTestNumbers((prev) =>
      prev.map((item) =>
        item.id === entryId
          ? {
              ...item,
              label: input.label.trim(),
              phoneNumber: input.phoneNumber.trim(),
              verificationCode: input.verificationCode.trim(),
              notes: input.notes?.trim() || undefined,
            }
          : item
      )
    );
  };

  const handleDeleteTestNumber = async (entryId: string) => {
    if (!user) return;
    await deleteTestNumber(user.uid, entryId);
    setTestNumbers((prev) => prev.filter((item) => item.id !== entryId));
  };

  const handleLogAttempt = async (entry: {
    phoneNumber: string;
    method: 'firebase_phone_auth' | 'firebase_test_number';
    outcome: 'code_sent' | 'verified' | 'failed';
    errorCode?: string;
  }) => {
    const activeUser = auth.currentUser;
    if (!activeUser) return;
    try {
      await ensureUserProfile(activeUser);
      await createVerificationLog(activeUser.uid, entry);
      const updatedLogs = await listVerificationLogs(activeUser.uid);
      setLogs(updatedLogs);
    } catch (error) {
      console.error('Could not record verification attempt:', error);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!user) return;
    await deleteVerificationLog(user.uid, logId);
    setLogs((prev) => prev.filter((item) => item.id !== logId));
  };

  const handleUseInVerify = (phoneNumber: string, verificationCode: string) => {
    setPrefillRequest({
      phoneNumber,
      verificationCode,
      nonce: Date.now(),
    });
    setActiveTab('verify');
  };

  const navItems: Array<{ id: ActiveTab; label: string; mobileLabel: string }> = [
    { id: 'verify', label: 'Verify', mobileLabel: 'Verify' },
    { id: 'test-numbers', label: 'Test Numbers', mobileLabel: 'Numbers' },
    { id: 'setup', label: 'Setup Guide', mobileLabel: 'Setup' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#verify"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('verify');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            VerifyLine
          </a>

          <nav className="flex items-center gap-3.5 sm:gap-7" aria-label="Primary">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-slate-900'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  <span className="sm:hidden">{item.mobileLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-24 sm:py-10 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            {activeTab === 'verify'
              ? 'Enter your phone number and verification code'
              : activeTab === 'test-numbers'
                ? 'Fictional test phone numbers'
                : 'Firebase Phone Auth setup'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {activeTab === 'verify'
              ? 'Send a real SMS or test verification code through Firebase Authentication and enter the 6-digit code in step 02.'
              : activeTab === 'test-numbers'
                ? 'Keep track of the fictional phone numbers and 6-digit codes configured in your Firebase Console.'
                : 'Enable the Phone provider, add test numbers, and keep Android PNV tokens out of version control.'}
          </p>
        </div>

        {authError && (
          <div role="alert" className="flex items-start gap-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {activeTab === 'verify' && (
          <VerifyFlow
            user={user}
            testNumbers={testNumbers}
            logs={logs}
            logsLoading={logsLoading}
            prefillRequest={prefillRequest}
            onLogAttempt={handleLogAttempt}
            onDeleteLog={handleDeleteLog}
            onOpenSetupGuide={() => setActiveTab('setup')}
            onSignOut={handleSignOut}
          />
        )}

        {activeTab === 'test-numbers' && (
          <TestNumbersPanel
            user={user}
            entries={testNumbers}
            loading={testNumbersLoading}
            onCreate={handleCreateTestNumber}
            onUpdate={handleUpdateTestNumber}
            onDelete={handleDeleteTestNumber}
            onUseInVerify={handleUseInVerify}
            onSignInWithGoogle={handleGoogleSignIn}
          />
        )}

        {activeTab === 'setup' && <SetupGuidePanel />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
