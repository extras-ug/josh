import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { firebaseProjectId } from '../lib/firebase';

const LOCAL_PROPERTIES_SNIPPET = `fpnv.testToken=COPIED_TOKEN`;

const GRADLE_SNIPPET = `val localProperties = Properties()
val localPropertiesFile = rootProject.file("local.properties")
if (localPropertiesFile.exists()) {
    localProperties.load(localPropertiesFile.inputStream())
}
val fpnvTestToken: String =
    localProperties.getProperty("fpnv.testToken")
        ?: System.getenv("FPNV_TEST_TOKEN")
        ?: ""`;

export function SetupGuidePanel() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`;
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable in restricted context.
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900">
              1. Confirm Phone sign-in on the right Firebase project
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Make sure you are editing project{' '}
              <span className="font-mono text-slate-900">{firebaseProjectId}</span> in Firebase
              Console (check the project selector at the top), then open{' '}
              <span className="font-medium text-slate-900">Authentication &gt; Sign-in method</span>{' '}
              and verify <span className="font-medium text-slate-900">Phone</span> is Enabled.
            </p>
          </div>
          <a
            href={consoleAuthUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start"
          >
            <span>Open Console</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            2. Identity Platform SMS &amp; fictional test numbers
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            If your project uses <span className="font-medium text-slate-900">Authentication with Identity Platform</span>, sending real SMS messages (such as to <span className="font-mono text-slate-900">+256</span>) requires a Blaze billing account and allowing the country under <span className="font-medium text-slate-900">Authentication &gt; Settings &gt; SMS region policy</span>. To test for free without SMS, expand <span className="font-medium text-slate-900">Phone numbers for testing</span> under the Phone provider and add a fictional pair like <span className="font-mono text-slate-900 tabular-nums">+1 650-555-3434</span> with code <span className="font-mono text-slate-900 tabular-nums">654321</span>.
          </p>
        </div>

        <div className="p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            3. Authorize this app domain for reCAPTCHA
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Under Authentication &gt; Settings &gt; Authorized domains, confirm this hostname is
            listed so Firebase can complete invisible reCAPTCHA checks:
          </p>
          {currentHost && (
            <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <code className="text-xs font-mono text-slate-800 break-all">{currentHost}</code>
              <button
                type="button"
                onClick={() => void copyText('host', currentHost)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedId === 'host' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'host' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Android PNV test token reference matching the uploaded screenshots */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Android Firebase PNV test token reference
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            For your Android app debug builds, keep the Firebase Phone Number Verification test
            token out of source control by placing it in <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">local.properties</code> and exposing it as a <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">BuildConfig</code> field.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-700">local.properties</span>
            <button
              type="button"
              onClick={() => void copyText('props', LOCAL_PROPERTIES_SNIPPET)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 cursor-pointer"
            >
              {copiedId === 'props' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'props' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{LOCAL_PROPERTIES_SNIPPET}</code>
          </pre>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-700">build.gradle.kts (module)</span>
            <button
              type="button"
              onClick={() => void copyText('gradle', GRADLE_SNIPPET)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 cursor-pointer"
            >
              {copiedId === 'gradle' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'gradle' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="bg-slate-950 text-slate-100 rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{GRADLE_SNIPPET}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
