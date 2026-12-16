import { useCallback, useEffect, useRef, useState } from 'react';

import type { DoctorDailyScheduleResult, DoctorScheduleSummary } from '../types/appointment';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';

interface Loaded {
  /** The day this belongs to; another day's answer is never shown under the chosen date. */
  date: string | null;
  doctors: DoctorScheduleSummary[];
  error: string;
  syncedAt: number | null;
}

const NOTHING: Loaded = { date: null, doctors: [], error: '', syncedAt: null };

/** Every active doctor with their appointments on one day (YYYY-MM-DD). */
export function useDoctorSchedules(date: string) {
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const [refreshing, setRefreshing] = useState(false);
  // Stepping quickly through days: only the answer to the last request counts.
  const lastRequest = useRef(0);

  const load = useCallback(() => {
    lastRequest.current += 1;
    const request = lastRequest.current;
    const settle = (next: (prev: Loaded) => Loaded) => {
      if (request !== lastRequest.current) return;
      setLoaded(next);
      setRefreshing(false);
    };
    return api
      .get<{ data?: DoctorDailyScheduleResult }>('appointments/doctor-schedules', {
        params: { date },
      })
      .then(({ data }) =>
        settle(() => ({
          date,
          doctors: data.data?.doctors ?? [],
          error: '',
          syncedAt: Date.now(),
        })),
      )
      .catch((err: unknown) => {
        const error = getErrorMessage(err, 'Failed to load doctor appointment schedules.');
        settle((prev) => ({ ...(prev.date === date ? prev : NOTHING), date, error }));
      });
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    return load();
  }, [load]);

  const current = loaded.date === date ? loaded : NOTHING;
  return { ...current, loading: refreshing || loaded.date !== date, refresh };
}
