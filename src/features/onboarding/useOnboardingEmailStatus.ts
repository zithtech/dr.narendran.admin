import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  fetchOnboardingStatuses,
  type OnboardingDisplayStatus,
  type OnboardingScope,
  type OnboardingStatusItem,
  sendOnboardingEmail,
} from './onboardingEmailApi';

/** While any email is still being sent, check again this often. */
const PENDING_POLL_MS = 15_000;

export interface OnboardingStatusState {
  /** Status for a table row, or undefined until loaded (or if it failed to load). */
  statusOf: (entityId: string) => OnboardingStatusItem | undefined;
  /** Rows per status over the whole table; empty when the statuses could not be loaded. */
  counts: Partial<Record<OnboardingDisplayStatus, number>>;
  loaded: boolean;
  /** Send (or resend) one row's email and update that row with the result. */
  send: (entityId: string) => Promise<OnboardingStatusItem>;
  /** Reload every row's status, e.g. after Send All Pending Emails. */
  refresh: () => void;
  /** Show a row's status the server sent with another answer (e.g. a save), without a reload. */
  put: (item: OnboardingStatusItem) => void;
  /** Forget a deleted row's status, without a reload. */
  drop: (entityId: string) => void;
}

/**
 * Onboarding email status for every row of a table. Reloads whenever
 * `refreshKey` changes (pass the table's `server.refreshes`, so the Refresh button
 * and saves reload it too), and keeps polling while an email is still pending.
 */
export function useOnboardingEmailStatus(scope: OnboardingScope, refreshKey: unknown): OnboardingStatusState {
  const [byId, setById] = useState<Map<string, OnboardingStatusItem>>(() => new Map());
  const [loaded, setLoaded] = useState(false);
  const [pollTick, setPollTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchOnboardingStatuses(scope).then(
      (items) => {
        if (cancelled) return;
        setById(new Map(items.map((item) => [item.entityId, item])));
        setLoaded(true);
      },
      () => {
        // The status column is informational: a failed load leaves it showing "—".
        if (!cancelled) setLoaded(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [scope, refreshKey, pollTick]);

  const hasPending = useMemo(
    () => [...byId.values()].some((item) => item.status === 'PENDING' || item.status === 'SENDING'),
    [byId],
  );

  useEffect(() => {
    if (!hasPending) return undefined;
    const timer = setTimeout(() => setPollTick((n) => n + 1), PENDING_POLL_MS);
    return () => clearTimeout(timer);
  }, [hasPending, byId]);

  const counts = useMemo(() => {
    const byStatus: Partial<Record<OnboardingDisplayStatus, number>> = {};
    for (const { status } of byId.values()) byStatus[status] = (byStatus[status] ?? 0) + 1;
    return byStatus;
  }, [byId]);

  const byIdRef = useRef(byId);
  useEffect(() => {
    byIdRef.current = byId;
  }, [byId]);

  const statusOf = useCallback((entityId: string) => byId.get(entityId), [byId]);

  const send = useCallback(
    async (entityId: string) => {
      // Show "Sending" in the status column while the request is in flight.
      const before = byIdRef.current.get(entityId);
      if (before) {
        setById((prev) => new Map(prev).set(entityId, { ...before, status: 'SENDING', canSend: false }));
      }
      try {
        const item = await sendOnboardingEmail(scope, entityId);
        setById((prev) => new Map(prev).set(entityId, item));
        return item;
      } catch (err) {
        // Put the row back as it was, then reload: the server may know more (e.g. No Email).
        if (before) setById((prev) => new Map(prev).set(entityId, before));
        setPollTick((n) => n + 1);
        throw err;
      }
    },
    [scope],
  );

  const refresh = useCallback(() => setPollTick((n) => n + 1), []);
  const put = useCallback((item: OnboardingStatusItem) => {
    setById((prev) => new Map(prev).set(item.entityId, item));
  }, []);
  const drop = useCallback((entityId: string) => {
    setById((prev) => {
      if (!prev.has(entityId)) return prev;
      const next = new Map(prev);
      next.delete(entityId);
      return next;
    });
  }, []);

  return { statusOf, counts, loaded, send, refresh, put, drop };
}
