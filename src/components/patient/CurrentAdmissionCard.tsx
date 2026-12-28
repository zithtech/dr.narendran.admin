import { BedDouble, Building2, DoorOpen, Eye, Stethoscope, UserCheck } from 'lucide-react';

import type { PatientAdmission } from '../../api/patientPortalApi';
import { Badge } from '../ui/primitives';

/** Whole days since admission, for an admitted patient; null while waiting for a bed. */
export function admissionDays(a: PatientAdmission): number | null {
  if (a.status === 'Requested') return null;
  const start = new Date(a.admitted_at ?? a.admission_date).getTime();
  return Math.max(0, Math.floor((Date.now() - start) / 86_400_000));
}

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/**
 * The patient's current hospital stay: a header with the main facts, the ward, room, bed
 * and nurse in four tiles, and the doctor below. The dashboard and My Admission share it.
 */
export function CurrentAdmissionCard({
  admission: a,
  stale = false,
  onView,
}: {
  admission: PatientAdmission;
  /** The last refresh failed, so the stay may have changed since. */
  stale?: boolean;
  onView: () => void;
}) {
  const days = admissionDays(a);
  const waiting = a.status === 'Requested';
  const discharging = a.status === 'DischargeRequested';
  const amber = waiting || discharging;
  const facts: {
    label: string;
    value: string | null;
    sub?: string | null;
    icon: typeof BedDouble;
  }[] = [
    { label: 'Ward', value: a.ward_name, icon: Building2 },
    { label: 'Room', value: a.room, sub: a.room_type, icon: DoorOpen },
    { label: 'Bed', value: a.bed, sub: a.bed_type, icon: BedDouble },
    {
      label: 'Assigned nurse',
      value: a.assigned_nurse?.name ?? null,
      sub: a.assigned_nurse ? a.assigned_nurse.role : 'Not assigned yet',
      icon: UserCheck,
    },
  ];
  return (
    <section
      aria-label="Current admission"
      className={`overflow-hidden rounded-lg border bg-white shadow-2xs ${
        amber ? 'border-amber-300' : 'border-teal-300'
      }`}
    >
      <div
        className={`flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between ${
          amber ? 'bg-amber-50' : 'bg-teal-50'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white ${
              amber ? 'bg-amber-500' : 'bg-teal-700'
            }`}
          >
            <BedDouble size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-sm font-bold text-slate-900">
                {waiting
                  ? 'Your admission is confirmed, a bed is on its way'
                  : 'You are currently admitted'}
              </h2>
              <Badge tone={amber ? 'amber' : 'green'}>{a.status_label}</Badge>
              {stale && <Badge tone="amber">May be out of date</Badge>}
            </div>
            <p className="m-0 mt-0.5 text-[11.5px] text-slate-600">
              <span className="font-mono font-semibold text-slate-800">{a.admission_number}</span>
              {' · '}
              {[a.hospital_name, a.branch_name].filter(Boolean).join(', ')}
              {waiting ? ' · Planned for ' : ' · Since '}
              {shortDate(a.admitted_at ?? a.admission_date)}
              {days !== null &&
                ` (${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`})`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onView}
          className="ui-btn ui-btn-primary shrink-0 justify-center text-xs"
        >
          <Eye size={13} aria-hidden="true" />
          <span>View Details</span>
        </button>
      </div>

      <dl className="m-0 grid grid-cols-2 gap-2 p-3 lg:grid-cols-4">
        {facts.map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="min-w-0 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5"
          >
            <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <Icon size={12} aria-hidden="true" />
              {label}
            </dt>
            <dd className="m-0 mt-0.5 truncate text-sm font-bold text-slate-900">
              {value ?? (waiting && label !== 'Assigned nurse' ? 'Not allocated yet' : '—')}
            </dd>
            {sub && <dd className="m-0 truncate text-[11px] text-slate-500">{sub}</dd>}
          </div>
        ))}
      </dl>

      {(a.attending_doctor_name ?? amber) && (
        <div className="flex flex-col gap-1.5 px-3 pb-3 text-xs text-slate-600">
          {a.attending_doctor_name && (
            <div className="flex items-center gap-1.5">
              <Stethoscope size={12} className="text-slate-400" aria-hidden="true" />
              Under the care of{' '}
              <span className="font-medium text-slate-800">{a.attending_doctor_name}</span>
              {a.department && <span className="text-slate-500">· {a.department}</span>}
            </div>
          )}
          {waiting && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">
              You are waiting for a bed. The hospital will allocate one and it will show here.
            </div>
          )}
          {discharging && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">
              Discharge scheduled
              {a.discharge.planned_date ? ` for ${shortDate(a.discharge.planned_date)}` : ''}.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
