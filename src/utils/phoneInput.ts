import type React from 'react';
import {
  convertBengaliDigitsToEnglish,
  resolvePhoneInputPaste,
  resolveSearchInputPaste,
} from './leadLogic';

function restoreInputCursor(
  inputEl: HTMLInputElement | null,
  start: number | null,
  end: number | null
) {
  if (!inputEl || start === null) return;
  const nextEnd = end ?? start;
  const apply = () => {
    if (typeof document !== 'undefined' && document.activeElement === inputEl) {
      try {
        inputEl.setSelectionRange(start, nextEnd);
      } catch {
        // Ignore on input types without selection ranges
      }
    }
  };
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(apply);
  } else {
    apply();
  }
}

/**
 * Immediately converts typed/changed Bengali digits (০-৯ -> 0-9) inside an input
 * while preserving cursor position when replacing characters in place.
 */
export function handleBengaliPhoneChange(
  e: React.ChangeEvent<HTMLInputElement>,
  setter: (value: string) => void
): string {
  const el = e.currentTarget;
  const raw = el.value;
  const converted = convertBengaliDigitsToEnglish(raw);
  if (converted !== raw) {
    const selStart = el.selectionStart;
    const selEnd = el.selectionEnd;
    setter(converted);
    restoreInputCursor(el, selStart, selEnd);
    return converted;
  }
  setter(raw);
  return raw;
}

/**
 * Handles pasted phone strings (e.g. ০১৭৪০৮০৩৪৪৭, +৮৮০ ১৭৪০-৮০৩৪৪৭, 8801740-803447),
 * converting Bengali digits immediately, normalizing full BD numbers to 01XXXXXXXXX,
 * and placing the cursor cleanly.
 */
export function handleBengaliPhonePaste(
  e: React.ClipboardEvent<HTMLInputElement>,
  currentValue: string,
  setter: (value: string) => void
): string | null {
  const pasted = e.clipboardData?.getData('text') ?? '';
  if (!pasted) return null;
  e.preventDefault();
  const el = e.currentTarget;
  const { value, cursor } = resolvePhoneInputPaste(
    currentValue,
    pasted,
    el.selectionStart,
    el.selectionEnd
  );
  setter(value);
  restoreInputCursor(el, cursor, cursor);
  return value;
}

/**
 * Immediately converts Bengali numerals (০-৯ -> 0-9) inside search/filter inputs
 * while preserving non-digit search text and cursor position.
 */
export function handleBengaliSearchChange(
  e: React.ChangeEvent<HTMLInputElement>,
  setter: (value: string) => void
): string {
  return handleBengaliPhoneChange(e, setter);
}

/**
 * Handles pasted text in search/filter inputs: converts Bengali digits to English
 * and cleans pasted phone numbers (+880, spaces, dashes) while leaving name searches intact.
 */
export function handleBengaliSearchPaste(
  e: React.ClipboardEvent<HTMLInputElement>,
  currentValue: string,
  setter: (value: string) => void
): string | null {
  const pasted = e.clipboardData?.getData('text') ?? '';
  if (!pasted) return null;
  e.preventDefault();
  const el = e.currentTarget;
  const { value, cursor } = resolveSearchInputPaste(
    currentValue,
    pasted,
    el.selectionStart,
    el.selectionEnd
  );
  setter(value);
  restoreInputCursor(el, cursor, cursor);
  return value;
}
