import type React from 'react';

/** Removes all whitespace characters (spaces, tabs, newlines) from an email or username input. */
export function stripEmailSpaces(value: string): string {
  return value.replace(/\s+/g, '');
}

/** Blocks the spacebar key so users cannot type spaces into an email field. */
export function preventEmailSpaceKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
  if (e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space') {
    e.preventDefault();
  }
}

/**
 * Strips all whitespace when pasting into an email field and applies the sanitized value.
 */
export function handleEmailPaste(
  e: React.ClipboardEvent<HTMLInputElement>,
  onApply: (cleanedValue: string) => void,
): void {
  const pasted = e.clipboardData?.getData('text') ?? '';
  if (!/\s/.test(pasted)) {
    return;
  }

  e.preventDefault();
  const cleanedPaste = stripEmailSpaces(pasted);
  const target = e.currentTarget;
  const currentValue = target.value ?? '';

  let nextValue: string;
  try {
    const start = target.selectionStart;
    const end = target.selectionEnd;
    if (typeof start === 'number' && typeof end === 'number') {
      nextValue = stripEmailSpaces(
        currentValue.slice(0, start) + cleanedPaste + currentValue.slice(end),
      );
    } else {
      throw new Error('Selection unavailable');
    }
  } catch {
    // <input type="email"> disallows selectionStart in Chromium/jsdom
    const selected = typeof window !== 'undefined' ? window.getSelection?.()?.toString() : '';
    if (!currentValue || (selected && selected === currentValue)) {
      nextValue = cleanedPaste;
    } else {
      nextValue = stripEmailSpaces(currentValue + cleanedPaste);
    }
  }

  onApply(nextValue);
}

/** Returns keydown, paste, and change props that prevent spaces in email fields. */
export function noSpaceEmailHandlers(onApply: (cleaned: string) => void) {
  return {
    onKeyDown: preventEmailSpaceKeyDown,
    onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => handleEmailPaste(e, onApply),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      onApply(stripEmailSpaces(e.target.value)),
  };
}

