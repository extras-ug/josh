// Validation constants synced verbatim with firebase-blueprint.json
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const PHONE_PATTERN = /^\+[1-9][0-9]{6,14}$/;
export const CODE_PATTERN = /^[0-9]{6}$/;

export const MAX_UID_LENGTH = 128;
export const MAX_DISPLAY_NAME_LENGTH = 120;
export const MAX_LABEL_LENGTH = 80;
export const MAX_PHONE_LENGTH = 16;
export const MAX_CODE_LENGTH = 6;
export const MAX_NOTES_LENGTH = 240;
export const MAX_ERROR_CODE_LENGTH = 80;

export interface CountryOption {
  code: string;
  dial: string;
  label: string;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  { code: 'US', dial: '+1', label: 'United States (+1)' },
  { code: 'GB', dial: '+44', label: 'United Kingdom (+44)' },
  { code: 'UG', dial: '+256', label: 'Uganda (+256)' },
  { code: 'KE', dial: '+254', label: 'Kenya (+254)' },
  { code: 'TZ', dial: '+255', label: 'Tanzania (+255)' },
  { code: 'NG', dial: '+234', label: 'Nigeria (+234)' },
  { code: 'ZA', dial: '+27', label: 'South Africa (+27)' },
  { code: 'CA', dial: '+1', label: 'Canada (+1)' },
  { code: 'IN', dial: '+91', label: 'India (+91)' },
  { code: 'DE', dial: '+49', label: 'Germany (+49)' },
  { code: 'FR', dial: '+33', label: 'France (+33)' },
  { code: 'AU', dial: '+61', label: 'Australia (+61)' },
];

export function normalizeE164(dialCode: string, localInput: string): string {
  const trimmed = localInput.trim();
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/\D/g, '');
  }
  const dialDigits = dialCode.replace(/\D/g, '');
  const localDigits = trimmed.replace(/\D/g, '').replace(/^0+/, '');
  return `+${dialDigits}${localDigits}`;
}

export function sanitizeVerificationCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, MAX_CODE_LENGTH);
}

export function truncate(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function parsePhoneForInputs(e164: string): { dial: string; local: string } {
  const cleaned = e164.replace(/[^\d+]/g, '');
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => b.dial.length - a.dial.length);
  for (const option of sorted) {
    if (cleaned.startsWith(option.dial)) {
      return { dial: option.dial, local: cleaned.slice(option.dial.length) };
    }
  }
  return { dial: '+1', local: cleaned.replace(/^\+/, '') };
}

export function formatFirebaseAuthError(error: unknown, projectId?: string): { code: string; message: string; showSetupHint?: boolean } {
  const fallback = { code: 'unknown', message: 'Verification could not be completed. Please try again.' };
  if (!error || typeof error !== 'object') return fallback;

  const code = 'code' in error && typeof error.code === 'string' ? error.code : 'unknown';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code,
        message: `Firebase returned operation-not-allowed for project ${projectId || 'this project'}. Confirm Phone sign-in is enabled on that exact project ID, and if using Identity Platform for real SMS (like +256), verify your billing/SMS region policy or add a fictional test number in Firebase Console.`,
        showSetupHint: true,
      };
    case 'auth/invalid-phone-number':
      return {
        code,
        message: 'Enter a valid phone number in international E.164 format (for example, +1 650-555-3434).',
      };
    case 'auth/invalid-verification-code':
      return {
        code,
        message: 'That 6-digit verification code does not match. Check the code and try again.',
      };
    case 'auth/code-expired':
      return {
        code,
        message: 'This verification code has expired. Request a new code and try again.',
      };
    case 'auth/missing-verification-code':
      return {
        code,
        message: 'Enter all 6 digits of the verification code before verifying.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many requests were made from this device. Wait a moment or use a fictional test number from Firebase Console.',
        showSetupHint: true,
      };
    case 'auth/quota-exceeded':
      return {
        code,
        message: 'SMS quota exceeded for this Firebase project. Add a fictional phone number in Firebase Console to test without SMS.',
        showSetupHint: true,
      };
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
      return {
        code,
        message: 'reCAPTCHA verification failed. Check that this app domain is added under Authorized Domains in Firebase Console.',
        showSetupHint: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: 'This domain is not authorized for Firebase Authentication yet. Add it under Authentication > Settings > Authorized domains.',
        showSetupHint: true,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'Sign-in window was closed before completing.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network request failed. Check your connection and try again.',
      };
    default: {
      const msg = error instanceof Error ? error.message : fallback.message;
      return { code, message: msg || fallback.message };
    }
  }
}
