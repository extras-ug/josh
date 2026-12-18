import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { MAX_CODE_LENGTH, sanitizeVerificationCode } from '../lib/validation';

interface VerificationCodeInputProps {
  value: string;
  onChange: (nextCode: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  idPrefix?: string;
}

export function VerificationCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  idPrefix = 'otp-digit',
}: VerificationCodeInputProps) {
  const [singleFieldMode, setSingleFieldMode] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const digits = Array.from({ length: MAX_CODE_LENGTH }, (_, idx) => value[idx] ?? '');

  const focusIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(MAX_CODE_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const applyDigitsFrom = (startIndex: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      if (raw === '') {
        const nextArr = [...digits];
        nextArr[startIndex] = '';
        onChange(nextArr.join(''));
      }
      return;
    }

    if (cleaned.length >= MAX_CODE_LENGTH) {
      const fullCode = cleaned.slice(0, MAX_CODE_LENGTH);
      onChange(fullCode);
      focusIndex(MAX_CODE_LENGTH - 1);
      if (fullCode.length === MAX_CODE_LENGTH && onComplete) {
        onComplete(fullCode);
      }
      return;
    }

    const nextArr = [...digits];
    let writeIdx = startIndex;
    for (let i = 0; i < cleaned.length && writeIdx < MAX_CODE_LENGTH; i += 1) {
      nextArr[writeIdx] = cleaned[i];
      writeIdx += 1;
    }

    const nextValue = nextArr.join('');
    onChange(nextValue);

    if (writeIdx < MAX_CODE_LENGTH) {
      focusIndex(writeIdx);
    } else {
      focusIndex(MAX_CODE_LENGTH - 1);
    }

    if (nextArr.every((d) => d.length === 1) && onComplete) {
      onComplete(nextArr.join(''));
    }
  };

  const handleDigitKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const nextArr = [...digits];
      if (nextArr[index]) {
        nextArr[index] = '';
        onChange(nextArr.join(''));
      } else if (index > 0) {
        nextArr[index - 1] = '';
        onChange(nextArr.join(''));
        focusIndex(index - 1);
      }
      return;
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusIndex(index - 1);
      return;
    }

    if (event.key === 'ArrowRight' && index < MAX_CODE_LENGTH - 1) {
      event.preventDefault();
      focusIndex(index + 1);
      return;
    }

    if (event.key === 'Enter' && value.length === MAX_CODE_LENGTH && onComplete) {
      event.preventDefault();
      onComplete(value);
    }
  };

  const handlePaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text');
    const cleaned = sanitizeVerificationCode(pasted);
    if (!cleaned) return;
    if (cleaned.length === MAX_CODE_LENGTH) {
      onChange(cleaned);
      focusIndex(MAX_CODE_LENGTH - 1);
      if (onComplete) onComplete(cleaned);
      return;
    }
    applyDigitsFrom(index, cleaned);
  };

  const handleSingleChange = (raw: string) => {
    const cleaned = sanitizeVerificationCode(raw);
    onChange(cleaned);
    if (cleaned.length === MAX_CODE_LENGTH && onComplete) {
      onComplete(cleaned);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-4">
        <label
          htmlFor={singleFieldMode ? `${idPrefix}-single` : `${idPrefix}-0`}
          className="text-sm font-medium text-slate-800"
        >
          6-digit verification code
        </label>
        <div className="flex items-center gap-3 text-xs">
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                if (!singleFieldMode) focusIndex(0);
              }}
              disabled={disabled}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSingleFieldMode((prev) => !prev)}
            className="text-slate-500 hover:text-slate-900 underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {singleFieldMode ? 'Use 6 boxes' : 'Use single field'}
          </button>
        </div>
      </div>

      {singleFieldMode ? (
        <input
          id={`${idPrefix}-single`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={MAX_CODE_LENGTH}
          value={value}
          disabled={disabled}
          onChange={(e) => handleSingleChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value.length === MAX_CODE_LENGTH && onComplete) {
              e.preventDefault();
              onComplete(value);
            }
          }}
          placeholder="654321"
          aria-invalid={hasError}
          className={`w-full h-14 px-4 rounded-lg border bg-white font-mono text-2xl font-semibold tracking-[0.45em] text-center text-slate-900 tabular-nums placeholder:text-slate-300 placeholder:tracking-[0.45em] focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-50 disabled:text-slate-400 ${
            hasError
              ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
              : 'border-slate-300 focus:border-slate-900 focus:ring-slate-200'
          }`}
        />
      ) : (
        <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit verification code">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              id={`${idPrefix}-${index}`}
              type="text"
              inputMode="numeric"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              maxLength={MAX_CODE_LENGTH}
              value={digit}
              disabled={disabled}
              aria-label={`Digit ${index + 1} of ${MAX_CODE_LENGTH}`}
              aria-invalid={hasError}
              onChange={(e) => applyDigitsFrom(index, e.target.value)}
              onKeyDown={(e) => handleDigitKeyDown(index, e)}
              onPaste={(e) => handlePaste(index, e)}
              onFocus={(e) => e.currentTarget.select()}
              className={`w-full h-13 sm:h-14 rounded-lg border bg-white font-mono text-xl sm:text-2xl font-semibold text-center text-slate-900 tabular-nums focus:outline-none focus:ring-2 transition-colors disabled:bg-slate-50 disabled:text-slate-400 ${
                hasError
                  ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
                  : digit
                    ? 'border-slate-400 focus:border-slate-900 focus:ring-slate-200'
                    : 'border-slate-300 focus:border-slate-900 focus:ring-slate-200'
              }`}
            />
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500 leading-relaxed">
        Paste a full 6-digit code directly into any box or enter digits one at a time.
      </p>
    </div>
  );
}
