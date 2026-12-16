/** Patient mobile numbers are entered and stored as 10 digits, e.g. "7657575777". */
export const MOBILE_LENGTH = 10;

export const MOBILE_PLACEHOLDER = 'e.g. 7657575777';

/**
 * Cleans what is typed or pasted into a mobile number field: digits only, at
 * most 10. A pasted "+91 76575 75777" or "07657575777" loses its prefix, so the
 * number is not cut off at the wrong end.
 */
export function toMobileInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (/^\D*\+\s*91/.test(raw) || (digits.length === 12 && digits.startsWith('91'))) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, MOBILE_LENGTH);
}

/**
 * The value to show for a number already on file. Older formats of an Indian
 * mobile become 10 digits; anything else (a foreign or mistyped number) is
 * shown as stored instead of being silently cut down.
 */
export function storedMobileInput(stored: string | null | undefined): string {
  const value = stored?.trim() ?? '';
  if (/^\+(?!\s*91)/.test(value)) return value;
  return /^(?:91|0)?[6-9]\d{9}$/.test(value.replace(/\D/g, '')) ? toMobileInput(value) : value;
}

/** Error for a non-empty value that is not exactly 10 digits. Empty is allowed. */
export function validateTenDigits(val: string, label: string): string | undefined {
  if (!val.trim()) return undefined;
  if (/[a-zA-Z]/.test(val)) return `Letters are not allowed in ${label.toLowerCase()}.`;
  if (/\D/.test(val.trim())) return `Special characters are not allowed in ${label.toLowerCase()}.`;
  if (val.trim().length !== MOBILE_LENGTH) return `${label} must be exactly 10 digits.`;
  return undefined;
}

/** Error for a patient mobile. The patient app only accepts numbers starting 6-9. */
export function validateMobile(val: string): string | undefined {
  const error = validateTenDigits(val, 'Phone number');
  if (error || !val.trim()) return error;
  return /^[6-9]/.test(val.trim()) ? undefined : 'Phone number must start with 6, 7, 8 or 9.';
}
