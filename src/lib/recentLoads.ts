/**
 * Lists a form loads to offer choices (medicines, patients, doctors, labs...),
 * kept for a short while so reopening the form does not load them again.
 *
 * Any save, edit or delete anywhere in the app forgets them all (see
 * utils/api), so a form never offers a list from before a change made here.
 * Changes made by someone else show up after RECENT_MS at the latest.
 */
export const RECENT_MS = 60_000;

const loads = new Map<string, { at: number; value: Promise<unknown> }>();

/** The value `load` gave in the last RECENT_MS under `key`, else a new load. A failed load is not kept. */
export function loadRecent<T>(key: string, load: () => Promise<T>): Promise<T> {
  const kept = loads.get(key);
  if (kept && Date.now() - kept.at < RECENT_MS) return kept.value as Promise<T>;
  const value = load();
  loads.set(key, { at: Date.now(), value });
  value.catch(() => {
    if (loads.get(key)?.value === value) loads.delete(key);
  });
  return value;
}

/** Forgets every kept list: the data behind them may have changed. */
export function forgetRecentLoads(): void {
  loads.clear();
}
