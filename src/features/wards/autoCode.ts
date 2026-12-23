import { useState } from 'react';

/**
 * A short code from a name: the initials of a name of several words ("General Ward" →
 * "GW"), or a one-word name itself when short ("ICU") or its first three letters
 * ("Maternity" → "MAT"). Empty when the name has no letters or digits.
 */
export function codeBase(name: string): string {
  const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const [first] = words;
  if (first === undefined) return '';
  if (words.length === 1) return first.length <= 4 ? first : first.slice(0, 3);
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 4);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The first of BASE-1, BASE-2… not in `taken` (codes are unique in a branch, any case). */
export function suggestCode(name: string, taken: string[]): string {
  const base = codeBase(name);
  if (!base) return '';
  let n = 1;
  while (taken.some((c) => same(c, `${base}-${n}`))) n += 1;
  return `${base}-${n}`;
}

/**
 * A code that follows a name until the user types their own; clearing it hands it back
 * to the name. A saved record (`saved` not null) keeps its code. `taken` holds the codes
 * other records of the branch already use.
 */
export function useAutoCode(saved: string | null, name: string, taken: string[]) {
  const [own, setOwn] = useState(saved !== null);
  const [typed, setTyped] = useState(saved ?? '');
  const code = own ? typed : suggestCode(name, taken);
  return {
    code,
    /** False while the code still follows the name. */
    own,
    taken: code.trim() !== '' && taken.some((c) => same(c, code)),
    type: (value: string) => {
      setOwn(value.trim() !== '');
      setTyped(value);
    },
  };
}
