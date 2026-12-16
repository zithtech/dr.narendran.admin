/** Work sessions and breaks of one attendance day, worked out from its punches. */

export interface AttendancePunchItem {
  id: string;
  punch_type: string;
  punched_at: string;
  device_info?: string | null;
  verification_status?: string;
}

/** What the session helpers read from a day's record. */
export interface SessionSource {
  id: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  total_working_minutes: number;
  is_manual_entry?: boolean;
  punches?: AttendancePunchItem[] | undefined;
}

export function formatWorkHours(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(m / 60);
  const mins = m % 60;
  return `${hrs}h ${mins}m`;
}

export interface AttendanceSession {
  id: string;
  sessionNumber: number;
  type: 'WORK' | 'BREAK';
  label: string;
  startTime: string;
  endTime?: string | null;
  durationMinutes: number;
  durationSeconds: number;
  status: string;
}

/** device_info of the OUT punch the backend writes when it closes a forgotten session. */
const AUTO_CHECKOUT_DEVICE = 'System Auto Check-out';

export function getDurationParts(
  startIso: string,
  endMs: number,
): { minutes: number; seconds: number } {
  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) return { minutes: 0, seconds: 0 };
  const diffMs = Math.max(0, endMs - startMs);
  const seconds = Math.round(diffMs / 1000);
  return {
    minutes: Math.floor(diffMs / 60000),
    seconds,
  };
}

// Compute individual sessions from punches or fallback to check_in/check_out
export function computeSessionsFromRecord(record: SessionSource): AttendanceSession[] {
  // If this is a manual entry, use the definitive check_in_time and check_out_time
  if (record.is_manual_entry && record.check_in_time) {
    const outMs = record.check_out_time ? new Date(record.check_out_time).getTime() : Date.now();
    const parts = getDurationParts(record.check_in_time, outMs);
    const duration =
      record.total_working_minutes > 0 ? record.total_working_minutes : parts.minutes;

    return [
      {
        id: `sess-${record.id}-1`,
        sessionNumber: 1,
        type: 'WORK',
        label: 'Session 1',
        startTime: record.check_in_time,
        endTime: record.check_out_time ?? null,
        durationMinutes: duration,
        durationSeconds:
          record.total_working_minutes > 0 ? record.total_working_minutes * 60 : parts.seconds,
        status: record.check_out_time ? 'Completed' : 'Active',
      },
    ];
  }

  const punches = (record.punches ?? [])
    .slice()
    .sort((a, b) => new Date(a.punched_at).getTime() - new Date(b.punched_at).getTime());

  if (!punches || punches.length === 0) {
    if (record.check_in_time) {
      const outMs = record.check_out_time ? new Date(record.check_out_time).getTime() : Date.now();
      const parts = getDurationParts(record.check_in_time, outMs);
      const duration =
        record.total_working_minutes > 0 ? record.total_working_minutes : parts.minutes;

      return [
        {
          id: `sess-${record.id}-1`,
          sessionNumber: 1,
          type: 'WORK',
          label: 'Session 1',
          startTime: record.check_in_time,
          endTime: record.check_out_time ?? null,
          durationMinutes: duration,
          durationSeconds:
            record.total_working_minutes > 0 ? record.total_working_minutes * 60 : parts.seconds,
          status: record.check_out_time ? 'Completed' : 'Active',
        },
      ];
    }
    return [];
  }

  const sessions: AttendanceSession[] = [];
  let currentWorkStart: string | null = null;
  let currentBreakStart: string | null = null;
  let sessionIndex = 1;
  let breakIndex = 1;

  for (const p of punches) {
    if (p.punch_type === 'IN') {
      currentWorkStart = p.punched_at;
    } else if (p.punch_type === 'BREAK_START') {
      if (currentWorkStart) {
        const parts = getDurationParts(currentWorkStart, new Date(p.punched_at).getTime());
        sessions.push({
          id: `sess-${record.id}-${sessionIndex}`,
          sessionNumber: sessionIndex,
          type: 'WORK',
          label: `Session ${sessionIndex}`,
          startTime: currentWorkStart,
          endTime: p.punched_at,
          durationMinutes: parts.minutes,
          durationSeconds: parts.seconds,
          status: 'Completed',
        });
        sessionIndex++;
        currentWorkStart = null;
      }
      currentBreakStart ??= p.punched_at;
    } else if (p.punch_type === 'BREAK_END') {
      if (currentBreakStart) {
        const parts = getDurationParts(currentBreakStart, new Date(p.punched_at).getTime());
        sessions.push({
          id: `break-${record.id}-${breakIndex}`,
          sessionNumber: breakIndex,
          type: 'BREAK',
          label: breakIndex === 1 ? 'Break' : `Break ${breakIndex}`,
          startTime: currentBreakStart,
          endTime: p.punched_at,
          durationMinutes: parts.minutes,
          durationSeconds: parts.seconds,
          status: 'Completed',
        });
        breakIndex++;
        currentBreakStart = null;
      }
      currentWorkStart ??= p.punched_at;
    } else if (p.punch_type === 'OUT') {
      // The backend closes a session left open on a past day with this punch.
      const isAutoCheckout = p.device_info === AUTO_CHECKOUT_DEVICE;
      if (currentWorkStart) {
        const parts = getDurationParts(currentWorkStart, new Date(p.punched_at).getTime());
        sessions.push({
          id: `sess-${record.id}-${sessionIndex}`,
          sessionNumber: sessionIndex,
          type: 'WORK',
          label: isAutoCheckout ? `Session ${sessionIndex} (auto check-out)` : `Session ${sessionIndex}`,
          startTime: currentWorkStart,
          endTime: p.punched_at,
          durationMinutes: parts.minutes,
          durationSeconds: parts.seconds,
          status: isAutoCheckout ? 'Auto Closed' : 'Completed',
        });
        sessionIndex++;
        currentWorkStart = null;
      }
      if (currentBreakStart) {
        const parts = getDurationParts(currentBreakStart, new Date(p.punched_at).getTime());
        sessions.push({
          id: `break-${record.id}-${breakIndex}`,
          sessionNumber: breakIndex,
          type: 'BREAK',
          label: breakIndex === 1 ? 'Break' : `Break ${breakIndex}`,
          startTime: currentBreakStart,
          endTime: p.punched_at,
          durationMinutes: parts.minutes,
          durationSeconds: parts.seconds,
          status: 'Completed',
        });
        breakIndex++;
        currentBreakStart = null;
      }
    }
  }

  if (currentWorkStart) {
    const endMs = record.check_out_time ? new Date(record.check_out_time).getTime() : Date.now();
    const parts = getDurationParts(currentWorkStart, endMs);
    sessions.push({
      id: `sess-${record.id}-${sessionIndex}`,
      sessionNumber: sessionIndex,
      type: 'WORK',
      label: `Session ${sessionIndex}`,
      startTime: currentWorkStart,
      endTime: record.check_out_time ?? null,
      durationMinutes: parts.minutes,
      durationSeconds: parts.seconds,
      status: record.check_out_time ? 'Completed' : 'Active',
    });
  } else if (currentBreakStart) {
    const parts = getDurationParts(currentBreakStart, Date.now());
    sessions.push({
      id: `break-${record.id}-${breakIndex}`,
      sessionNumber: breakIndex,
      type: 'BREAK',
      label: breakIndex === 1 ? 'Break (Ongoing)' : `Break ${breakIndex} (Ongoing)`,
      startTime: currentBreakStart,
      endTime: null,
      durationMinutes: parts.minutes,
      durationSeconds: parts.seconds,
      status: 'On Break',
    });
  }

  return sessions;
}

export function computeBreakSecondsFromPunches(
  punches?: AttendancePunchItem[],
  fallbackMinutes = 0,
): number {
  if (!punches || punches.length === 0) {
    return Math.max(0, (fallbackMinutes || 0) * 60);
  }
  const sorted = [...punches].sort(
    (a, b) => new Date(a.punched_at).getTime() - new Date(b.punched_at).getTime(),
  );
  let totalSec = 0;
  let breakStartMs: number | null = null;
  for (const p of sorted) {
    const ts = new Date(p.punched_at).getTime();
    if (Number.isNaN(ts)) continue;
    if (p.punch_type === 'BREAK_START' && breakStartMs === null) {
      breakStartMs = ts;
    } else if ((p.punch_type === 'BREAK_END' || p.punch_type === 'OUT') && breakStartMs !== null) {
      totalSec += Math.max(0, Math.round((ts - breakStartMs) / 1000));
      breakStartMs = null;
    }
  }
  if (breakStartMs !== null) {
    totalSec += Math.max(0, Math.round((Date.now() - breakStartMs) / 1000));
  }
  return Math.max(totalSec, (fallbackMinutes || 0) * 60);
}
