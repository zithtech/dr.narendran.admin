import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  ClipboardList,
  Eye,
  Hospital,
  LogOut,
  RefreshCw,
  Repeat,
} from 'lucide-react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';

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
  const totalDays = rows.reduce((sum, a) => sum + (stayDays(a) ?? 0), 0);
  const latestTransfer = current?.transfers.at(-1);
  return [
    {
      id: 'current',
      label: 'Current stay',
      value: current ? stayDays(current) : null,
      note: current ? `${current.status_label} · days in hospital` : 'Not admitted now',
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

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === '';
  return (
    <div className="min-w-0">
      <dt className="text-[11px] leading-4 font-medium text-slate-500">{label}</dt>
      <dd className="m-0 text-[13px] leading-5 font-medium break-words text-slate-800">
        {empty ? '—' : children}
      </dd>
    </div>
  );
}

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

/** The facts of one admission, shared by the current-stay panel and the drawer. */
function AdmissionFacts({ a, columns }: { a: PatientAdmission; columns: string }) {
  const length = stayLength(a);
  return (
    <dl className={`m-0 grid gap-x-5 gap-y-2.5 ${columns}`}>
      <Fact label="Patient name">{a.patient_name}</Fact>
      <Fact label="Patient ID">{a.patient_code}</Fact>
      <Fact label="Admission number">
        <span className="font-mono">{a.admission_number}</span>
      </Fact>
      <Fact label="Admission date & time">{dateTime(a.admitted_at ?? a.admission_date)}</Fact>
      <Fact label="Admission type">{a.admission_type}</Fact>
      <Fact label="Admission status">
        <StatusPill label={a.status_label} tone={STATUS_TONE[a.status]} />
      </Fact>
      <Fact label="Attending doctor">{a.attending_doctor_name}</Fact>
      <Fact label="Assigned nurse">{nurseText(a)}</Fact>
      <Fact label="Department">{a.department}</Fact>
      <Fact label="Hospital / branch">{hospitalText(a)}</Fact>
      <Fact label="Ward">{a.ward_name}</Fact>
      <Fact label="Room">{roomText(a)}</Fact>
      <Fact label={a.status === 'Discharged' ? 'Last bed' : 'Current bed'}>{bedText(a)}</Fact>
      {length && <Fact label="Length of stay">{length}</Fact>}
      {a.discharge.planned_date && a.status !== 'Discharged' && (
        <Fact label="Expected discharge">{dateTime(a.discharge.planned_date)}</Fact>
      )}
      {a.discharge.discharged_at && (
        <Fact label="Discharge date">{dateTime(a.discharge.discharged_at)}</Fact>
      )}
      {a.discharge.reason && <Fact label="Discharge reason">{a.discharge.reason}</Fact>}
      <div className="col-span-full">
        <Fact label="Admission reason">{a.admission_reason}</Fact>
      </div>
    </dl>
  );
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

/** The patient's stay now: ward, room and bed first, then every detail of the admission. */
function CurrentAdmission({
  current,
  loaded,
  onOpen,
}: {
  current: Row | null;
  loaded: boolean;
  onOpen: (a: Row) => void;
}) {
  const latest = current?.transfers.at(-1);
  return (
    <section
      aria-label="Current admission"
      className="shrink-0 space-y-2.5 border-b border-slate-100 px-2.5 py-2.5"
    >
      <header className="flex flex-wrap items-center gap-2">
        <BedDouble size={15} className="text-blue-600" aria-hidden="true" />
        <h2 className="m-0 text-[13px] font-semibold text-slate-800">Current admission</h2>
        {current && <StatusPill label={current.status_label} tone={STATUS_TONE[current.status]} />}
        {current && (
          <button
            type="button"
            onClick={() => onOpen(current)}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Eye size={13} aria-hidden="true" /> View details
          </button>
        )}
      </header>

      {!loaded ? (
        <p className="m-0 text-[13px] text-slate-500" aria-busy="true">
          Loading your admission details…
        </p>
      ) : current ? (
        <>
          <ul
            className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-3"
            aria-label="Your bed"
          >
            {[
              { label: 'Ward', value: current.ward_name ?? 'Not allocated yet' },
              { label: 'Room', value: current.room ? `Room ${current.room}` : 'Not allocated yet' },
              { label: 'Bed', value: current.bed ? `Bed ${current.bed}` : 'Not allocated yet' },
            ].map((p) => (
              <li
                key={p.label}
                className="rounded-lg border border-blue-100 bg-blue-50/50 px-3 py-1.5"
              >
                <div className="text-[11px] font-medium text-blue-700">{p.label}</div>
                <div className="truncate text-sm font-bold text-slate-900">{p.value}</div>
              </li>
            ))}
          </ul>
          <StatusNotice a={current} />
          <AdmissionFacts a={current} columns="grid-cols-2 md:grid-cols-4 xl:grid-cols-6" />
          {latest && (
            <p className="m-0 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Repeat size={13} className="text-slate-400" aria-hidden="true" />
              Moved from {placeText(latest.from)} to {placeText(latest.to)} on {dateTime(latest.at)}
              {latest.reason ? ` · ${latest.reason}` : ''}
              {current.transfers.length > 1 && (
                <button
                  type="button"
                  onClick={() => onOpen(current)}
                  className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-blue-700 hover:underline"
                >
                  See all {current.transfers.length} transfers
                </button>
              )}
            </p>
          )}
        </>
      ) : (
        <div className="py-3 text-center">
          <div className="text-[13px] font-semibold text-slate-600">
            You are not admitted at the moment
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            When the hospital admits you, your ward, room and bed will appear here.
          </div>
        </div>
      )}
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
