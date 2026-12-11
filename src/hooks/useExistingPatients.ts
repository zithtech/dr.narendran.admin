import { useCallback, useEffect, useRef, useState } from 'react';

import { type ExistingPatientListingItem, existingPatientsApi } from '../api/existingPatientsApi';
import { getErrorMessage } from '../utils/errors';
import type { Resource } from './useResource';

/** Largest page the endpoint serves. */
const PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 300;

/** Every matching row, read page by page (a row that moves between pages is kept once). */
async function fetchAllRows(search?: string): Promise<ExistingPatientListingItem[]> {
  const rows = new Map<string, ExistingPatientListingItem>();
  for (let page = 1; ; page += 1) {
    const res = await existingPatientsApi.list({ search, page, limit: PAGE_SIZE });
    for (const row of res.items) rows.set(row.id, row);
    if (page >= res.totalPages || res.items.length === 0) return [...rows.values()];
  }
}

export interface ExistingPatientsResource extends Resource<ExistingPatientListingItem> {
  /** Call with the search box text. */
  setSearch: (text: string) => void;
  /** Rows the API finds for that text, e.g. by the doctor or diagnosis of a past visit. */
  searchMatchIds: ReadonlySet<string> | undefined;
}

/**
 * The whole list, so that it can be filtered, sorted and exported in the browser.
 * Visit details are not part of the rows, so searching them is left to the API.
 */
export function useExistingPatients(): ExistingPatientsResource {
  const [items, setItems] = useState<ExistingPatientListingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [search, setSearchText] = useState('');
  const [matches, setMatches] = useState<{ search: string; ids: Set<string> } | null>(null);
  // Only the latest load may update the list.
  const latest = useRef(0);

  const load = useCallback((): Promise<void> => {
    const id = ++latest.current;
    return fetchAllRows()
      .then(
        (rows) => {
          if (id !== latest.current) return;
          setItems(rows);
          setError('');
          setSyncedAt(Date.now());
        },
        (err: unknown) => {
          if (id !== latest.current) return;
          setError(getErrorMessage(err, 'Failed to load existing patients.'));
        },
      )
      .then(() => {
        if (id === latest.current) setLoading(false);
      });
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    return load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  const setSearch = useCallback((text: string) => setSearchText(text.trim()), []);

  useEffect(() => {
    if (!search) return undefined;
    let stale = false;
    const timer = setTimeout(() => {
      fetchAllRows(search).then(
        (rows) => {
          if (!stale) setMatches({ search, ids: new Set(rows.map((row) => row.id)) });
        },
        () => {
          // Name, phone, email and code are still searched in the browser.
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // syncedAt: a refresh may have added a visit that matches.
  }, [search, syncedAt]);

  const searchMatchIds = matches?.search === search ? matches.ids : undefined;
  return { items, loading, error, syncedAt, refresh, setSearch, searchMatchIds };
}
