import { useState } from 'react';

/**
 * The record a details drawer shows: its current copy while the row is on the loaded page,
 * else the last copy seen, e.g. after an edit that moved the row to another page.
 */
export function useOpenRecord<T extends { id: string }>(items: T[], id: string | null): T | null {
  const [last, setLast] = useState<T | null>(null);
  const current = id === null ? undefined : items.find((item) => item.id === id);
  if (current && current !== last) setLast(current);
  if (id === null) return null;
  return current ?? (last?.id === id ? last : null);
}
