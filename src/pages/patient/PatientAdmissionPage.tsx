import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock,
  DoorOpen,
  Eye,
  Hospital,
  Layers,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Repeat,
  Stethoscope,
  UserRound,
  Users,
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

const initialsOf = (name: string) =>
  name
    .replace(/^dr\.?\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** 1. The stay at a glance: status, number, hospital and start, with the main actions. */
function AdmissionHero({ a, onOpen }: { a: Row; onOpen: () => void }) {
  const waiting = a.status === 'Requested';
  const leaving = a.status === 'DischargeRequested';
  const hospital = a.hospital_name ?? a.branch_name;
  return (
    <div
      className={`relative flex flex-col gap-2 overflow-hidden px-4 py-2.5 text-white md:flex-row md:items-center ${
        waiting
          ? 'bg-linear-to-r from-amber-700 via-amber-600 to-amber-500'
          : 'bg-linear-to-r from-teal-900 via-teal-700 to-teal-600'
      }`}
    >
      <span
        className="pointer-events-none absolute -top-24 -right-16 h-60 w-60 rounded-full bg-white/5"
        aria-hidden="true"
      />
      <div className="relative flex min-w-0 items-center gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/25 bg-white/15">
          <BedDouble size={18} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="m-0 truncate text-[15px] leading-tight font-semibold">
            {waiting
              ? 'Your admission is confirmed, a bed is on its way'
              : `You're admitted at ${hospital}`}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-white/90">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full bg-white py-px pr-2 pl-1.5 text-[11px] font-bold ${
                leaving || waiting ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${leaving || waiting ? 'bg-amber-500' : 'bg-emerald-500'}`}
                aria-hidden="true"
              />
              {a.status_label}
            </span>
            <span className="font-mono tracking-wide">{a.admission_number}</span>
            {a.branch_name && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} aria-hidden="true" />
                {a.branch_name.replace(/[.\s]+$/, '')}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={12} aria-hidden="true" />
              {waiting ? 'Planned for ' : 'Since '}
              {dateTime(a.admitted_at ?? a.admission_date)}
            </span>
            {a.admission_type && (
              <span className="inline-flex items-center gap-1">
                <Stethoscope size={12} aria-hidden="true" />
                {a.admission_type}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="relative flex shrink-0 flex-wrap gap-2 md:ml-auto">
        {!waiting && a.transfers.length > 0 && (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/35 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
          >
            <Repeat size={13} aria-hidden="true" />
            Bed transfers ({a.transfers.length})
          </button>
        )}
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-teal-800 shadow-2xs transition-colors hover:bg-teal-50"
        >
          <Eye size={13} aria-hidden="true" />
          View full details
        </button>
      </div>
    </div>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: typeof BedDouble; children: ReactNode }) {
  return (
    <h3 className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] text-slate-500 uppercase">
      <Icon size={13} className="text-teal-700" aria-hidden="true" />
      {children}
    </h3>
  );
}

/** 2. Ward → room → bed, with the patient's own bed highlighted. */
function WhereYouAre({ a }: { a: Row }) {
  const latest = a.transfers.at(-1);
  const steps = [
    { label: 'Ward', icon: Hospital, value: a.ward_name, sub: a.hospital_name },
    {
      label: 'Room',
      icon: DoorOpen,
      value: a.room && `Room ${a.room}`,
      sub: a.room_type && `${a.room_type} room`,
    },
    {
      label: 'Your bed',
      icon: BedDouble,
      value: a.bed && `Bed ${a.bed}`,
      sub: a.bed_type && `${a.bed_type} bed`,
    },
  ];
  return (
    <div className="min-w-0 px-4 py-3">
      <SectionTitle icon={MapPin}>Where you are</SectionTitle>
      <ol className="m-0 grid list-none grid-cols-3 p-0" aria-label="Your bed">
        {steps.map((s, i) => {
          const mine = i === steps.length - 1;
          return (
            <li
              key={s.label}
              className={`relative min-w-0 border px-2.5 py-1.5 ${
                mine
                  ? 'rounded-r-lg border-teal-500 bg-teal-50 ring-1 ring-teal-500 ring-inset'
                  : `border-slate-200 bg-white ${i === 0 ? 'rounded-l-lg' : ''}`
              } ${i > 0 ? '-ml-px' : ''}`}
            >
              <div
                className={`flex items-center gap-1 text-[11px] ${mine ? 'font-semibold text-teal-700' : 'text-slate-500'}`}
              >
                <s.icon size={11} aria-hidden="true" />
                {s.label}
              </div>
              <div className="truncate text-[13.5px] font-bold text-slate-900">
                {s.value ?? (
                  <span className="text-xs font-semibold text-slate-400">Not allocated yet</span>
                )}
              </div>
              {s.sub && <div className="truncate text-[11px] text-slate-500">{s.sub}</div>}
              {!mine && (
                <span
                  className="absolute top-1/2 -right-2.5 z-10 grid h-4 w-4 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-slate-400"
                  aria-hidden="true"
                >
                  <ChevronRight size={10} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {a.floor && (
        <p className="m-0 mt-2 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          <Layers size={11} aria-hidden="true" />
          Floor: {a.floor}
        </p>
      )}
      {latest && (
        <p
          className="m-0 mt-1.5 flex items-center gap-1 truncate text-[11px] text-slate-600"
          title={`Moved from ${placeText(latest.from)} to ${placeText(latest.to)}`}
        >
          <Repeat size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">
            Moved from {placeText(latest.from)} to {placeText(latest.to)} on {dateTime(latest.at)}
            {latest.reason ? ` · ${latest.reason}` : ''}
          </span>
        </p>
      )}
    </div>
  );
}

function PersonRow({
  label,
  name,
  detail,
  tag,
  empty = false,
}: {
  label: string;
  name: string;
  detail: string | null;
  tag: string;
  empty?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 ${
        empty ? 'border-dashed border-slate-300 bg-slate-50' : 'border-slate-200 bg-white'
      }`}
    >
      <div
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${
          empty
            ? 'bg-slate-200 text-slate-500'
            : 'bg-linear-to-br from-teal-600 to-teal-800 text-white'
        }`}
        aria-hidden="true"
      >
        {empty ? <UserRound size={15} /> : initialsOf(name)}
      </div>
      <div className="min-w-0">
        <div className="text-[10.5px] font-bold tracking-wide text-slate-500 uppercase">
          {label}
        </div>
        <div
          className={`truncate text-[13.5px] leading-tight font-bold ${empty ? 'text-slate-500' : 'text-slate-900'}`}
        >
          {name}
        </div>
        {detail && <div className="truncate text-[11px] text-slate-500">{detail}</div>}
      </div>
      <span
        className={`ml-auto shrink-0 rounded-full px-2 py-px text-[10.5px] font-bold ${
          empty ? 'bg-amber-50 text-amber-700' : 'bg-teal-50 text-teal-700'
        }`}
      >
        {tag}
      </span>
    </div>
  );
}

/** 3. The doctor and the nurse looking after the patient. */
function CareTeam({ a }: { a: Row }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <SectionTitle icon={Users}>Your care team</SectionTitle>
      <div className="space-y-2">
        {a.attending_doctor_name ? (
          <PersonRow
            label="Attending doctor"
            name={a.attending_doctor_name}
            detail={a.department}
            tag="Doctor"
          />
        ) : (
          <PersonRow
            label="Attending doctor"
            name="Not assigned yet"
            detail="The hospital will assign a doctor"
            tag="Pending"
            empty
          />
        )}
        {a.assigned_nurse ? (
          <PersonRow
            label="Assigned nurse"
            name={a.assigned_nurse.name}
            detail={a.assigned_nurse.role}
            tag="Nurse"
          />
        ) : (
          <PersonRow
            label="Assigned nurse"
            name="Not assigned yet"
            detail="The ward will assign a nurse to you shortly"
            tag="Pending"
            empty
          />
        )}
      </div>
    </div>
  );
}

/** 4. How long so far, and when the patient is expected to go home. */
function YourStay({ a, now }: { a: Row; now: number }) {
  if (a.status === 'Requested') {
    return (
      <div className="min-w-0 px-4 py-3">
        <SectionTitle icon={Clock}>Your stay</SectionTitle>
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
    <div className="min-w-0 px-4 py-3">
      <SectionTitle icon={Clock}>Your stay</SectionTitle>
      <div className="flex items-baseline gap-1.5">
        <span className="text-xl leading-none font-bold text-slate-900 tabular-nums">
          {so.value}
        </span>
        <span className="text-xs font-semibold text-slate-500">{so.unit}</span>
        <span className="ml-auto text-[11px] text-slate-500">
          Day {Math.floor(Math.max(0, now - start) / DAY) + 1} of your stay
        </span>
      </div>
      <div
        className="relative mt-2.5 h-2 rounded-full bg-slate-100"
        role="progressbar"
        aria-label="Your stay so far"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
        aria-valuetext={
          planned ? `${so.value} ${so.unit}, until the expected discharge` : 'No discharge date yet'
        }
      >
        {progress !== null && (
          <>
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-linear-to-r from-teal-600 to-teal-400"
              style={{ width: percent }}
            />
            <div
              className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-teal-600 bg-white shadow"
              style={{ left: percent }}
            />
          </>
        )}
      </div>
      <div className="mt-1.5 flex justify-between gap-3 text-[11px] text-slate-500">
        <span>
          Admitted <b className="text-slate-800">{shortDateTime(new Date(start).toISOString())}</b>
        </span>
        <span className="text-right">
          Expected{' '}
          <b className="text-slate-800">
            {planned ? shortDateTime(new Date(planned).toISOString()) : 'Not set yet'}
          </b>
        </span>
      </div>
      <GoingHome a={a} planned={planned} now={now} />
    </div>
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
      className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5"
      title={full}
    >
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold tracking-wide text-amber-700 uppercase">
          <Clock size={11} aria-hidden="true" />
          Going home
        </span>
        <span className="text-[13px] font-bold text-slate-900">{title}</span>
      </div>
      <p className="m-0 mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-600">{text}</p>
      {leaving && a.discharge.reason && (
        <p className="m-0 truncate text-[11px] text-slate-600">Reason: {a.discharge.reason}</p>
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
    <div className={full ? 'col-span-2 min-w-0' : 'min-w-0'}>
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd
        className={`m-0 text-[13px] font-semibold text-slate-900 ${full ? 'line-clamp-2 break-words' : 'truncate'}`}
      >
        {children}
      </dd>
    </div>
  );
}

const notRecorded = (text = 'Not recorded') => (
  <span className="font-medium text-slate-400 italic">{text}</span>
);

/** 5. The facts not shown above; empty ones say what they mean. */
function AdmissionDetails({ a }: { a: Row }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <SectionTitle icon={ClipboardList}>Admission details</SectionTitle>
      <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1.5">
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

/** The patient's stay now: a slim banner and one row of four panels, in a single view. */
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
        className="shrink-0 border-b border-slate-100 bg-slate-50/60 px-2.5 py-2.5"
      >
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-center">
          {!loaded ? (
            <p className="m-0 text-[13px] text-slate-500" aria-busy="true">
              Loading your admission details…
            </p>
          ) : (
            <>
              <BedDouble size={22} className="mx-auto text-slate-300" aria-hidden="true" />
              <div className="mt-1 text-[13px] font-semibold text-slate-600">
                You are not admitted at the moment
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                When the hospital admits you, your ward, room, bed and care team will appear here.
              </div>
            </>
          )}
        </div>
      </section>
    );
  }
  return (
    <section
      aria-label="Current admission"
      className="shrink-0 border-b border-slate-200 bg-slate-50/60 px-2.5 py-2.5"
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <AdmissionHero a={current} onOpen={() => onOpen(current)} />
        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1.1fr_1.15fr] xl:divide-x xl:divide-y-0">
          <WhereYouAre a={current} />
          <CareTeam a={current} />
          <YourStay a={current} now={now} />
          <AdmissionDetails a={current} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 bg-slate-50/60 px-4 py-1.5 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Lock size={11} aria-hidden="true" />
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
