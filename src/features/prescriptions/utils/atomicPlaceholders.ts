/**
 * Placeholders ({{patient_name}}, {{#diagnosis}}, {{/diagnosis}}) are atomic in
 * the Visual Studio editor: the caret never stops inside one, a selection that
 * touches one covers all of it, and an edit removes or replaces a placeholder
 * as a whole. Nothing here changes placeholder names or syntax; the template
 * text keeps exactly the placeholders that were not removed or replaced.
 *
 * The text helpers serve the Inspector's inputs and textareas; the DOM helpers
 * serve the canvas's contentEditable elements.
 */

/** A placeholder exactly as the template engine reads it. */
export const PLACEHOLDER_PATTERN = /\{\{[#/]?[A-Za-z0-9_]+\}\}/g;

export interface PlaceholderMatch {
  token: string;
  start: number;
  /** Index just past the closing braces. */
  end: number;
}

export function findPlaceholders(text: string): PlaceholderMatch[] {
  return [...text.matchAll(PLACEHOLDER_PATTERN)].map((m) => ({
    token: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** The placeholder that `pos` falls strictly inside (not at its edges), if any. */
function placeholderAround(tokens: PlaceholderMatch[], pos: number): PlaceholderMatch | undefined {
  return tokens.find((t) => pos > t.start && pos < t.end);
}

export interface TextSelection {
  start: number;
  end: number;
  direction: 'forward' | 'backward' | 'none';
}

/**
 * Keep a selection off placeholder interiors.
 *
 * - A caret that lands inside a placeholder by moving (arrow keys) skips over
 *   it, in the direction it was moving.
 * - A caret placed inside one by clicking selects the whole placeholder.
 * - A selection edge inside a placeholder moves to cover all of it (or, when
 *   that edge was moving back across it, to leave all of it out).
 *
 * Returns the selection unchanged when no edge is inside a placeholder.
 */
export function normalizeSelection(
  text: string,
  sel: TextSelection,
  previous?: TextSelection | null,
): TextSelection {
  const tokens = findPlaceholders(text);
  const { start, end } = sel;

  if (start === end) {
    const t = placeholderAround(tokens, start);
    if (!t) return sel;
    const prev = previous && previous.start === previous.end ? previous.start : null;
    if (prev !== null && prev >= t.end) return { start: t.start, end: t.start, direction: 'none' };
    if (prev !== null && prev <= t.start) return { start: t.end, end: t.end, direction: 'none' };
    return { start: t.start, end: t.end, direction: 'forward' };
  }

  // The moving edge (focus) is `end` for forward selections, `start` for backward ones.
  const focusIsStart = sel.direction === 'backward';
  const prevFocus = previous ? (previous.direction === 'backward' ? previous.start : previous.end) : null;

  // An edge inside a placeholder widens the selection to cover all of it,
  // except when the moving edge shrinks the selection back across it: then
  // the placeholder leaves the selection whole.
  let newStart = start;
  const startToken = placeholderAround(tokens, start);
  if (startToken) {
    const shrinking = focusIsStart && prevFocus !== null && prevFocus <= startToken.start;
    newStart = shrinking ? startToken.end : startToken.start;
  }
  let newEnd = end;
  const endToken = placeholderAround(tokens, end);
  if (endToken) {
    const shrinking = !focusIsStart && prevFocus !== null && prevFocus >= endToken.end;
    newEnd = shrinking ? endToken.start : endToken.end;
  }
  if (newStart === start && newEnd === end) return sel;
  if (newStart >= newEnd) return { start: newStart, end: newStart, direction: 'none' };
  return { start: newStart, end: newEnd, direction: sel.direction };
}

export interface TextEdit {
  value: string;
  caret: number;
}

/**
 * Backspace / Delete with the caret right after / before a placeholder: remove
 * the whole placeholder. Null when the key would not touch a placeholder (the
 * input then handles it as usual).
 */
export function deletePlaceholderAtCaret(
  text: string,
  caret: number,
  key: 'Backspace' | 'Delete',
): TextEdit | null {
  const tokens = findPlaceholders(text);
  const t =
    key === 'Backspace'
      ? tokens.find((tok) => caret > tok.start && caret <= tok.end)
      : tokens.find((tok) => caret >= tok.start && caret < tok.end);
  if (!t) return null;
  return { value: text.slice(0, t.start) + text.slice(t.end), caret: t.start };
}

/** Replace `start..end`, widened to whole placeholders, with `insert`. */
export function replaceRangeAtomically(text: string, start: number, end: number, insert: string): TextEdit {
  const tokens = findPlaceholders(text);
  let from = Math.min(start, end);
  let to = Math.max(start, end);
  for (const t of tokens) {
    if (from > t.start && from < t.end) from = t.start;
    if (to > t.start && to < t.end) to = t.end;
  }
  return { value: text.slice(0, from) + insert + text.slice(to), caret: from + insert.length };
}

/**
 * Safety net for any edit the key handling did not catch (word deletion, IME,
 * autocorrect, drag-moving text): when an edit changed part of a placeholder,
 * apply it to the whole placeholder instead, so no partial placeholder syntax
 * is left. `selection` is the selection just before the edit, when known: it
 * tells where the edit started when the changed text repeats nearby.
 */
export function repairPlaceholderEdit(
  before: string,
  after: string,
  selection?: { start: number; end: number } | null,
): TextEdit | null {
  if (before === after) return null;

  // Typing or pasting over the selection: the selection is exactly what changed.
  if (selection) {
    const head = before.slice(0, selection.start);
    const tail = before.slice(selection.end);
    if (
      after.length >= head.length + tail.length &&
      after.startsWith(head) &&
      after.endsWith(tail)
    ) {
      const inserted = after.slice(head.length, after.length - tail.length);
      const touched = findPlaceholders(before).some(
        (t) =>
          (selection.start > t.start && selection.start < t.end) ||
          (selection.end > t.start && selection.end < t.end),
      );
      return touched ? replaceRangeAtomically(before, selection.start, selection.end, inserted) : null;
    }
  }

  // Otherwise find the changed region: longest common prefix, then longest common suffix after it.
  let prefix = 0;
  const maxPrefix = Math.min(before.length, after.length);
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix += 1;
  if (selection) prefix = Math.min(prefix, selection.start);
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const removedStart = prefix;
  const removedEnd = before.length - suffix;
  const inserted = after.slice(prefix, after.length - suffix);

  const touched = findPlaceholders(before).some(
    (t) =>
      (removedStart > t.start && removedStart < t.end) ||
      (removedEnd > t.start && removedEnd < t.end),
  );
  if (!touched) return null;
  return replaceRangeAtomically(before, removedStart, removedEnd, inserted);
}

/** Replace the `occurrence`-th (0-based) instance of `token` in `text`. Null if absent. */
export function replaceNthPlaceholder(
  text: string,
  token: string,
  occurrence: number,
  replacement: string,
): string | null {
  const t = findPlaceholders(text).filter((m) => m.token === token)[occurrence];
  if (!t) return null;
  return text.slice(0, t.start) + replacement + text.slice(t.end);
}

/* ── Canvas (contentEditable) ──────────────────────────────────────────── */

export const PLACEHOLDER_CHIP_CLASS = 'rx-token';
/** Keeps a caret position next to a chip at the start or end of a line; removed on save. */
const CARET_ANCHOR = '​';

export function isPlaceholderChip(node: Node | null | undefined): node is HTMLElement {
  return (
    !!node &&
    node.nodeType === 1 &&
    (node as HTMLElement).classList.contains(PLACEHOLDER_CHIP_CLASS)
  );
}

function makeChip(doc: Document, token: string): HTMLElement {
  const chip = doc.createElement('span');
  chip.className = PLACEHOLDER_CHIP_CLASS;
  chip.contentEditable = 'false';
  chip.setAttribute('data-token', token);
  chip.textContent = token;
  return chip;
}

/**
 * Wrap every placeholder in the editable element's text in a non-editable chip
 * (an atomic inline node). Safe to call again: existing chips are left alone.
 */
export function protectPlaceholders(host: HTMLElement): void {
  const doc = host.ownerDocument;
  const walker = doc.createTreeWalker(host, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest(`.${PLACEHOLDER_CHIP_CLASS}`)) textNodes.push(n as Text);
  }
  for (const node of textNodes) {
    const text = node.data;
    const tokens = findPlaceholders(text);
    if (tokens.length === 0) continue;
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const t of tokens) {
      if (t.start > last) frag.appendChild(doc.createTextNode(text.slice(last, t.start)));
      frag.appendChild(makeChip(doc, t.token));
      last = t.end;
    }
    if (last < text.length) frag.appendChild(doc.createTextNode(text.slice(last)));
    node.replaceWith(frag);
  }
  ensureCaretAnchors(host);
}

/** A caret needs a text position on both sides of each chip (start, end, between two chips). */
function ensureCaretAnchors(host: HTMLElement): void {
  const doc = host.ownerDocument;
  for (const chip of host.querySelectorAll<HTMLElement>(`.${PLACEHOLDER_CHIP_CLASS}`)) {
    if (!chip.previousSibling || isPlaceholderChip(chip.previousSibling)) {
      chip.before(doc.createTextNode(CARET_ANCHOR));
    }
    if (!chip.nextSibling || isPlaceholderChip(chip.nextSibling)) {
      chip.after(doc.createTextNode(CARET_ANCHOR));
    }
  }
}

/** The element's text as saved: chips become their placeholder text, caret anchors vanish. */
export function serializeEditableText(host: HTMLElement): string {
  return host.innerText.replaceAll(CARET_ANCHOR, '').trim();
}

const isBlankText = (node: Node | null) =>
  !!node && node.nodeType === 3 && (node.textContent ?? '').replaceAll(CARET_ANCHOR, '') === '';

/** The chip directly before (or after) a collapsed caret, skipping caret anchors. */
export function chipNextToCaret(range: Range, direction: 'backward' | 'forward'): HTMLElement | null {
  const container = range.startContainer;
  const inside = (container.nodeType === 1 ? (container as Element) : container.parentElement)?.closest(
    `.${PLACEHOLDER_CHIP_CLASS}`,
  );
  if (inside) return inside as HTMLElement;

  let node: Node | null;
  if (container.nodeType === 3) {
    const text = container.textContent ?? '';
    const beside = direction === 'backward' ? text.slice(0, range.startOffset) : text.slice(range.startOffset);
    if (beside.replaceAll(CARET_ANCHOR, '') !== '') return null;
    node = direction === 'backward' ? container.previousSibling : container.nextSibling;
  } else {
    node =
      direction === 'backward'
        ? (container.childNodes[range.startOffset - 1] ?? null)
        : (container.childNodes[range.startOffset] ?? null);
  }
  while (isBlankText(node)) node = direction === 'backward' ? node!.previousSibling : node!.nextSibling;
  return isPlaceholderChip(node) ? node : null;
}

/** Chips the range covers or touches, including one either boundary sits inside. */
export function chipsInRange(host: HTMLElement, range: Range): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>(`.${PLACEHOLDER_CHIP_CLASS}`)].filter((chip) =>
    range.intersectsNode(chip),
  );
}

/** Widen the range so it never starts or ends inside a chip. */
export function widenRangeToChips(range: Range): void {
  const startChip = (
    range.startContainer.nodeType === 1
      ? (range.startContainer as Element)
      : range.startContainer.parentElement
  )?.closest(`.${PLACEHOLDER_CHIP_CLASS}`);
  if (startChip) range.setStartBefore(startChip);
  const endChip = (
    range.endContainer.nodeType === 1 ? (range.endContainer as Element) : range.endContainer.parentElement
  )?.closest(`.${PLACEHOLDER_CHIP_CLASS}`);
  if (endChip) range.setEndAfter(endChip);
}

/**
 * Insert plain text at the (collapsed) range; any complete placeholders in it
 * become chips. Leaves the caret after the inserted text.
 */
export function insertTextAt(host: HTMLElement, range: Range, text: string): void {
  const doc = host.ownerDocument;
  const node = doc.createTextNode(text);
  range.insertNode(node);
  const after = doc.createRange();
  after.setStartAfter(node);
  after.collapse(true);
  // Turn typed or pasted placeholders into chips, keeping the caret after them.
  const marker = doc.createTextNode('');
  after.insertNode(marker);
  protectPlaceholders(host);
  const caret = doc.createRange();
  caret.setStartAfter(marker);
  caret.collapse(true);
  marker.remove();
  const sel = doc.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(caret);
}

/** Which chip (by placeholder and occurrence among identical ones) a node is, inside its host. */
export function chipOccurrence(host: HTMLElement, chip: HTMLElement): { token: string; occurrence: number } {
  const token = chip.getAttribute('data-token') ?? chip.textContent ?? '';
  const same = [...host.querySelectorAll<HTMLElement>(`.${PLACEHOLDER_CHIP_CLASS}`)].filter(
    (c) => (c.getAttribute('data-token') ?? c.textContent) === token,
  );
  return { token, occurrence: same.indexOf(chip) };
}
