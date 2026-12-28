import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  ClipboardList,
  Clock,
  DoorOpen,
  Eye,
  Hospital,
  Lock,
  LogOut,
  RefreshCw,
  Repeat,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import {
  type PatientAdmission,
  type PatientAdmissionPlace,
  type PatientAdmissionStatus,
  patientPortalApi,
} from '../../api/patientPortalApi';
import { StatusPill, type StatusTone } from '../../components/ui/CommonTable';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { Badge } from '../../components/ui/primitives';
import { ProfileDrawer, ProfileSection } from '../../components/ui/ProfileDrawer';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import { usePortalList } from '../../hooks/usePortalList';

/** How often an open, visible page checks for changes made by the hospital. */
const REFRESH_MS = 60_000;

const STATUS_TONE: Record<PatientAdmissionStatus, StatusTone> = {
  Requested: 'amber',
  Active: 'green',
  DischargeRequested: 'blue',
  Discharged: 'gray',
  Cancelled: 'red',
};

/** One admission in the list; the open one, if any, is the patient's current stay. */
type Row = PatientAdmission & { is_current: boolean };

/** The assigned nurse with their role, e.g. "Meena (Senior Nurse)". */
const nurseText = (a: PatientAdmission) =>
  a.assigned_nurse
    ? a.assigned_nurse.role
      ? `${a.assigned_nurse.name} (${a.assigned_nurse.role})`
      : a.assigned_nurse.name
    : null;

const dateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const dateOnly = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

/** Whole days from admission to discharge, or to now while still in hospital. */
function stayDays(a: PatientAdmission): number | null {
  if (a.status === 'Requested' || a.status === 'Cancelled') return null;
  const start = new Date(a.admitted_at ?? a.admission_date).getTime();
  const end = a.discharge.discharged_at
    ? new Date(a.discharge.discharged_at).getTime()
    : Date.now();
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

/** The days a stay has covered, counting the day it started: a patient admitted today is on day 1. */
function stayDayCount(a: PatientAdmission): number | null {
  const days = stayDays(a);
  return days === null ? null : days + 1;
}

function stayLength(a: PatientAdmission): string | null {
  const days = stayDays(a);
  if (days === null) return null;
  return days === 0 ? 'Less than a day' : `${days} day${days === 1 ? '' : 's'}`;
}

const placeText = (p: PatientAdmissionPlace) =>
  [p.ward, p.room && `Room ${p.room}`, p.bed && `Bed ${p.bed}`].filter(Boolean).join(' · ') || '—';

const rowPlace = (a: PatientAdmission) =>
  placeText({ ward: a.ward_name, room: a.room, bed: a.bed });

const roomText = (a: PatientAdmission) =>
  a.room ? [a.room, a.room_type, a.floor].filter(Boolean).join(' · ') : null;

const bedText = (a: PatientAdmission) =>
  a.bed ? [a.bed, a.bed_type].filter(Boolean).join(' · ') : 'Not allocated yet';

const hospitalText = (a: PatientAdmission) =>
  [a.hospital_name, a.branch_name].filter(Boolean).join(' · ');

const FACETS: Facet<Row>[] = [
  {
    id: 'status',
    label: 'Statuses',
    allLabel: 'All statuses',
    quick: true,
    value: (a) => a.status_label,
  },
  { id: 'hospital', label: 'Hospitals', allLabel: 'All hospitals', value: (a) => a.hospital_name },
  { id: 'ward', label: 'Wards', allLabel: 'All wards', value: (a) => a.ward_name },
];

/** The figures above the list. They cover every admission, whatever is filtered. */
function admissionStats(rows: Row[]): StatItem[] {
  const current = rows.find((a) => a.is_current) ?? null;
  const discharged = rows.filter((a) => a.status === 'Discharged');
  const totalDays = rows.reduce((sum, a) => sum + (stayDayCount(a) ?? 0), 0);
  const latestTransfer = current?.transfers.at(-1);
  return [
    {
      id: 'current',
      label: 'Current stay',
      value: current ? stayDayCount(current) : null,
      note: current
        ? current.status === 'Requested'
          ? 'Waiting for a bed'
          : `Day of your stay · ${current.status_label}`
        : 'Not admitted now',
      icon: BedDouble,
      tone: current?.status === 'DischargeRequested' ? 'attention' : 'accent',
    },
    {
      id: 'transfers',
      label: 'Bed transfers',
      value: current ? current.transfers.length : null,
      note: latestTransfer ? `Last on ${dateOnly(latestTransfer.at)}` : 'During this stay',
      icon: Repeat,
    },
    {
      id: 'admissions',
      label: 'All admissions',
      value: rows.length,
      note: rows.length ? `First on ${dateOnly(rows.at(-1)?.admission_date)}` : 'None yet',
      icon: ClipboardList,
    },
    {
      id: 'discharged',
      label: 'Discharged',
      value: discharged.length,
      note: 'Completed hospital stays',
      icon: LogOut,
    },
    {
      id: 'days',
      label: 'Days in hospital',
      value: totalDays,
      note: 'All stays together',
      icon: CalendarDays,
    },
    {
      id: 'hospitals',
      label: 'Hospitals',
      value: new Set(rows.map((a) => a.hospital_name).filter(Boolean)).size,
      note: 'Where you have stayed',
      icon: Hospital,
    },
  ];
}

/* ─────────────────────────── Parts ─────────────────────────── */

/** Where the admission stands, in words a patient can act on. */
function StatusNotice({ a }: { a: PatientAdmission }) {
  const box = 'rounded-lg border px-3 py-2 text-[13px]';
  if (a.status === 'Requested') {
    return (
      <div className={`${box} border-amber-200 bg-amber-50 text-amber-900`}>
        Your admission is confirmed and you are waiting for a bed. The hospital will allocate one
        {a.admission_date ? ` (planned for ${dateTime(a.admission_date)})` : ''}.
      </div>
    );
  }
  if (a.status === 'DischargeRequested') {
    return (
      <div className={`${box} border-sky-200 bg-sky-50 text-sky-900`}>
        <strong>Discharge scheduled</strong>
        {a.discharge.planned_date ? ` for ${dateTime(a.discharge.planned_date)}` : ''}.
        {a.discharge.reason ? ` Reason: ${a.discharge.reason}.` : ''} You keep your bed until the
        hospital completes your discharge.
      </div>
    );
  }
  if (a.status === 'Discharged') {
    return (
      <div className={`${box} border-slate-200 bg-slate-50 text-slate-700`}>
        Discharged on {dateTime(a.discharge.discharged_at)}
        {a.discharge.reason ? ` · ${a.discharge.reason}` : ''}.
      </div>
    );
  }
  if (a.status === 'Cancelled') {
    return (
      <div className={`${box} border-rose-200 bg-rose-50 text-rose-800`}>
        This admission was cancelled{a.cancelled?.at ? ` on ${dateTime(a.cancelled.at)}` : ''}
        {a.cancelled?.reason ? ` · ${a.cancelled.reason}` : ''}.
      </div>
    );
  }
  return null;
}

function TransferList({ a }: { a: PatientAdmission }) {
  if (a.transfers.length === 0) return null;
  return (
    <div>
      <ol className="m-0 list-none space-y-2 p-0" aria-label="Bed transfers">
        {a.transfers.map((t) => (
          <li
            key={t.id}
            className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-[13px]"
          >
            <div className="flex flex-wrap items-center gap-2 text-slate-800">
              <span>{placeText(t.from)}</span>
              <ArrowRight size={14} className="text-slate-400" aria-label="to" />
              <span className="font-semibold">{placeText(t.to)}</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {dateTime(t.at)}
              {t.reason ? ` · ${t.reason}` : ''}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ─────────────────────── Current admission ─────────────────────── */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The time now, moving on every minute so "so far" and "going home" stay true. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** How long the patient has been in hospital: "9 hours", "3 days". */
function elapsed(ms: number): { value: string; unit: string } {
  if (ms < HOUR) return { value: '<1', unit: 'hour so far' };
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR);
    return { value: String(h), unit: `${h === 1 ? 'hour' : 'hours'} so far` };
  }
  const d = Math.floor(ms / DAY);
  return { value: String(d), unit: `${d === 1 ? 'day' : 'days'} so far` };
}

/** When the expected discharge is, from now: "In about 3 hours". */
function untilText(ms: number): string {
  if (ms <= 0) return 'Any time now';
  if (ms < HOUR) return `In about ${plural(Math.max(1, Math.round(ms / 60_000)), 'minute')}`;
  if (ms < DAY) return `In about ${plural(Math.round(ms / HOUR), 'hour')}`;
  return `In ${plural(Math.round(ms / DAY), 'day')}`;
}

const shortDateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/* The card is kept short, so the list of admissions below it keeps its room. */
const TILE = 'min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-1.5';
const tileValue = 'm-0 truncate text-[13px] leading-snug font-bold text-slate-900';
const tileSub = 'm-0 truncate text-[11px] leading-snug text-slate-500';
const notAllocated = (
  <span className="text-xs font-semibold text-slate-400">Not allocated yet</span>
);

function TileLabel({
  icon: Icon,
  children,
  tag,
  mine = false,
}: {
  icon: typeof BedDouble;
  children: ReactNode;
  tag?: ReactNode;
  mine?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-1 text-[10.5px] font-medium ${mine ? 'text-teal-700' : 'text-slate-500'}`}
    >
      <Icon size={11} aria-hidden="true" />
      <span className="truncate">{children}</span>
      {tag && <span className="ml-auto shrink-0">{tag}</span>}
    </div>
  );
}

function Tag({ children, pending = false }: { children: ReactNode; pending?: boolean }) {
  return (
    <span
      className={`rounded-full px-1.5 text-[10px] font-bold ${
        pending ? 'bg-amber-50 text-amber-700' : 'bg-teal-50 text-teal-700'
      }`}
    >
      {children}
    </span>
  );
}

/** The header band: status, number, branch, start and type, with the main actions. */
function AdmissionHeader({ a, onOpen }: { a: Row; onOpen: () => void }) {
  const waiting = a.status === 'Requested';
  const amber = waiting || a.status === 'DischargeRequested';
  const hospital = a.hospital_name ?? a.branch_name;
  const parts = [
    a.branch_name?.replace(/[.\s]+$/, ''),
    `${waiting ? 'Planned for' : 'Since'} ${dateTime(a.admitted_at ?? a.admission_date)}`,
    a.admission_type,
  ].filter(Boolean);
  return (
    <div
      className={`flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between ${
        amber ? 'bg-amber-50' : 'bg-teal-50'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${
            amber ? 'bg-amber-500' : 'bg-teal-700'
          }`}
        >
          <BedDouble size={16} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-[13.5px] leading-tight font-bold text-slate-900">
              {waiting
                ? 'Your admission is confirmed, a bed is on its way'
                : `You're admitted at ${hospital}`}
            </h2>
            <Badge tone={amber ? 'amber' : 'green'}>{a.status_label}</Badge>
          </div>
          <p className="m-0 truncate text-[11px] text-slate-600">
            <span className="font-mono font-semibold text-slate-800">{a.admission_number}</span>
            {parts.map((p) => (
              <span key={p}>
                {' · '}
                <span>{p}</span>
              </span>
            ))}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {!waiting && a.transfers.length > 0 && (
          <button type="button" onClick={onOpen} className="ui-btn ui-btn-neutral ui-btn-sm">
            <Repeat size={12} aria-hidden="true" />
            <span>Bed transfers ({a.transfers.length})</span>
          </button>
        )}
        <button type="button" onClick={onOpen} className="ui-btn ui-btn-primary ui-btn-sm">
          <Eye size={12} aria-hidden="true" />
          <span>View full details</span>
        </button>
      </div>
    </div>
  );
}

/** Ward → room → bed, the patient's own bed picked out, then the doctor and the nurse. */
function PlaceAndCareTeam({ a }: { a: Row }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-5">
      <ol
        className="col-span-2 m-0 grid list-none grid-cols-3 gap-1.5 p-0 lg:col-span-3"
        aria-label="Your bed"
      >
        <li className={TILE}>
          <TileLabel icon={Hospital}>Ward</TileLabel>
          <div className={tileValue}>{a.ward_name ?? notAllocated}</div>
          {a.hospital_name && <div className={tileSub}>{a.hospital_name}</div>}
        </li>
        <li className={TILE}>
          <TileLabel icon={DoorOpen}>Room</TileLabel>
          <div className={tileValue}>{a.room ? `Room ${a.room}` : notAllocated}</div>
          {(a.room_type ?? a.floor) && (
            <div className={tileSub}>
              {a.room_type && <span>{`${a.room_type} room`}</span>}
              {a.room_type && a.floor && ' · '}
              {a.floor && <span>{`Floor: ${a.floor}`}</span>}
            </div>
          )}
        </li>
        <li className="min-w-0 rounded-lg border border-teal-300 bg-teal-50/60 px-2.5 py-1.5">
          <TileLabel icon={BedDouble} mine>
            Your bed
          </TileLabel>
          <div className={tileValue}>{a.bed ? `Bed ${a.bed}` : notAllocated}</div>
          {a.bed_type && <div className={tileSub}>{`${a.bed_type} bed`}</div>}
        </li>
      </ol>
      <div className={TILE}>
        <TileLabel
          icon={Stethoscope}
          tag={a.attending_doctor_name ? <Tag>Doctor</Tag> : <Tag pending>Pending</Tag>}
        >
          Attending doctor
        </TileLabel>
        <div className={tileValue}>{a.attending_doctor_name ?? 'Not assigned yet'}</div>
        <div className={tileSub}>
          {a.attending_doctor_name ? a.department : 'The hospital will assign a doctor'}
        </div>
      </div>
      <div className={TILE}>
        <TileLabel
          icon={UserCheck}
          tag={a.assigned_nurse ? <Tag>Nurse</Tag> : <Tag pending>Pending</Tag>}
        >
          Assigned nurse
        </TileLabel>
        <div className={tileValue}>{a.assigned_nurse?.name ?? 'Not assigned yet'}</div>
        <div className={tileSub}>
          {a.assigned_nurse ? a.assigned_nurse.role : 'The ward will assign a nurse to you shortly'}
        </div>
      </div>
    </div>
  );
}

/** How long so far, on a thin timeline, and when the patient is expected to go home. */
function YourStay({ a, now }: { a: Row; now: number }) {
  if (a.status === 'Requested') {
    return (
      <div className="min-w-0 lg:col-span-2">
        <StatusNotice a={a} />
      </div>
    );
  }
  const start = new Date(a.admitted_at ?? a.admission_date).getTime();
  const planned = a.discharge.planned_date ? new Date(a.discharge.planned_date).getTime() : null;
  const so = elapsed(Math.max(0, now - start));
  const progress =
    planned && planned > start ? Math.min(1, Math.max(0, (now - start) / (planned - start))) : null;
  const percent = `${Math.round((progress ?? 0) * 100)}%`;
  return (
    <>
      <div className={TILE}>
        <div className="flex items-baseline gap-1.5">
          <Clock size={11} className="self-center text-slate-500" aria-hidden="true" />
          <span className="text-[15px] leading-none font-bold text-slate-900 tabular-nums">
            {so.value}
          </span>
          <span className="text-[11px] font-semibold text-slate-500">{so.unit}</span>
          <span className="ml-auto text-[10.5px] text-slate-500">
            Day {Math.floor(Math.max(0, now - start) / DAY) + 1} of your stay
          </span>
        </div>
        <div
          className="relative mt-1.5 h-1.5 rounded-full bg-slate-200/70"
          role="progressbar"
          aria-label="Your stay so far"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
          aria-valuetext={
            planned
              ? `${so.value} ${so.unit}, until the expected discharge`
              : 'No discharge date yet'
          }
        >
          {progress !== null && (
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-teal-700"
              style={{ width: percent }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between gap-2 text-[10.5px] text-slate-500">
          <span className="truncate">
            Admitted{' '}
            <b className="text-slate-800">{shortDateTime(new Date(start).toISOString())}</b>
          </span>
          <span className="truncate text-right">
            Expected{' '}
            <b className="text-slate-800">
              {planned ? shortDateTime(new Date(planned).toISOString()) : 'Not set yet'}
            </b>
          </span>
        </div>
      </div>
      <GoingHome a={a} planned={planned} now={now} />
    </>
  );
}

/** When the patient goes home, said plainly for each case. */
function GoingHome({ a, planned, now }: { a: Row; planned: number | null; now: number }) {
  const leaving = a.status === 'DischargeRequested';
  const due = planned !== null && planned <= now;
  const { title, text } = !planned
    ? {
        title: 'Not decided yet',
        text: 'Your doctor will set a discharge date during your stay.',
      }
    : leaving
      ? {
          title: untilText(planned - now),
          text: `Discharge planned for ${shortDateTime(new Date(planned).toISOString())}. You keep your bed until the hospital completes your discharge.`,
        }
      : due
        ? {
            title: 'Discharge due',
            text: `The expected time (${shortDateTime(new Date(planned).toISOString())}) has passed. Your care team will tell you when you can go home.`,
          }
        : {
            title: untilText(planned - now),
            text: `Expected ${shortDateTime(new Date(planned).toISOString())}. Your doctor may change this after a review.`,
          };
  const full = leaving && a.discharge.reason ? `${text} Reason: ${a.discharge.reason}` : text;
  return (
    <div
      className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5"
      title={full}
    >
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-amber-700 uppercase">
          <Clock size={10} aria-hidden="true" />
          Going home
        </span>
        <span className="truncate text-[12.5px] font-bold text-slate-900">{title}</span>
      </div>
      <p className="m-0 line-clamp-2 text-[10.5px] leading-snug text-slate-600">{text}</p>
      {leaving && a.discharge.reason && (
        <p className="m-0 truncate text-[10.5px] text-slate-600">Reason: {a.discharge.reason}</p>
      )}
    </div>
  );
}

function Detail({
  label,
  children,
  full = false,
}: {
  label: string;
  children: ReactNode;
  full?: boolean;
}) {
  return (
    <div className={full ? 'col-span-3 flex min-w-0 gap-1.5' : 'flex min-w-0 gap-1.5'}>
      <dt className="shrink-0 text-[10.5px] leading-[18px] text-slate-500">{label}</dt>
      <dd className="m-0 truncate text-[11.5px] leading-[18px] font-semibold text-slate-900">
        {children}
      </dd>
    </div>
  );
}

const notRecorded = (text = 'Not recorded') => (
  <span className="font-medium text-slate-400 italic">{text}</span>
);

/** The facts not shown above, as short label–value pairs; empty ones say what they mean. */
function AdmissionDetails({ a }: { a: Row }) {
  return (
    <div className={`${TILE} lg:col-span-2`}>
      <dl className="m-0 grid grid-cols-3 gap-x-3" aria-label="Admission details">
        <Detail label="Patient">{a.patient_name}</Detail>
        <Detail label="Patient ID">
          {a.patient_code ? <span className="font-mono">{a.patient_code}</span> : notRecorded()}
        </Detail>
        <Detail label="Admission type">{a.admission_type ?? notRecorded()}</Detail>
        <Detail label="Admitted on">{dateTime(a.admitted_at ?? a.admission_date)}</Detail>
        {!a.attending_doctor_name && (
          <Detail label="Department">{a.department ?? notRecorded()}</Detail>
        )}
        <Detail label="Reason for admission" full>
          {a.admission_reason ??
            notRecorded('Not recorded – ask your doctor if you have questions')}
        </Detail>
      </dl>
    </div>
  );
}

/** The patient's stay now, in three short rows, so the list below keeps its room. */
function CurrentAdmission({
  current,
  loaded,
  onOpen,
}: {
  current: Row | null;
  loaded: boolean;
  onOpen: (a: Row) => void;
}) {
  const now = useNow();
  if (!loaded || !current) {
    return (
      <section
        aria-label="Current admission"
        className="shrink-0 border-b border-slate-100 bg-slate-50/60 px-2.5 py-2"
      >
        <div className="flex items-center justify-center gap-2.5 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-2.5 text-left">
          {!loaded ? (
            <p className="m-0 text-[13px] text-slate-500" aria-busy="true">
              Loading your admission details…
            </p>
          ) : (
            <>
              <BedDouble size={20} className="shrink-0 text-slate-300" aria-hidden="true" />
              <div>
                <div className="text-[13px] font-semibold text-slate-600">
                  You are not admitted at the moment
                </div>
                <div className="text-xs text-slate-400">
                  When the hospital admits you, your ward, room, bed and care team will appear here.
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    );
  }
  const amber = current.status === 'Requested' || current.status === 'DischargeRequested';
  const latest = current.transfers.at(-1);
  return (
    <section
      aria-label="Current admission"
      className="shrink-0 border-b border-slate-200 bg-slate-50/60 px-2.5 py-2"
    >
      <div
        className={`overflow-hidden rounded-lg border bg-white shadow-2xs ${
          amber ? 'border-amber-300' : 'border-teal-300'
        }`}
      >
        <AdmissionHeader a={current} onOpen={() => onOpen(current)} />
        <div className="space-y-1.5 px-2.5 pt-2 pb-1.5">
          <PlaceAndCareTeam a={current} />
          <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 lg:grid-cols-4">
            <YourStay a={current} now={now} />
            <AdmissionDetails a={current} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 pb-1.5 text-[10.5px] text-slate-500">
          {latest && (
            <span className="inline-flex min-w-0 items-center gap-1 text-slate-600">
              <Repeat size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">
                Moved from {placeText(latest.from)} to {placeText(latest.to)} on{' '}
                {dateTime(latest.at)}
                {latest.reason ? ` · ${latest.reason}` : ''}
              </span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Lock size={10} aria-hidden="true" />
            Only you can see your admission details
          </span>
          <span className="h-1 w-1 rounded-full bg-slate-300" aria-hidden="true" />
          <span>Updated automatically every minute</span>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────── Page ─────────────────────────── */

export default function PatientAdmissionPage() {
  const [viewing, setViewing] = useState<Row | null>(null);

  // Admissions change at the hospital: admitted, moved to another bed, discharged. The list
  // is checked again while the page is open and when the patient comes back to it.
  const loadAdmissions = useCallback(async (): Promise<Row[]> => {
    const data = await patientPortalApi.getMyAdmissions();
    return [
      ...(data.current ? [{ ...data.current, is_current: true }] : []),
      ...data.history.map((a) => ({ ...a, is_current: false })),
    ];
  }, []);
  const resource = usePortalList(loadAdmissions, 'your admission details', REFRESH_MS);
  const stats = useMemo(() => admissionStats(resource.items), [resource.items]);
  const current = resource.items.find((a) => a.is_current) ?? null;
  const loaded = resource.syncedAt !== null;
  // The drawer follows the latest data, e.g. a transfer made while it is open.
  const shown = viewing ? (resource.items.find((a) => a.id === viewing.id) ?? viewing) : null;

  const columns: Column<Row>[] = [
    {
      id: 'admission',
      header: 'Admission',
      hideable: false,
      sort: (a) => new Date(a.admitted_at ?? a.admission_date).getTime(),
      exportAs: [
        { header: 'Admission number', value: (a) => a.admission_number },
        { header: 'Admitted', value: (a) => dateTime(a.admitted_at ?? a.admission_date) },
      ],
      cell: (a) => (
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono text-sm font-semibold text-blue-700">
              {a.admission_number}
            </span>
            {a.is_current && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                Current
              </span>
            )}
          </span>
          <span className="text-xs text-slate-500">
            {dateOnly(a.admitted_at ?? a.admission_date)}
            {a.discharge.discharged_at ? ` – ${dateOnly(a.discharge.discharged_at)}` : ''}
          </span>
        </div>
      ),
    },
    {
      id: 'place',
      header: 'Ward / room / bed',
      sort: rowPlace,
      exportAs: [
        { header: 'Ward / room / bed', value: rowPlace },
        { header: 'Hospital', value: hospitalText },
      ],
      cell: (a) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-slate-800">{rowPlace(a)}</span>
          <span className="text-xs text-slate-500">{hospitalText(a)}</span>
        </div>
      ),
    },
    {
      id: 'doctor',
      header: 'Care team',
      hideBelow: 'lg',
      sort: (a) => a.attending_doctor_name ?? '',
      exportAs: [
        { header: 'Attending doctor', value: (a) => a.attending_doctor_name },
        { header: 'Assigned nurse', value: (a) => nurseText(a) },
        { header: 'Department', value: (a) => a.department },
      ],
      cell: (a) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm text-slate-800">{a.attending_doctor_name ?? '—'}</span>
          <span className="text-xs text-slate-500">
            {[a.assigned_nurse && `Nurse: ${a.assigned_nurse.name}`, a.department]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sort: (a) => a.status_label,
      exportValue: (a) => a.status_label,
      cell: (a) => <StatusPill label={a.status_label} tone={STATUS_TONE[a.status]} />,
    },
    {
      id: 'discharge',
      header: 'Discharge',
      hideBelow: 'md',
      sort: (a) => a.discharge.discharged_at ?? a.discharge.planned_date ?? '',
      exportAs: [
        {
          header: 'Discharge date',
          value: (a) => a.discharge.discharged_at && dateTime(a.discharge.discharged_at),
        },
        { header: 'Discharge reason', value: (a) => a.discharge.reason },
      ],
      cell: (a) =>
        a.discharge.discharged_at ? (
          <div className="flex flex-col gap-0.5">
            <span className="text-sm text-slate-800">{dateTime(a.discharge.discharged_at)}</span>
            {a.discharge.reason && (
              <span className="text-xs text-slate-500">{a.discharge.reason}</span>
            )}
          </div>
        ) : a.status === 'DischargeRequested' ? (
          <div className="flex flex-col gap-0.5">
            <span className="text-sm text-slate-800">
              Scheduled {a.discharge.planned_date ? dateOnly(a.discharge.planned_date) : ''}
            </span>
            {a.discharge.reason && (
              <span className="text-xs text-slate-500">{a.discharge.reason}</span>
            )}
          </div>
        ) : a.cancelled ? (
          <span className="text-xs text-slate-500">{a.cancelled.reason ?? 'Cancelled'}</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <>
      <DataView<Row>
        prefsKey="patient-admissions"
        layout="workspace"
        accent="teal"
        summary={
          resource.error && !loaded ? (
            <div className="flex items-center gap-2 px-2.5 py-2">
              <button
                type="button"
                onClick={() => {
                  void resource.refresh();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw size={13} aria-hidden="true" /> Try again
              </button>
            </div>
          ) : (
            <>
              <StatStrip label="Admission summary" items={stats} loading={!loaded} />
              <CurrentAdmission current={current} loaded={loaded} onOpen={setViewing} />
            </>
          )
        }
        title="My Admission"
        subtitle="Your hospital stay: ward, room and bed, transfers, discharge and past admissions."
        icon={BedDouble}
        noun="admission"
        nounPlural="admissions"
        resource={resource}
        searchPlaceholder="Search admission number, ward, doctor…"
        searchFields={(a) => [
          a.admission_number,
          a.ward_name,
          a.room,
          a.bed,
          a.hospital_name,
          a.branch_name,
          a.attending_doctor_name,
          a.assigned_nurse?.name,
          a.department,
          a.admission_reason,
          a.discharge.reason,
        ]}
        facets={FACETS}
        dateOf={(a) => a.admitted_at ?? a.admission_date}
        dateLabel="Admitted"
        columns={columns}
        canCreate={false}
        canUpdate={false}
        canDelete={false}
        nameOf={(a) => a.admission_number}
        view="own"
        onRowClick={setViewing}
        rowActions={(a) => (
          <button
            type="button"
            className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            onClick={(e) => {
              e.stopPropagation();
              setViewing(a);
            }}
            title="View admission"
            aria-label={`View admission ${a.admission_number}`}
          >
            <Eye size={13} aria-hidden="true" />
          </button>
        )}
        emptyTitle="No admissions yet"
        emptyHint="Your hospital stays will be listed here, with their ward, room, bed and discharge."
        minTableWidth={760}
      />

      {shown && (
        // The Client Portals look: the admission on a teal header, then cards of details.
        <ProfileDrawer
          open
          onClose={() => setViewing(null)}
          label="Admission details"
          profile={{
            name: `Admission ${shown.admission_number}`,
            sub: [
              dateOnly(shown.admitted_at ?? shown.admission_date),
              shown.discharge.discharged_at ? dateOnly(shown.discharge.discharged_at) : null,
            ]
              .filter(Boolean)
              .join(' – '),
            status: {
              label: shown.status_label,
              active: shown.status !== 'Discharged' && shown.status !== 'Cancelled',
            },
          }}
          footer={
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={() => setViewing(null)}
            >
              Close
            </button>
          }
        >
          <ProfileSection title="Where it stands">
            <StatusNotice a={shown} />
            {shown.status === 'Active' && (
              <p className="m-0 text-[13px] text-slate-600">
                You are admitted
                {shown.attending_doctor_name
                  ? ` under the care of ${shown.attending_doctor_name}`
                  : ''}
                .
              </p>
            )}
          </ProfileSection>
          <ProfileSection
            title="Admission"
            rows={[
              { label: 'Patient name', value: shown.patient_name },
              { label: 'Patient ID', mark: 'ID', value: shown.patient_code },
              { label: 'Admission number', mark: '#', value: shown.admission_number },
              {
                label: 'Admission date & time',
                value: dateTime(shown.admitted_at ?? shown.admission_date),
              },
              { label: 'Admission type', value: shown.admission_type },
              { label: 'Admission reason', value: shown.admission_reason },
              { label: 'Attending doctor', mark: 'Dr', value: shown.attending_doctor_name },
              {
                label: 'Assigned nurse',
                mark: 'Nu',
                value: shown.assigned_nurse?.name,
                sub: shown.assigned_nurse?.role ?? undefined,
                empty: 'Not assigned yet',
              },
              { label: 'Department', value: shown.department },
              { label: 'Hospital / branch', value: hospitalText(shown) },
            ]}
          />
          <ProfileSection
            title="Bed"
            rows={[
              { label: 'Ward', value: shown.ward_name, empty: 'Not allocated yet' },
              { label: 'Room', value: roomText(shown), empty: 'Not allocated yet' },
              {
                label: shown.status === 'Discharged' ? 'Last bed' : 'Current bed',
                value: bedText(shown),
              },
              { label: 'Length of stay', value: stayLength(shown) },
            ]}
          />
          {(shown.discharge.planned_date ??
            shown.discharge.discharged_at ??
            shown.discharge.reason) && (
            <ProfileSection
              title="Discharge"
              rows={[
                ...(shown.discharge.planned_date && shown.status !== 'Discharged'
                  ? [{ label: 'Expected discharge', value: dateTime(shown.discharge.planned_date) }]
                  : []),
                ...(shown.discharge.discharged_at
                  ? [{ label: 'Discharge date', value: dateTime(shown.discharge.discharged_at) }]
                  : []),
                ...(shown.discharge.reason
                  ? [{ label: 'Discharge reason', value: shown.discharge.reason }]
                  : []),
              ]}
            />
          )}
          {shown.transfers.length > 0 && (
            <ProfileSection title="Bed transfers">
              <TransferList a={shown} />
            </ProfileSection>
          )}
        </ProfileDrawer>
      )}
    </>
  );
}
