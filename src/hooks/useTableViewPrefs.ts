import { useCallback, useEffect, useRef, useState } from 'react';

import api from '../utils/api';
import { sessionForPath } from '../utils/portalScope';

export type RowDensity = 'compact' | 'standard' | 'roomy';

export interface TableViewPrefs {
  /** Columns the user explicitly showed (true) or hid (false). Others follow the page default. */
  columns: Record<string, boolean>;
  /** Column ids in the user's order; empty means the page's own order. */
  order: string[];
  /** Columns kept in view at the left while the table scrolls sideways. */
  pinned: string[];
  density: RowDensity;
}

export const DEFAULT_TABLE_PREFS: TableViewPrefs = {
  columns: {},
  order: [],
  pinned: [],
  density: 'standard',
};
const DENSITIES: readonly unknown[] = ['compact', 'standard', 'roomy'];

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function parsePrefs(value: unknown): TableViewPrefs {
  if (!value || typeof value !== 'object') return DEFAULT_TABLE_PREFS;
  const raw = value as Record<string, unknown>;
  const columns: Record<string, boolean> = {};
  for (const [id, shown] of Object.entries(raw.columns ?? {})) {
    if (typeof shown === 'boolean') columns[id] = shown;
  }
  const density = DENSITIES.includes(raw.density) ? (raw.density as RowDensity) : 'standard';
  return { columns, density, order: stringList(raw.order), pinned: stringList(raw.pinned) };
}

const isDefault = (prefs: TableViewPrefs) =>
  Object.keys(prefs.columns).length === 0 &&
  prefs.order.length === 0 &&
  prefs.pinned.length === 0 &&
  prefs.density === 'standard';

/** This browser's copy. `unsaved` marks a change the server has not confirmed yet. */
interface BrowserCopy {
  prefs: TableViewPrefs;
  unsaved: boolean;
}

function readCopy(storageKey: string): BrowserCopy {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as {
      unsaved?: unknown;
    } | null;
    return { prefs: parsePrefs(raw), unsaved: raw?.unsaved === true };
  } catch {
    return { prefs: DEFAULT_TABLE_PREFS, unsaved: false };
  }
}

function writeCopy(storageKey: string, { prefs, unsaved }: BrowserCopy) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...prefs, unsaved }));
  } catch {
    // Storage full or blocked: the choice still applies until the page is left.
  }
}

const currentUserId = () => localStorage.getItem('adminUserId') ?? '';

/** The id of the lab client portal user, from the stored login. */
function labUserId(): string {
  try {
    const user = JSON.parse(localStorage.getItem('labClientUser') ?? 'null') as {
      id?: unknown;
    } | null;
    return typeof user?.id === 'string' ? user.id : '';
  } catch {
    return '';
  }
}

/**
 * Whose choices a page keeps. Only the Web App's own login has them on the server
 * (`/table-preferences` takes the admin token); the lab client and partner portals
 * keep theirs in this browser, per user, and never call it: their token is refused
 * there, which showed as an "Invalid authentication token" error on their lists.
 */
function ownerOfPage(): { id: string; onServer: boolean } {
  const session = sessionForPath(window.location.pathname);
  if (session === 'admin') return { id: currentUserId(), onServer: true };
  const id = session === 'lab' ? labUserId() : (localStorage.getItem('clientPortalUser') ?? '');
  return { id: id && `${session}:${id}`, onServer: false };
}
/** Per user, so two people sharing a computer do not see each other's columns. */
const storageKeyOf = (userId: string, tableKey: string) => `dataview:${userId}:${tableKey}`;
const urlOf = (tableKey: string) => `/table-preferences/${tableKey}`;

/** "existing patients" -> "EXISTING_PATIENTS", the form the server accepts. */
const toTableKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

/** Several quick changes become one request. */
const SAVE_DELAY_MS = 500;
const saves = new Map<string, Promise<void>>();

/**
 * Sends the browser copy to the server if it has an unsaved change. Saves of one
 * table run one after another and each sends the newest copy, so a slow older
 * request can never overwrite a newer choice. A failed save stays marked as
 * unsaved and is sent again the next time the table is opened.
 */
function saveCopy(userId: string, tableKey: string) {
  const storageKey = storageKeyOf(userId, tableKey);
  const send = async () => {
    const { prefs, unsaved } = readCopy(storageKey);
    // After a logout the request would go out as somebody else.
    if (!unsaved || currentUserId() !== userId) return;
    if (isDefault(prefs)) await api.delete(urlOf(tableKey));
    else await api.put(urlOf(tableKey), prefs);
    const latest = readCopy(storageKey);
    if (JSON.stringify(latest.prefs) === JSON.stringify(prefs)) {
      writeCopy(storageKey, { prefs, unsaved: false });
    }
  };
  const previous = saves.get(storageKey) ?? Promise.resolve();
  saves.set(
    storageKey,
    previous.then(send).catch(() => undefined),
  );
}

/**
 * Puts `items` in the saved order. Items the saved order does not know (a column
 * added to the page later) stay right after their neighbour in the page's order.
 */
export function applyOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
  if (order.length === 0) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const result = order.flatMap((id) => byId.get(id) ?? []);
  items.forEach((item, i) => {
    if (result.includes(item)) return;
    const previous = items[i - 1];
    result.splice(previous ? result.indexOf(previous) + 1 : 0, 0, item);
  });
  return result;
}

/**
 * A table's column visibility, order, pins and row height, remembered for the
 * logged-in user on the server under `tableName`. The browser keeps a copy so the
 * table opens in its final shape and keeps working when the server cannot be
 * reached. Pass null to keep the choices in memory only.
 */
export function useTableViewPrefs(tableName: string | null) {
  const tableKey = tableName === null ? null : toTableKey(tableName);
  const [{ id: userId, onServer }] = useState(ownerOfPage);
  const [prefs, setPrefs] = useState<TableViewPrefs>(() =>
    tableKey === null ? DEFAULT_TABLE_PREFS : readCopy(storageKeyOf(userId, tableKey)).prefs,
  );
  const saveTimer = useRef<number | undefined>(undefined);
  /** Counts the user's edits, so a load can tell whether one was made meanwhile. */
  const revision = useRef(0);

  useEffect(() => {
    if (tableKey === null || !userId || !onServer) return;
    const storageKey = storageKeyOf(userId, tableKey);
    let left = false;

    const load = async () => {
      const loadedAt = revision.current;
      const response = await api.get<{ prefs?: unknown } | undefined>(urlOf(tableKey));
      const saved = response?.data?.prefs;
      // A change made while this was loading is newer than the answer, even when
      // it has been saved since. `unsaved` covers one made in another tab.
      if (left || saved === undefined || revision.current !== loadedAt) return;
      if (readCopy(storageKey).unsaved) return;
      const next = parsePrefs(saved);
      writeCopy(storageKey, { prefs: next, unsaved: false });
      setPrefs(next);
    };

    if (readCopy(storageKey).unsaved) saveCopy(userId, tableKey);
    else load().catch(() => undefined); // Keep using the browser copy.

    return () => {
      left = true;
      if (saveTimer.current === undefined) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      saveCopy(userId, tableKey);
    };
  }, [tableKey, userId, onServer]);

  const update = useCallback(
    (next: TableViewPrefs) => {
      revision.current += 1;
      setPrefs(next);
      if (tableKey === null) return;
      // Nothing to send for a portal page: its copy in this browser is all there is.
      writeCopy(storageKeyOf(userId, tableKey), { prefs: next, unsaved: onServer });
      if (!userId || !onServer) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        saveCopy(userId, tableKey);
      }, SAVE_DELAY_MS);
    },
    [tableKey, userId, onServer],
  );

  return [prefs, update] as const;
}
