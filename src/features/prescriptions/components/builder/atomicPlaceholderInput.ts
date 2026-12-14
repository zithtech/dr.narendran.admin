import type React from 'react';

import {
  deletePlaceholderAtCaret,
  findPlaceholders,
  normalizeSelection,
  repairPlaceholderEdit,
  type TextSelection,
} from '../../utils/atomicPlaceholders';

type Field = HTMLInputElement | HTMLTextAreaElement;

/** The last selection seen in each field: tells which way the caret was moving. */
const lastSelection = new WeakMap<Field, TextSelection>();

function readSelection(el: Field): TextSelection {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  return { start, end, direction: el.selectionDirection ?? 'none' };
}

/** Place the caret once React has rendered the new value (a controlled field resets it). */
function setCaretAfterRender(el: Field, caret: number) {
  requestAnimationFrame(() => {
    if (el.ownerDocument.activeElement !== el) return;
    el.setSelectionRange(caret, caret);
    lastSelection.set(el, { start: caret, end: caret, direction: 'none' });
  });
}

/**
 * Event handlers that make the placeholders in a text field atomic: the caret
 * skips over them, clicking one selects all of it, Backspace/Delete remove a
 * whole placeholder, and typing over one replaces all of it. Ordinary text
 * edits behave as before.
 *
 * Spread onto an <input> or <textarea> in place of its onChange.
 */
export function atomicPlaceholderFieldProps<E extends Field>(
  value: string,
  onValue: (next: string) => void,
): Pick<React.InputHTMLAttributes<E>, 'onChange' | 'onKeyDown' | 'onSelect'> {
  return {
    onSelect: (e) => {
      const el = e.currentTarget;
      const current = readSelection(el);
      const next = normalizeSelection(el.value, current, lastSelection.get(el));
      if (next !== current) {
        el.setSelectionRange(next.start, next.end, next.direction);
      }
      lastSelection.set(el, next);
    },
    onKeyDown: (e) => {
      const el = e.currentTarget;
      const sel = readSelection(el);
      lastSelection.set(el, sel);
      if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (sel.start !== sel.end) return; // A selection always covers whole placeholders.
      const edit = deletePlaceholderAtCaret(el.value, sel.start, e.key);
      if (!edit) return;
      e.preventDefault();
      onValue(edit.value);
      setCaretAfterRender(el, edit.caret);
    },
    onChange: (e) => {
      const el = e.currentTarget;
      // Anything that still changed part of a placeholder (word deletion, IME,
      // autocorrect) is applied to the whole placeholder instead.
      const repaired = repairPlaceholderEdit(value, el.value, lastSelection.get(el));
      if (repaired) {
        onValue(repaired.value);
        setCaretAfterRender(el, repaired.caret);
        return;
      }
      onValue(el.value);
    },
  };
}

/**
 * A placeholder dropped (or inserted) into a field replaces the placeholder
 * selected in it, if exactly one is selected. Returns null otherwise.
 */
export function replaceSelectedPlaceholder(el: Field | null, value: string, token: string): string | null {
  if (!el) return null;
  const { selectionStart: start, selectionEnd: end } = el;
  if (start === null || end === null) return null;
  const selected = findPlaceholders(value).find((t) => t.start === start && t.end === end);
  if (!selected) return null;
  return value.slice(0, start) + token + value.slice(end);
}
