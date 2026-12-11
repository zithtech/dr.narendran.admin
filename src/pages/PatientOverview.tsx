import { type ReactNode, useEffect, useState } from 'react';

import type { Patient } from '../components/PatientModal';
import { headerButtonClass } from '../components/ui/PageHeader';
import type { TimelineEvent } from '../features/timelines/types/patientTimelines';
import { formatDate, timeAgo } from '../lib/format';
import { copyText } from '../utils/copyText';

type LinkedTab = 'appointments' | 'prescriptions' | 'documents' | 'timeline';

export interface OverviewAppointment {
  status?: string | null;
  scheduled_start?: string | null;
  doctor_name?: string | null;
  doctorName?: string | null;
}

/** The soonest appointment still to come and the latest one whose date has passed. */
export function splitVisits(appointments: OverviewAppointment[], now = Date.now()) {
  const dated = appointments
    .filter((a) => String(a.status ?? '').toLowerCase() !== 'cancelled')
    .map((a) => ({ ...a, time: a.scheduled_start ? new Date(a.scheduled_start).getTime() : NaN }))
    .filter((a) => !Number.isNaN(a.time))
    .sort((a, b) => a.time - b.time);
  return {
    next: dated.find((a) => a.time >= now && String(a.status).toLowerCase() !== 'completed'),
    last: dated.filter((a) => a.time < now).at(-1),
  };
}

/** First value that is not empty; the API sends both null and '' for "not set". */
function firstText(...values: (string | null | undefined)[]): string | undefined {
  return values.find((v): v is string => Boolean(v));
}

/** Newest of a list of dates, or undefined when none of them is usable. */
function latest(dates: (string | null | undefined)[]): string | undefined {
  return dates
    .filter((d): d is string => Boolean(d) && !Number.isNaN(new Date(d!).getTime()))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
}

interface EmergencyContact {
  name?: string;
  phone?: string;
  relation?: string;
}

function addressOf(patient: Patient): string | undefined {
  return firstText(
    [patient.address_line_1, patient.address_line_2, patient.city, patient.state, patient.pincode]
      .filter(Boolean)
      .join(', '),
    patient.address,
  );
}

/** Where the edit form asks for each detail: "#id", after "?step=" when it is in another step. */
const EDIT_TARGETS = {
  'Date of birth': '#patient-dob',
  Gender: '#patient-gender',
  'Blood group': '#patient-blood',
  Height: '?step=history#cmi-height',
  Weight: '?step=history#cmi-weight',
  Phone: '#patient-phone',
  Email: '#patient-email',
  Address: '#patient-address-line-1',
  'Emergency contact': '#emergency-name',
  'Marital status': '#patient-marital',
  Occupation: '#patient-occupation',
} as const;

/** How much of the record is filled in, and what is still missing. */
function recordCompleteness(patient: Patient, contacts: EmergencyContact[]) {
  const present: Record<keyof typeof EDIT_TARGETS, boolean> = {
    'Date of birth': Boolean(patient.date_of_birth),
    Gender: Boolean(patient.gender),
    'Blood group': Boolean(patient.blood_group),
    Height: Boolean(patient.height_cm),
    Weight: Boolean(patient.weight_kg),
    Phone: Boolean(patient.phone),
    Email: Boolean(patient.email),
    Address: Boolean(addressOf(patient)),
    'Emergency contact': contacts.length > 0,
    'Marital status': Boolean(patient.marital_status),
    Occupation: Boolean(patient.occupation),
  };
  const labels = Object.keys(present) as (keyof typeof EDIT_TARGETS)[];
  const missing = labels.filter((label) => !present[label]);
  return { total: labels.length, filled: labels.length - missing.length, missing };
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="patient-card-block">
      <div className="patient-card-block-header">
        <div>
          <h2 className="patient-card-block-title">{title}</h2>
          {subtitle && <p className="patient-card-block-subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A grey box with a small label above its value. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="patient-info-item">
      <dt className="patient-info-label">{label}</dt>
      <dd className="patient-info-val">{children}</dd>
    </div>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<'Copied' | 'Not copied' | null>(null);
  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(null), 1800);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <button
      type="button"
      className={headerButtonClass.secondary}
      title={label}
      onClick={() => {
        void copyText(text).then((copied) => setResult(copied ? 'Copied' : 'Not copied'));
      }}
    >
      <span aria-live="polite">{result ?? 'Copy'}</span>
    </button>
  );
}

interface PatientTilesProps {
  appointments: OverviewAppointment[];
  prescriptions: { prescription_date?: string | null }[];
  documents: {
    createdAt?: string | null;
    created_at?: string | null;
    reportDate?: string | null;
  }[];
  events: TimelineEvent[];
  eventsTotal: number;
  /** True until that list has loaded, so a zero is never shown too early. */
  loading: Record<LinkedTab, boolean>;
  onOpenTab: (tab: LinkedTab) => void;
}

/** Four figures at the end of the profile card; each opens the tab it counts. */
export function PatientTiles({
  appointments,
  prescriptions,
  documents,
  events,
  eventsTotal,
  loading,
  onOpenTab,
}: PatientTilesProps) {
  const { next, last } = splitVisits(appointments);
  const visit = next ?? last;
  const visitDoctor = firstText(visit?.doctor_name, visit?.doctorName);
  const latestRx = latest(prescriptions.map((rx) => rx.prescription_date));
  const latestEvent = latest(events.map((e) => e.occurred_at));
  const latestDoc = latest(documents.map((d) => d.createdAt ?? d.created_at ?? d.reportDate));

  const tiles: { tab: LinkedTab; label: string; value: string; note: string }[] = [
    {
      tab: 'appointments',
      label: next ? 'Next appointment' : 'Last appointment',
      value: visit
        ? formatDate(visit.scheduled_start)
        : appointments.length > 0
          ? 'None active'
          : 'None yet',
      note: visit
        ? visitDoctor
          ? `With ${visitDoctor}`
          : 'Doctor not recorded'
        : appointments.length > 0
          ? 'Earlier ones were cancelled'
          : 'Nothing booked',
    },
    {
      tab: 'prescriptions',
      label: 'Prescriptions',
      value: String(prescriptions.length),
      note: latestRx ? `Latest ${formatDate(latestRx)}` : 'None issued yet',
    },
    {
      tab: 'documents',
      label: 'Documents',
      value: String(documents.length),
      note: latestDoc ? `Latest ${formatDate(latestDoc)}` : 'None uploaded yet',
    },
    {
      tab: 'timeline',
      label: 'Timeline events',
      value: String(eventsTotal),
      note: latestEvent ? `Latest ${formatDate(latestEvent)}` : 'Nothing recorded yet',
    },
  ];

  return (
    <div className="patient-tiles">
      {tiles.map(({ tab, label, value, note }) => (
        <button key={tab} type="button" className="patient-tile" onClick={() => onOpenTab(tab)}>
          <span className="patient-tile-label">{label}</span>
          <span className="patient-tile-value">{loading[tab] ? '…' : value}</span>
          <span className="patient-tile-note">{loading[tab] ? 'Loading' : note}</span>
        </button>
      ))}
    </div>
  );
}

interface PatientOverviewProps {
  patient: Patient;
  contacts: EmergencyContact[];
  events: TimelineEvent[];
  loadingEvents: boolean;
  onOpenTimeline: () => void;
  /** Opens the edit form at a field (see EDIT_TARGETS). Left out when not allowed. */
  onEdit?: ((target: string) => void) | undefined;
}

export function PatientOverview({
  patient,
  contacts,
  events,
  loadingEvents,
  onOpenTimeline,
  onEdit,
}: PatientOverviewProps) {
  const editButton = (text: string, target: string) =>
    onEdit && (
      <button type="button" className={headerButtonClass.secondary} onClick={() => onEdit(target)}>
        {text}
      </button>
    );

  const address = addressOf(patient);
  const { total, filled, missing } = recordCompleteness(patient, contacts);
  const firstMissing = missing[0];
  const created = formatDate(patient.created_at);
  const createdAgo = timeAgo(patient.created_at);

  return (
    <div className="patient-overview">
      <div className="patient-columns">
        <div>
          <Panel
            title="Hospital & Facility Assignment"
            subtitle="Primary clinical network and health center"
            action={editButton(patient.hospital_name ? 'Reassign' : 'Assign', '#patient-hospital')}
          >
            <dl className="patient-fields">
              <Field label="Assigned Hospital">
                {firstText(patient.hospital_name, 'Not assigned')}
              </Field>
              <Field label="Hospital Branch">
                {firstText(patient.branch_name, 'No specific branch')}
              </Field>
            </dl>
          </Panel>

          <Panel
            title="Residential & Mailing Address"
            subtitle="Primary physical location recorded for patient"
            action={
              address ? (
                <CopyButton text={address} label="Copy address" />
              ) : (
                editButton('Add address', EDIT_TARGETS.Address)
              )
            }
          >
            <dl className="patient-fields">
              <Field label="Address">{address ?? 'No address recorded'}</Field>
            </dl>
          </Panel>

          <Panel
            title={`Emergency Contacts (${contacts.length})`}
            subtitle="Family members, caretakers, or designated guardians"
          >
            {contacts.length === 0 ? (
              <div className="patient-empty-box">
                <p>No emergency contacts recorded on file.</p>
                {onEdit && (
                  <button
                    type="button"
                    className={`${headerButtonClass.primary} w-auto!`}
                    onClick={() => onEdit(EDIT_TARGETS['Emergency contact'])}
                  >
                    + Add emergency contact
                  </button>
                )}
              </div>
            ) : (
              <dl className="patient-fields">
                {contacts.map((c, i) => (
                  <Field key={`${c.name ?? ''}-${i}`} label={c.relation ?? 'Contact'}>
                    {c.name ?? 'Name not recorded'}
                    {c.phone ? (
                      <a href={`tel:${c.phone}`} className="patient-record-link block">
                        {c.phone}
                      </a>
                    ) : (
                      <span className="patient-muted block">No phone recorded</span>
                    )}
                  </Field>
                ))}
              </dl>
            )}
          </Panel>

          <Panel
            title="System Record & Account Access"
            subtitle="Portal login credentials and registration audit logs"
            action={
              !patient.user_account_id && editButton('Link portal account', '#patient-user-account')
            }
          >
            <dl className="patient-fields">
              <Field label="Patient Portal Account">
                {patient.user_account_id ? (
                  <span className="text-green-700">Linked User</span>
                ) : (
                  'No portal user linked'
                )}
              </Field>
              {/* timeAgo falls back to the plain date for older records; do not print it twice. */}
              <Field label="Created At">
                {createdAgo === created ? created : `${created} (${createdAgo})`}
              </Field>
              <Field label="Last Modified">
                {patient.updated_at ? timeAgo(patient.updated_at) : 'Never updated'}
              </Field>
            </dl>
          </Panel>
        </div>

        <div>
          <Panel
            title="Profile completeness"
            subtitle={
              missing.length === 0
                ? 'All details added'
                : `${missing.length} ${missing.length === 1 ? 'field' : 'fields'} missing`
            }
          >
            <div
              className={missing.length > 0 ? 'patient-progress is-missing' : 'patient-progress'}
              role="progressbar"
              aria-label="Profile completeness"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={filled}
              aria-valuetext={`${filled} of ${total} details added`}
            >
              <span style={{ width: `${(filled / total) * 100}%` }} />
            </div>
            {missing.length > 0 && (
              <p className="patient-card-block-subtitle">Missing: {missing.join(', ')}</p>
            )}
            {firstMissing && editButton('Complete profile', EDIT_TARGETS[firstMissing])}
          </Panel>

          <Panel
            title="Recent activity"
            action={
              events.length > 0 && (
                <button type="button" className="patient-text-btn" onClick={onOpenTimeline}>
                  View all
                </button>
              )
            }
          >
            {events.length === 0 ? (
              <p className="patient-muted">{loadingEvents ? 'Loading…' : 'No activity yet.'}</p>
            ) : (
              <ol className="patient-activity">
                {events.slice(0, 4).map((event) => (
                  <li key={event.id}>
                    <strong>{event.title}</strong>
                    <span title={event.summary ?? undefined}>
                      {event.summary && `${event.summary} · `}
                      <time dateTime={event.occurred_at}>{formatDate(event.occurred_at)}</time>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
