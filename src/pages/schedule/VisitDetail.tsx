import { Dropdown, type MenuProps } from 'antd';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { Link } from 'react-router';

import { cx } from '../../components/ui/primitives';
import { splitPatientName } from '../../lib/appointmentPatient';
import { initials } from '../../lib/format';
import { isOpenVisit, remarksOf, visitStage } from '../../lib/schedule';
import { StagePill } from './VisitList';
import type { ScheduleVisit } from './visits';

export type VisitAction = 'check_in' | 'start_consultation' | 'undo';
export type NoteState = 'saving' | 'saved' | 'failed' | null;

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** The right-hand side of Today's Schedule: one appointment with everything staff do with it. */
export function VisitDetail({
  visit: a,
  isVisitDay,
  isUpcomingDay,
  canUpdate,
  canCancel,
  canOpenRecord,
  busy,
  note,
  noteState,
  prescriptionItems,
  onBack,
  onAction,
  onComplete,
  onReschedule,
  onCancel,
  onNoteChange,
  onNoteLeave,
}: {
  visit: ScheduleVisit;
  /** The visit is today: patients can only be checked in on the day itself. */
  isVisitDay: boolean;
  isUpcomingDay: boolean;
  canUpdate: boolean;
  canCancel: boolean;
  canOpenRecord: boolean;
  /** An action is being saved. */
  busy: boolean;
  note: string;
  noteState: NoteState;
  prescriptionItems: NonNullable<MenuProps['items']>;
  /** Back to the list, on screens that show one at a time. */
  onBack?: (() => void) | undefined;
  onAction: (action: VisitAction) => void;
  onComplete: () => void;
  onReschedule: () => void;
  onCancel: () => void;
  onNoteChange: (note: string) => void;
  onNoteLeave: () => void;
}) {
  const { name, code } = splitPatientName(a.patientName);
  const stage = visitStage(a);
  const open = isOpenVisit(a.status);
  const inConsultation = stage === 'in_consultation';

  // The next step is the filled button.
  const steps =
    !open || !canUpdate || isUpcomingDay
      ? []
      : !isVisitDay || inConsultation
        ? [{ label: 'Complete visit', onClick: onComplete }]
        : [
            ...(stage === 'checked_in'
              ? []
              : [{ label: 'Check in', onClick: () => onAction('check_in') }]),
            { label: 'Start consultation', onClick: () => onAction('start_consultation') },
          ];

  const facts = [
    { label: 'Time & token', value: `${a.time} · Token ${a.tokenNumber}` },
    { label: 'Doctor', value: a.doctorName },
    { label: 'Branch', value: [a.branchName, a.hospitalName].find(Boolean) ?? 'Not set' },
    { label: 'Mobile', value: a.patientPhone || 'No mobile number' },
    { label: 'Email', value: a.patientEmail ?? 'No email' },
    { label: 'Purpose', value: a.purpose || 'General Consultation' },
    ...remarksOf(a).map((r) => ({ label: r.label, value: r.text })),
  ];

  const completed = a.status === 'completed';
  const started = Boolean(a.consultationStartedAt);
  const track = [
    { label: 'Booked', done: true, at: undefined },
    {
      label: 'Checked in',
      done: Boolean(a.checkedInAt) || started || completed,
      at: a.checkedInAt,
    },
    { label: 'In consultation', done: started || completed, at: a.consultationStartedAt },
    { label: 'Completed', done: completed, at: undefined },
  ];
  const noteId = `staff-note-${a.id}`;

  return (
    <section className="schedule-card schedule-detail" aria-label={`Appointment of ${name}`}>
      {onBack && (
        <button type="button" className="schedule-back" onClick={onBack}>
          <ArrowLeft size={14} aria-hidden="true" />
          All appointments
        </button>
      )}

      <header className="schedule-detail-head">
        <span className="schedule-avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 title={name}>{name}</h2>
          <p>
            {code}
            {code && canOpenRecord && a.patientRecordId && ' · '}
            {canOpenRecord && a.patientRecordId && (
              <Link to={`/patients/${a.patientRecordId}`}>Open patient record</Link>
            )}
          </p>
        </div>
        <StagePill stage={stage} />
      </header>

      <div className="schedule-actions" role="group" aria-label="Appointment actions">
        {steps.map((step, i) => (
          <button
            key={step.label}
            type="button"
            className={cx('schedule-btn', i === 0 && 'is-primary')}
            onClick={step.onClick}
            disabled={busy}
          >
            {step.label}
          </button>
        ))}
        {open && canUpdate && (
          <button type="button" className="schedule-btn" onClick={onReschedule} disabled={busy}>
            Reschedule
          </button>
        )}
        {prescriptionItems.length > 0 && (
          <Dropdown menu={{ items: prescriptionItems }} trigger={['click']}>
            <button type="button" className="schedule-btn">
              Prescription
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          </Dropdown>
        )}
        {open && canCancel && (
          <button
            type="button"
            className="schedule-btn is-danger"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel appointment
          </button>
        )}
      </div>

      <dl className="schedule-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>

      <div className="schedule-notes">
        <div className="schedule-notes-head">
          <label htmlFor={noteId}>Notes</label>
          <span role="status" className={cx(noteState === 'failed' && 'is-failed')}>
            {noteState === 'saving'
              ? 'Saving…'
              : noteState === 'saved'
                ? 'Saved'
                : noteState === 'failed'
                  ? 'Not saved'
                  : 'Staff only · the patient does not see this'}
          </span>
        </div>
        <textarea
          id={noteId}
          rows={3}
          maxLength={1000}
          value={note}
          readOnly={!canUpdate}
          placeholder={canUpdate ? 'Add a note for this visit…' : 'No note for this visit'}
          onChange={(e) => onNoteChange(e.target.value)}
          onBlur={onNoteLeave}
        />
      </div>

      {a.status !== 'cancelled' && a.status !== 'no_show' && (
        <div className="schedule-track">
          <ol aria-label="Progress of the visit">
            {track.map((step) => (
              <li key={step.label} className={cx(step.done && 'is-done')}>
                <span className="schedule-track-dot" aria-hidden="true" />
                <span>
                  {step.label}
                  {step.at && <small> {clock(step.at)}</small>}
                  {step.done && <span className="sr-only"> (done)</span>}
                </span>
              </li>
            ))}
          </ol>
          {open && canUpdate && isVisitDay && stage !== a.status && (
            <button
              type="button"
              className="schedule-undo"
              onClick={() => onAction('undo')}
              disabled={busy}
            >
              Undo {inConsultation ? 'start' : 'check-in'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
