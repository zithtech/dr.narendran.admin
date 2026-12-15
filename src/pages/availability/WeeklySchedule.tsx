import { App } from 'antd';
import { Check, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';

import {
  type CreateAvailabilityPayload,
  doctorAvailabilityApi,
  type DoctorAvailabilitySlot,
} from '../../api/doctorAvailabilityApi';
import { ConfirmDialog } from '../../components/ui/Modal';
import { cx } from '../../components/ui/primitives';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { titleCase } from '../../lib/format';
import { findAvailabilityConflict } from '../../utils/availabilityConflict';
import { getErrorMessage } from '../../utils/errors';
import {
  branchOf,
  type BranchOption,
  COMMON_SLOT_LENGTHS,
  slotNameOf,
  slotWindowOf,
} from './AvailabilityListParts';
import {
  type DayOfWeek,
  DAYS_OF_WEEK,
  daySummary,
  formatSpan,
  minutesOf,
  slotLengthOf,
  type SlotStatus,
  totalsOf,
} from './availabilityStats';
import { planCopy } from './copyHours';

/** The Weekly Availability tab: the week on the left, the chosen day's hours on the right. */

const NEW = 'new';

interface Draft {
  branch_id: string;
  start_time: string;
  end_time: string;
  slot_length: number;
  /** A typed slot length; it wins over `slot_length` while filled in. */
  custom_length: string;
  status: SlotStatus;
}

const short = (day: DayOfWeek) => titleCase(day).slice(0, 3);
const countOf = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const draftOf = (slot: DoctorAvailabilitySlot): Draft => {
  const length = slotLengthOf(slot);
  return {
    branch_id: slot.branch_id,
    start_time: slot.start_time.slice(0, 5),
    end_time: slot.end_time.slice(0, 5),
    slot_length: length,
    custom_length: COMMON_SLOT_LENGTHS.includes(length) ? '' : String(length),
    status: slot.status,
  };
};

const lengthOf = (d: Draft) => (d.custom_length ? Number(d.custom_length) : d.slot_length);
const isValidLength = (n: number) => Number.isInteger(n) && n >= 5 && n <= 240;

const sameHours = (a: Draft, b: Draft) =>
  a.branch_id === b.branch_id &&
  a.start_time === b.start_time &&
  a.end_time === b.end_time &&
  a.status === b.status &&
  lengthOf(a) === lengthOf(b);

/** "8 hours", "4 hours 30 min", "45 min". */
const spanInWords = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? countOf(hours, 'hour') : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
};

/** A further session starts where the day's last one ends; a free day gets 9 to 5. */
const nextHours = (daySlots: DoctorAvailabilitySlot[]) => {
  const lastEnd = Math.max(0, ...daySlots.map((s) => minutesOf(s.end_time)));
  if (!lastEnd || lastEnd >= 23 * 60) return { start_time: '09:00', end_time: '17:00' };
  const clock = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { start_time: clock(lastEnd), end_time: clock(Math.min(lastEnd + 120, 23 * 60 + 59)) };
};

export function WeeklySchedule({
  doctorId,
  slots,
  allSlots,
  branches,
  defaultBranchId,
  defaultSlotLength,
  blocked,
  loading,
  canCreate,
  canUpdate,
  canDelete,
  refresh,
  leave,
  onDirtyChange,
  onShowBlocks,
  onApplyLength,
  applyingLength,
}: {
  doctorId: string;
  /** The doctor's sessions in week order, each listed once. */
  slots: DoctorAvailabilitySlot[];
  /** Every stored session, for the clash checks. */
  allSlots: DoctorAvailabilitySlot[];
  branches: BranchOption[];
  defaultBranchId: string;
  defaultSlotLength: number;
  blocked: { today: number; upcoming: number };
  loading: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  refresh: () => Promise<void>;
  /** Runs an action that closes the editor, after asking when there are unsaved changes. */
  leave: (action: () => void) => void;
  onDirtyChange: (dirty: boolean) => void;
  onShowBlocks: () => void;
  onApplyLength: (minutes: number) => void;
  applyingLength: boolean;
}) {
  const { message } = App.useApp();
  const [chosenDay, setChosenDay] = useState<DayOfWeek | null>(null);
  /** The session being edited, NEW for one not saved yet, null for the day's first. */
  const [chosenId, setChosenId] = useState<string | null>(null);
  /** Edited values; null while they are the stored ones. */
  const [draft, setDraft] = useState<Draft | null>(null);
  const [copyDays, setCopyDays] = useState<DayOfWeek[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<DoctorAvailabilitySlot | null>(null);

  const day = chosenDay ?? slots[0]?.day_of_week ?? 'MONDAY';
  const daySlots = slots.filter((s) => s.day_of_week === day);
  const adding = chosenId === NEW;
  const slot = adding ? null : (daySlots.find((s) => s.id === chosenId) ?? daySlots[0] ?? null);

  const initial: Draft = slot
    ? draftOf(slot)
    : {
        branch_id: defaultBranchId,
        ...nextHours(daySlots),
        slot_length: defaultSlotLength,
        custom_length: COMMON_SLOT_LENGTHS.includes(defaultSlotLength)
          ? ''
          : String(defaultSlotLength),
        status: 'ACTIVE',
      };
  const values = draft ?? initial;
  const hoursChanged = draft !== null && !sameHours(draft, initial);
  const dirty = hoursChanged || copyDays.length > 0;
  const editable = slot ? canUpdate : canCreate;

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const reset = (id: string | null) => {
    setChosenId(id);
    setDraft(null);
    setCopyDays([]);
  };
  const change = (patch: Partial<Draft>) => setDraft({ ...values, ...patch });

  const minutes = minutesOf(values.end_time) - minutesOf(values.start_time);
  const length = lengthOf(values);
  const timesSet = Boolean(values.start_time && values.end_time);
  const problem =
    !timesSet || minutes <= 0
      ? 'End time must be later than start time.'
      : !isValidLength(length)
        ? 'Slot length must be between 5 and 240 minutes.'
        : '';
  const appointments = problem ? 0 : Math.floor(minutes / length);

  const planFor = (target: DayOfWeek) =>
    planCopy(allSlots, { day, slotId: slot?.id ?? null }, values, target);
  const copyTargets = DAYS_OF_WEEK.filter((d) => d !== day).map((target) => {
    const plan = planFor(target);
    const refusal =
      plan.kind === 'blocked'
        ? plan.reason
        : plan.kind === 'add' && !canCreate
          ? 'You cannot add hours to this day.'
          : plan.kind === 'replace' && !canUpdate
            ? 'You cannot change the hours of this day.'
            : '';
    return { target, plan, refusal };
  });
  const ticked = copyTargets.filter((t) => copyDays.includes(t.target));
  const daysWith = (kind: 'add' | 'replace') =>
    ticked
      .filter((t) => t.plan.kind === kind)
      .map((t) => short(t.target))
      .join(', ');
  const clashing = problem
    ? ''
    : copyTargets
        .filter((t) => t.plan.kind === 'blocked')
        .map((t) => short(t.target))
        .join(', ');
  const copyNote = [
    daysWith('replace') && `Replaces the current hours on ${daysWith('replace')}.`,
    daysWith('add') && `Adds hours on ${daysWith('add')}.`,
    clashing && `Clashes with the current hours on ${clashing}.`,
  ]
    .filter(Boolean)
    .join(' ');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editable || saving) return;
    const fail = (text: string) => {
      void message.error(text);
    };
    if (!values.branch_id) return fail('Please select a hospital branch / clinic');
    if (problem) return fail(problem);

    // The server checks this again; here it stops the save before any day is written.
    const conflict = findAvailabilityConflict(
      allSlots,
      { ...values, day_of_week: day },
      slot?.id ?? null,
    );
    if (conflict) return fail(conflict);
    const refused = ticked.find((t) => t.refusal);
    if (refused) return fail(`${titleCase(refused.target)}: ${refused.refusal}`);

    const payloadFor = (d: DayOfWeek): CreateAvailabilityPayload => ({
      doctor_id: doctorId,
      branch_id: values.branch_id,
      day_of_week: d,
      start_time: `${values.start_time}:00`,
      end_time: `${values.end_time}:00`,
      slot_length: length,
      status: values.status,
    });

    const saved: DayOfWeek[] = [];
    let savedId = slot?.id ?? null;
    setSaving(true);
    try {
      if (!slot) {
        const created = await doctorAvailabilityApi.create(payloadFor(day));
        savedId = created?.id ?? null;
        saved.push(day);
      } else if (hoursChanged) {
        await doctorAvailabilityApi.update(slot.id, payloadFor(day));
        saved.push(day);
      }
      for (const { target, plan } of ticked) {
        if (plan.kind === 'replace') {
          await doctorAvailabilityApi.update(plan.slot.id, payloadFor(target));
        } else {
          await doctorAvailabilityApi.create(payloadFor(target));
        }
        saved.push(target);
      }
      void message.success(`Saved the hours of ${saved.map(titleCase).join(', ')}.`);
      await refresh();
      reset(savedId);
    } catch (err: unknown) {
      const reason = getErrorMessage(err, 'Failed to save availability');
      if (saved.length === 0) {
        fail(reason);
        return;
      }
      fail(`Saved ${saved.map(titleCase).join(', ')} only. ${reason}`);
      await refresh();
      // Leave only the unsaved days ticked, so a retry does not repeat the saved ones.
      if (saved.includes(day)) {
        setChosenId(savedId);
        setDraft(null);
      }
      setCopyDays(copyDays.filter((d) => !saved.includes(d)));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await doctorAvailabilityApi.delete(deleting.id);
      void message.success(`Deleted ${slotNameOf(deleting)}.`);
      setDeleting(null);
      await refresh();
      reset(null);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to delete the consultation hours'));
      setDeleting(null);
    }
  };

  const week = totalsOf(slots);
  const figure = (text: string) => (loading ? '…' : text);
  const branchOptions = branches.map((b) => ({ value: b.id, label: b.name }));
  if (slot && !branchOptions.some((b) => b.value === slot.branch_id)) {
    branchOptions.push({ value: slot.branch_id, label: branchOf(slot) });
  }
  const dayName = titleCase(day);

  return (
    <div className="availability-body">
      <section className="availability-card availability-week" aria-label="Week at a glance">
        <h2 className="availability-week-title">
          Week at a glance <span>· {figure(formatSpan(week.minutes))}</span>
        </h2>
        <ul>
          {DAYS_OF_WEEK.map((d) => {
            const onDay = slots.filter((s) => s.day_of_week === d);
            const works = onDay.some((s) => s.status === 'ACTIVE');
            return (
              <li key={d}>
                <button
                  type="button"
                  className={cx('availability-day', works && 'is-on', d === day && 'is-selected')}
                  aria-pressed={d === day}
                  disabled={saving}
                  onClick={() => {
                    if (d === day) return;
                    leave(() => {
                      setChosenDay(d);
                      reset(null);
                    });
                  }}
                >
                  <span className="availability-day-badge" aria-hidden="true">
                    {short(d)}
                  </span>
                  <span className="availability-day-text">
                    <b>{titleCase(d)}</b>
                    <span>{figure(daySummary(onDay))}</span>
                  </span>
                  <span className="availability-dot" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="availability-main">
        <ul className="availability-stats" aria-label="Availability summary">
          <li className="availability-card">
            <span>Weekly hours</span>
            <b>{figure(formatSpan(week.minutes))}</b>
          </li>
          <li className="availability-card">
            <span>Appointments a week</span>
            <b>{figure(week.bookable.toLocaleString())}</b>
          </li>
          <li>
            <button
              type="button"
              className="availability-card"
              aria-label={`Show upcoming blocks: ${blocked.today} blocked today, ${blocked.upcoming} upcoming`}
              title="Blocked today / upcoming blocks"
              onClick={() => leave(onShowBlocks)}
            >
              <span>Blocked / upcoming</span>
              <b>{figure(`${blocked.today} / ${blocked.upcoming}`)}</b>
            </button>
          </li>
        </ul>

        <section className="availability-card availability-editor" aria-label={`${dayName} hours`}>
          <header className="availability-editor-head">
            <div className="patient-card-head">
              <h3>{dayName}</h3>
              <p>
                {loading
                  ? 'Loading consultation hours…'
                  : adding
                    ? 'New session on this day'
                    : !slot
                      ? 'Day off · no consultation hours'
                      : editable
                        ? 'Edit consultation hours for this day'
                        : 'Consultation hours for this day'}
              </p>
            </div>
            {!loading && (slot !== null || adding) && (
              <button
                type="button"
                role="switch"
                aria-checked={values.status === 'ACTIVE'}
                aria-label="Open for bookings"
                title={
                  editable
                    ? values.status === 'ACTIVE'
                      ? 'Patients can book these hours. Click to pause them.'
                      : 'Patients cannot book these hours. Click to open them.'
                    : undefined
                }
                className={cx('availability-status', values.status === 'ACTIVE' && 'is-on')}
                disabled={!editable || saving}
                onClick={() =>
                  change({ status: values.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' })
                }
              >
                <span className="availability-dot" aria-hidden="true" />
                {values.status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </button>
            )}
          </header>

          {!loading && (daySlots.length > 1 || (adding && daySlots.length > 0)) && (
            <div className="availability-sessions" role="group" aria-label={`${dayName} sessions`}>
              {daySlots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="availability-chip"
                  aria-pressed={s.id === slot?.id}
                  disabled={saving}
                  onClick={() => {
                    if (s.id !== slot?.id) leave(() => reset(s.id));
                  }}
                >
                  {slotWindowOf(s)}
                  {s.status === 'INACTIVE' && ' (inactive)'}
                </button>
              ))}
              {adding && (
                <button type="button" className="availability-chip" aria-pressed>
                  New session
                </button>
              )}
            </div>
          )}

          {!loading && !slot && !adding && canCreate && (
            <div>
              <button
                type="button"
                className="availability-btn is-primary"
                aria-label={`Add hours to ${dayName}`}
                onClick={() => reset(NEW)}
              >
                <Plus size={14} aria-hidden="true" /> Add hours
              </button>
            </div>
          )}

          {!loading && (slot !== null || adding) && (
            <form
              className="availability-form"
              noValidate
              onSubmit={(e) => {
                void save(e);
              }}
            >
              <div className="availability-fields">
                <label>
                  <span className="patient-label">Starts</span>
                  <input
                    type="time"
                    className="ui-input"
                    value={values.start_time}
                    disabled={!editable || saving}
                    onChange={(e) => change({ start_time: e.target.value })}
                  />
                </label>
                <label>
                  <span className="patient-label">Ends</span>
                  <input
                    type="time"
                    className="ui-input"
                    value={values.end_time}
                    disabled={!editable || saving}
                    onChange={(e) => change({ end_time: e.target.value })}
                  />
                </label>
                <div>
                  <span className="patient-label">Branch / clinic</span>
                  <SearchableSelect
                    size="sm"
                    aria-label="Branch / clinic"
                    value={values.branch_id}
                    disabled={!editable || saving}
                    onChange={(branch_id) => change({ branch_id })}
                    placeholder="Select branch"
                    searchPlaceholder="Search branches…"
                    options={branchOptions}
                  />
                </div>
              </div>

              <div role="group" aria-label="Slot length">
                <span className="patient-label">Slot length</span>
                <div className="availability-lengths">
                  {COMMON_SLOT_LENGTHS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="availability-chip is-solid"
                      aria-pressed={!values.custom_length && values.slot_length === n}
                      disabled={!editable || saving}
                      onClick={() => change({ slot_length: n, custom_length: '' })}
                    >
                      {n} min
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={240}
                    className="ui-input availability-custom-length"
                    placeholder="Other"
                    aria-label="Other slot length in minutes"
                    value={values.custom_length}
                    disabled={!editable || saving}
                    onChange={(e) => change({ custom_length: e.target.value })}
                  />
                  {canUpdate &&
                    isValidLength(length) &&
                    allSlots.some((s) => s.id !== slot?.id && slotLengthOf(s) !== length) && (
                      <button
                        type="button"
                        className="availability-link"
                        disabled={saving || applyingLength}
                        onClick={() => onApplyLength(length)}
                      >
                        {applyingLength ? 'Applying…' : `Use ${length} min for every day`}
                      </button>
                    )}
                </div>
              </div>

              <p className={cx('availability-result', problem && 'is-problem')} aria-live="polite">
                {problem || (
                  <>
                    Result: <b>{spanInWords(minutes)}</b> ·{' '}
                    <b>{countOf(appointments, 'appointment')}</b> in this session
                  </>
                )}
              </p>

              {editable && (
                <fieldset className="availability-copy" disabled={saving}>
                  <legend className="patient-label">Copy these hours to</legend>
                  <div>
                    {copyTargets.map(({ target, refusal }) => {
                      const on = copyDays.includes(target);
                      return (
                        <label key={target} title={refusal || undefined}>
                          <input
                            type="checkbox"
                            aria-label={titleCase(target)}
                            checked={on}
                            // A ticked day can always be unticked again.
                            disabled={Boolean(refusal) && !on}
                            onChange={() =>
                              setCopyDays(
                                on ? copyDays.filter((d) => d !== target) : [...copyDays, target],
                              )
                            }
                          />
                          {short(target)}
                        </label>
                      );
                    })}
                  </div>
                  {copyNote && <p>{copyNote}</p>}
                </fieldset>
              )}

              {(editable || canCreate || (slot !== null && canDelete)) && (
                <footer className="availability-actions">
                  {editable && (
                    <button
                      type="submit"
                      className="availability-btn is-primary"
                      disabled={saving || (!adding && !dirty)}
                    >
                      <Check size={14} aria-hidden="true" />
                      {saving ? 'Saving…' : adding ? 'Save session' : 'Save changes'}
                    </button>
                  )}
                  {adding ? (
                    <button
                      type="button"
                      className="availability-btn"
                      disabled={saving}
                      onClick={() => reset(null)}
                    >
                      Cancel
                    </button>
                  ) : (
                    canCreate && (
                      <button
                        type="button"
                        className="availability-btn"
                        disabled={saving}
                        onClick={() => leave(() => reset(NEW))}
                      >
                        <Plus size={14} aria-hidden="true" /> Add another session
                      </button>
                    )
                  )}
                  {slot && canDelete && (
                    <button
                      type="button"
                      className="availability-btn is-danger"
                      aria-label={`Delete ${slotNameOf(slot)}`}
                      disabled={saving}
                      onClick={() => setDeleting(slot)}
                    >
                      <Trash2 size={14} aria-hidden="true" /> Delete
                    </button>
                  )}
                </footer>
              )}
            </form>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete consultation hours"
        message={
          <>
            Delete <b>{deleting ? slotNameOf(deleting) : ''}</b>? Appointments outside the remaining
            hours may be affected.
          </>
        }
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
