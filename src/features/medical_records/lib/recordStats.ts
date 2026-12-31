import {
  CalendarCheck,
  FileInput,
  Files,
  FlaskConical,
  Stethoscope,
  UserRound,
} from 'lucide-react';

import type { StatItem } from '../../../components/ui/StatStrip';
import { type Counts, loadCounts } from '../../../hooks/useCountedServerResource';
import { formatExportDate } from '../../../lib/format';
import { medicalRecordsApi } from '../services/medicalRecordsApi';
import type { MedicalRecordsFilterParams } from '../types/medicalRecords';

export type RecordCounts = Counts<
  'total' | 'prescribed' | 'month' | 'lastMonth' | 'admin' | 'doctor' | 'lab' | 'patient'
>;

const countRecords = (params: MedicalRecordsFilterParams) => async (): Promise<number> =>
  (await medicalRecordsApi.getMedicalRecords({ ...params, page: 1, limit: 1 })).pagination.total;

/** The API takes report dates as plain days. */
const day = (date: Date) => formatExportDate(date.toISOString());

/** This month and the last as plain days, for the month figures. */
export function countDays(now: Date): Record<'monthFrom' | 'monthTo' | 'lastFrom' | 'lastTo', string> {
  const [year, month] = [now.getFullYear(), now.getMonth()];
  return {
    monthFrom: day(new Date(year, month, 1)),
    monthTo: day(new Date(year, month + 1, 0)),
    lastFrom: day(new Date(year, month - 1, 1)),
    lastTo: day(new Date(year, month, 0)),
  };
}

/** Every figure in one request; an older backend without it is asked one figure at a time. */
export async function loadRecordCounts(now: Date): Promise<RecordCounts> {
  try {
    const counts = (await medicalRecordsApi.getCounts(countDays(now))) as RecordCounts;
    if (typeof counts?.total === 'number') return counts;
  } catch {
    // Counted one by one below.
  }
  return loadCountsOneByOne(now);
}

function loadCountsOneByOne(now: Date): Promise<RecordCounts> {
  const [year, month] = [now.getFullYear(), now.getMonth()];
  return loadCounts({
    total: countRecords({}),
    prescribed: countRecords({ type: 'PRESCRIBED' }),
    admin: countRecords({ uploadedBy: 'ADMIN' }),
    doctor: countRecords({ uploadedBy: 'DOCTOR' }),
    lab: countRecords({ uploadedBy: 'LAB' }),
    patient: countRecords({ uploadedBy: 'PATIENT' }),
    month: countRecords({
      fromDate: day(new Date(year, month, 1)),
      toDate: day(new Date(year, month + 1, 0)),
    }),
    lastMonth: countRecords({
      fromDate: day(new Date(year, month - 1, 1)),
      toDate: day(new Date(year, month, 0)),
    }),
  });
}

const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

/** Rows per filter option, as DataView expects them from a server list. */
export function recordFacetCounts(c: RecordCounts): Record<string, Record<string, number>> {
  return {
    type: { PRESCRIBED: c.prescribed ?? 0, EXTERNAL: minus(c.total, c.prescribed) ?? 0 },
    uploader: {
      ADMIN: c.admin ?? 0,
      DOCTOR: c.doctor ?? 0,
      LAB: c.lab ?? 0,
      PATIENT: c.patient ?? 0,
    },
  };
}

/** The six figures above the records list. They cover every record, whatever is filtered. */
export function recordStats(counts: RecordCounts | null): StatItem[] {
  const c: RecordCounts = {
    total: null,
    prescribed: null,
    month: null,
    lastMonth: null,
    admin: null,
    doctor: null,
    lab: null,
    patient: null,
    ...counts,
  };
  const unknown = 'Not available';
  const share = (n: number | null) =>
    n === null || c.total === null
      ? unknown
      : `${c.total ? Math.round((n / c.total) * 100) : 0}% of records`;
  const external = minus(c.total, c.prescribed);
  const staff =
    c.admin === null || c.doctor === null || c.lab === null ? null : c.admin + c.doctor + c.lab;

  return [
    { id: 'total', label: 'Total records', value: c.total, note: 'All patients', icon: Files },
    {
      id: 'prescribed',
      label: 'Prescribed lab tests',
      value: c.prescribed,
      note: share(c.prescribed),
      icon: FlaskConical,
    },
    {
      id: 'external',
      label: 'External records',
      value: external,
      note: share(external),
      icon: FileInput,
    },
    {
      id: 'month',
      label: 'Reports this month',
      value: c.month,
      note: c.lastMonth === null ? unknown : `${c.lastMonth} last month`,
      icon: CalendarCheck,
    },
    {
      id: 'staff',
      label: 'Uploaded by staff',
      value: staff,
      note:
        staff === null
          ? unknown
          : `${c.admin ?? 0} admin · ${c.doctor ?? 0} doctor · ${c.lab ?? 0} lab`,
      icon: Stethoscope,
    },
    {
      id: 'patient',
      label: 'Uploaded by patients',
      value: c.patient,
      note: share(c.patient),
      icon: UserRound,
    },
  ];
}
