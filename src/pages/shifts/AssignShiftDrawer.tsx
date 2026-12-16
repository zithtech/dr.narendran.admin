import { App, Select } from 'antd';
import axios from 'axios';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Coffee,
  IdCard,
  ListChecks,
  Loader2,
  Plus,
  Repeat,
  SearchCheck,
  StickyNote,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../components/ui/FormDrawerParts';
import { Modal } from '../../components/ui/Modal';
import { cx } from '../../components/ui/primitives';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../components/ui/SearchableSelect';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import {
  ASSIGNMENT_TYPE_LABEL,
  ASSIGNMENT_TYPES,
  type AssignmentConflict,
  type AssignmentResult,
  type AssignmentType,
  type DirectoryUser,
  type Shift,
  type ShiftMeta,
  shiftWindow,
  WEEKDAYS,
} from './shiftTypes';
import { Segment } from './shiftUi';

/** A shift id, or OFF for a weekly off. '' = not chosen. */
const OFF = '__OFF__';
type Slot = string;

export interface AssignPreset {
  type?: AssignmentType;
  userIds?: string[];
  date?: string;
  shiftId?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  meta: ShiftMeta | null;
  shifts: Shift[];
  people: DirectoryUser[];
  preset?: AssignPreset | null;
}

const slotBody = (slot: Slot) =>
  slot === OFF ? { weekOff: true, shiftId: null } : { shiftId: slot || null, weekOff: false };

const TYPE_HELP: Record<AssignmentType, string> = {
  DAILY: 'One specific date. Overrides every other kind of assignment on that day.',
  EXCEPTION: 'A one-off approved change for a single date.',
  WEEKLY: 'A shift (or weekly off) per weekday, repeating every week.',
  MONTHLY: 'A whole month, or chosen dates within a month.',
  DATE_RANGE: 'The same shift every day between two dates (end date optional).',
  ROTATIONAL: 'A repeating cycle, e.g. 2 days Morning → 2 Evening → 2 Night → 1 off.',
};

/** The field a problem belongs to, so that its message shows there. */
interface Problem {
  field: 'people' | 'roles' | 'roster' | 'shift' | 'plan' | 'effectiveTo';
  text: string;
}

/** A problem of a whole list (weekdays, dates, rotation steps, people) rather than of one input. */
function ListError({ children }: { children?: string | undefined }) {
  if (!children) return null;
  return (
    <div className="ui-form-error" role="alert">
      <AlertCircle size={12} aria-hidden="true" />
      {children}
    </div>
  );
}

const rowBtn =
  'ui-tap inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer';
const addBtn =
  'ui-tap inline-flex h-8 items-center gap-1.5 self-start rounded-lg border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer';

export default function AssignShiftDrawer({
  open,
  onClose,
  onSaved,
  meta,
  shifts,
  people,
  preset,
}: Props) {
  const { message } = App.useApp();
  const today = meta?.today ?? new Date().toISOString().slice(0, 10);

  const [type, setType] = useState<AssignmentType>('DAILY');
  const [targetMode, setTargetMode] = useState<'users' | 'roles'>('users');
  const [userIds, setUserIds] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [branchId, setBranchId] = useState<string>('');
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState<Slot>('');
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [effectiveTo, setEffectiveTo] = useState('');
  const [weekdays, setWeekdays] = useState<Slot[]>(Array<Slot>(7).fill(''));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [wholeMonth, setWholeMonth] = useState(true);
  const [entries, setEntries] = useState<{ date: string; slot: Slot }[]>([]);
  const [rotation, setRotation] = useState<{ days: number; slot: Slot }[]>([]);
  /** People of the selection left out of this assignment (unticked in the list). */
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  /** A person's own shift; falls back to the shared one when unset. */
  const [personSlots, setPersonSlots] = useState<Record<string, Slot>>({});
  const [notes, setNotes] = useState('');
  /** Conflicts found for exactly the assignment in `key`, and whether replacing them was confirmed. */
  const [review, setReview] = useState<{
    key: string;
    conflicts: AssignmentConflict[];
    replace: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'check' | 'save' | null>(null);
  /** Goes up with each blocked try; field messages show from the first one on. */
  const [attempts, setAttempts] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();

  useEffect(() => {
    if (!attempts) return;
    const message = formRef.current?.querySelector('.ui-form-error');
    message?.scrollIntoView?.({ block: 'center' });
    message
      ?.closest('.ui-form-field')
      ?.querySelector<HTMLElement>('input, button')
      ?.focus({ preventScroll: true });
  }, [attempts]);

  // Reset the form each time the drawer opens (adjusting state during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setType(preset?.type ?? 'DAILY');
      setTargetMode('users');
      setUserIds(preset?.userIds ?? []);
      setRoles([]);
      setBranchId('');
      setDate(preset?.date ?? today);
      setSlot(preset?.shiftId ?? '');
      setEffectiveFrom(preset?.date ?? today);
      setEffectiveTo('');
      setWeekdays(Array<Slot>(7).fill(''));
      setMonth((preset?.date ?? today).slice(0, 7));
      setWholeMonth(true);
      setEntries([]);
      setRotation([]);
      setExcluded(new Set());
      setPersonSlots({});
      setNotes('');
      setReview(null);
      setError(null);
      setAttempts(0);
    }
  }

  const activeShifts = useMemo(() => shifts.filter((s) => s.is_active), [shifts]);
  const slotOptions = useMemo<SearchableSelectOption[]>(
    () => [
      ...activeShifts.map((s) => ({
        value: s.id,
        label: s.name,
        sublabel: shiftWindow(s),
        icon: <span className="shift-dot" style={{ background: s.color_code }} />,
      })),
      {
        value: OFF,
        label: 'Weekly off',
        sublabel: 'Rest day',
        icon: <Coffee size={13} className="text-slate-400" />,
      },
    ],
    [activeShifts],
  );
  const slotLabel = (v: Slot) => slotOptions.find((o) => o.value === v)?.label ?? '';
  const activePeople = useMemo(() => people.filter((p) => p.active), [people]);

  // Everyone the selection covers: the picked people, or every active member of the picked roles.
  const roster = useMemo(() => {
    if (targetMode === 'users') {
      const byId = new Map(activePeople.map((p) => [p.user_id, p]));
      return userIds.flatMap((id) => byId.get(id) ?? []);
    }
    const set = new Set(roles.map((r) => r.toLowerCase()));
    return activePeople
      .filter(
        (p) => set.has((p.role ?? '').toLowerCase()) && (!branchId || p.branch_id === branchId),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [targetMode, activePeople, userIds, roles, branchId]);
  const chosen = useMemo(() => roster.filter((p) => !excluded.has(p.user_id)), [roster, excluded]);
  /** Types with one shift per person, so each person can get a different one. */
  const perPerson =
    type === 'DAILY' ||
    type === 'EXCEPTION' ||
    type === 'DATE_RANGE' ||
    (type === 'MONTHLY' && wholeMonth);
  const slotFor = (userId: string): Slot => personSlots[userId] ?? slot;
  const toggleExcluded = (userId: string, include: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (include) next.delete(userId);
      else next.add(userId);
      return next;
    });

  /** Who gets which shift, and when: everything that decides which assignments overlap. */
  const buildAssignment = () => {
    const body: Record<string, unknown> = { type };
    if (perPerson)
      body.perUser = chosen.map((p) => ({ userId: p.user_id, ...slotBody(slotFor(p.user_id)) }));
    else body.userIds = chosen.map((p) => p.user_id);
    switch (type) {
      case 'DAILY':
      case 'EXCEPTION':
        Object.assign(body, { date });
        break;
      case 'DATE_RANGE':
        Object.assign(body, { effectiveFrom, effectiveTo: effectiveTo || null });
        break;
      case 'WEEKLY':
        Object.assign(body, {
          effectiveFrom,
          effectiveTo: effectiveTo || null,
          weekdays: weekdays.flatMap((s, day) => (s ? [{ day, ...slotBody(s) }] : [])),
        });
        break;
      case 'MONTHLY':
        if (wholeMonth) Object.assign(body, { month, wholeMonth: true });
        else
          Object.assign(body, {
            month,
            wholeMonth: false,
            entries: entries.map((e) => ({ date: e.date, ...slotBody(e.slot) })),
          });
        break;
      case 'ROTATIONAL':
        Object.assign(body, {
          effectiveFrom,
          effectiveTo: effectiveTo || null,
          rotation: rotation.map((r) => ({ days: r.days, ...slotBody(r.slot) })),
        });
        break;
    }
    return body;
  };

  // A reviewed conflict list, and the consent to replace it, hold only for the
  // assignment they were shown for. Any change to it drops both.
  const assignmentKey = JSON.stringify(buildAssignment());
  if (review && review.key !== assignmentKey) setReview(null);
  const reviewed = review?.key === assignmentKey ? review : null;
  const conflicts = reviewed?.conflicts ?? [];
  const replaceExisting = conflicts.length > 0 && Boolean(reviewed?.replace);

  const findProblem = (): Problem | null => {
    if (targetMode === 'users' && userIds.length === 0)
      return { field: 'people', text: 'Choose at least one person.' };
    if (targetMode === 'roles' && roles.length === 0)
      return { field: 'roles', text: 'Choose at least one role.' };
    if (chosen.length === 0)
      return roster.length
        ? { field: 'roster', text: 'Tick at least one person.' }
        : {
            field: targetMode === 'users' ? 'people' : 'roles',
            text: 'No active person matches. Choose someone else.',
          };
    if (
      effectiveTo &&
      ['DATE_RANGE', 'WEEKLY', 'ROTATIONAL'].includes(type) &&
      effectiveTo < effectiveFrom
    )
      return { field: 'effectiveTo', text: 'The end date cannot be before the start date.' };
    if (perPerson && chosen.some((p) => !slotFor(p.user_id)))
      return {
        field: 'shift',
        text:
          roster.length > 1
            ? 'Choose a shift for everyone, or one for each person below.'
            : 'Choose a shift or weekly off.',
      };
    if (type === 'WEEKLY' && !weekdays.some(Boolean))
      return { field: 'plan', text: 'Set a shift or weekly off for at least one weekday.' };
    if (
      type === 'MONTHLY' &&
      !wholeMonth &&
      (entries.length === 0 || entries.some((e) => !e.date || !e.slot))
    )
      return { field: 'plan', text: 'Add each date with its shift.' };
    if (
      type === 'ROTATIONAL' &&
      (rotation.length === 0 || rotation.some((r) => !r.slot || r.days < 1))
    )
      return {
        field: 'plan',
        text: 'Each rotation step needs a number of days and a shift or weekly off.',
      };
    return null;
  };
  const problem = findProblem();
  const errorOf = (field: Problem['field']) =>
    attempts > 0 && problem?.field === field ? problem.text : undefined;

  const send = async (dryRun: boolean) => {
    if (problem) {
      setError(null);
      setAttempts((n) => n + 1);
      return;
    }
    setSaving(dryRun ? 'check' : 'save');
    setError(null);
    try {
      const res = await api.post<{ data: AssignmentResult }>('shifts/assignments', {
        ...buildAssignment(),
        notes: notes.trim() || null,
        replaceExisting,
        dryRun,
      });
      const result = res.data.data;
      if (dryRun) {
        setReview({ key: assignmentKey, conflicts: result.conflicts, replace: false });
        void message.info(
          result.conflicts.length
            ? `${result.conflicts.length} conflict(s) found for ${result.users} person(s).`
            : `No conflicts: ${result.assignments} assignment(s) for ${result.users} person(s) are ready to save.`,
        );
        return;
      }
      void message.success(
        `Saved ${result.assignments} assignment(s) for ${result.users} person(s)` +
          (result.replaced ? `, replacing ${result.replaced} overlapping` : '') +
          '.',
      );
      onSaved();
    } catch (err) {
      if (
        axios.isAxiosError<{ details?: { conflicts?: AssignmentConflict[] } }>(err) &&
        err.response?.status === 409
      ) {
        setReview({
          key: assignmentKey,
          conflicts: err.response.data?.details?.conflicts ?? [],
          replace: false,
        });
      }
      setError(getErrorMessage(err, 'Could not save the assignment.'));
    } finally {
      setSaving(null);
    }
  };

  const slotSelect = (
    value: Slot,
    onChange: (v: Slot) => void,
    ariaLabel: string,
    placeholder = 'Choose a shift',
    id?: string,
  ) => (
    <SearchableSelect
      id={id}
      isSet={false}
      aria-label={ariaLabel}
      value={value}
      onChange={onChange}
      options={slotOptions}
      placeholder={placeholder}
      searchPlaceholder="Search shifts…"
      emptyText="No active shifts"
    />
  );

  const sharedShiftField = (
    <FormDrawerField
      label={perPerson && roster.length > 1 ? 'Shift for everyone' : 'Shift'}
      htmlFor={`${uid}-shift`}
      required={!perPerson || roster.length <= 1}
      hint={perPerson && roster.length > 1 ? 'You can change it for each person below.' : undefined}
      error={errorOf('shift')}
      full={type === 'DATE_RANGE'}
    >
      {slotSelect(
        slot,
        setSlot,
        perPerson && roster.length > 1 ? 'Shift for everyone' : 'Shift',
        'Choose a shift',
        `${uid}-shift`,
      )}
    </FormDrawerField>
  );

  const rangeFields = (
    <>
      <FormDrawerField
        label="Starts on"
        htmlFor={`${uid}-from`}
        required
        icon={<CalendarDays size={15} />}
      >
        <input
          id={`${uid}-from`}
          type="date"
          className="ui-input"
          value={effectiveFrom}
          onChange={(e) => setEffectiveFrom(e.target.value)}
        />
      </FormDrawerField>
      <FormDrawerField
        label="Ends on"
        htmlFor={`${uid}-to`}
        icon={<CalendarDays size={15} />}
        hint="Leave empty for an ongoing assignment."
        error={errorOf('effectiveTo')}
      >
        <input
          id={`${uid}-to`}
          type="date"
          className="ui-input"
          aria-describedby={`${uid}-to-note`}
          aria-invalid={Boolean(errorOf('effectiveTo'))}
          value={effectiveTo}
          min={effectiveFrom}
          onChange={(e) => setEffectiveTo(e.target.value)}
        />
      </FormDrawerField>
    </>
  );

  const footer = (
    <div className="ui-modal-foot">
      <button
        type="button"
        className="ui-btn ui-btn-subtle shift-check-btn"
        disabled={saving !== null}
        onClick={() => {
          void send(true);
        }}
      >
        {saving === 'check' ? (
          <Loader2 size={14} className="is-spinning" aria-hidden="true" />
        ) : (
          <SearchCheck size={14} aria-hidden="true" />
        )}
        Check for conflicts
      </button>
      <div className="ui-form-foot-actions">
        <button
          type="button"
          className="ui-btn ui-btn-subtle"
          onClick={onClose}
          disabled={saving !== null}
        >
          Cancel
        </button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving !== null}>
          {saving === 'save' && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
          {saving === 'save' ? 'Saving…' : replaceExisting ? 'Save and replace' : 'Save assignment'}
        </button>
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer shift-form"
      title={
        <FormDrawerTitle
          icon={<CalendarPlus size={19} />}
          title="Assign shift"
          subtitle="Pick people or a role, then give everyone the same shift or each person their own."
        />
      }
    >
      <form
        ref={formRef}
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(false);
        }}
      >
        <div className="ui-modal-body">
          {error && (
            <div className="ui-alert" role="alert">
              {error}
            </div>
          )}
          {activeShifts.length === 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
              There are no active shifts yet. Create one on the Shifts tab first (weekly offs can
              still be assigned).
            </div>
          )}

          <FormDrawerSection icon={<Repeat size={13} />} title="Assignment type">
            <FormDrawerField label="Type" htmlFor={`${uid}-type`} required hint={TYPE_HELP[type]}>
              <SearchableSelect
                id={`${uid}-type`}
                aria-label="Assignment type"
                value={type}
                onChange={(v) => setType((v || 'DAILY') as AssignmentType)}
                options={ASSIGNMENT_TYPES.map((t) => ({
                  value: t,
                  label: ASSIGNMENT_TYPE_LABEL[t],
                  icon: <CalendarRange size={15} className="text-slate-400" />,
                }))}
                searchable={false}
                isSet={false}
              />
            </FormDrawerField>
          </FormDrawerSection>

          <FormDrawerSection icon={<Users size={13} />} title="Who">
            <Segment
              label="Assign to"
              value={targetMode}
              onChange={setTargetMode}
              options={[
                { value: 'users', label: 'Choose people' },
                { value: 'roles', label: 'By role' },
              ]}
            />
            {targetMode === 'users' ? (
              <FormDrawerField
                label="People"
                htmlFor={`${uid}-people`}
                required
                error={errorOf('people')}
                hint={
                  userIds.length
                    ? `${userIds.length} selected`
                    : 'Search and pick one or more people.'
                }
              >
                <Select
                  id={`${uid}-people`}
                  prefix={<UserPlus size={15} className="text-slate-400" />}
                  mode="multiple"
                  className="w-full"
                  aria-label="People"
                  value={userIds}
                  onChange={setUserIds}
                  showSearch
                  optionFilterProp="label"
                  maxTagCount="responsive"
                  placeholder="Search by name"
                  options={activePeople.map((p) => ({
                    value: p.user_id,
                    label: `${p.name}${p.role ? ` · ${p.role}` : ''}${p.branch_name ? ` · ${p.branch_name}` : ''}`,
                  }))}
                />
              </FormDrawerField>
            ) : (
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Roles"
                  htmlFor={`${uid}-roles`}
                  required
                  error={errorOf('roles')}
                  hint={
                    roles.length
                      ? `${roster.length} active person(s) match`
                      : 'Everyone in the role is listed below.'
                  }
                >
                  <Select
                    id={`${uid}-roles`}
                    prefix={<IdCard size={15} className="text-slate-400" />}
                    mode="multiple"
                    className="w-full"
                    aria-label="Roles"
                    value={roles}
                    onChange={setRoles}
                    options={(meta?.roles ?? []).map((r) => ({ value: r, label: r }))}
                    placeholder="Choose roles"
                    maxTagCount="responsive"
                  />
                </FormDrawerField>
                <FormDrawerField label="Branch" htmlFor={`${uid}-branch`}>
                  <SearchableSelect
                    id={`${uid}-branch`}
                    isSet={false}
                    aria-label="Branch"
                    value={branchId}
                    onChange={setBranchId}
                    options={[
                      { value: '', label: 'All branches' },
                      ...(meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name })),
                    ].map((o) => ({
                      ...o,
                      icon: <Building2 size={15} className="text-slate-400" />,
                    }))}
                    placeholder="All branches"
                  />
                </FormDrawerField>
              </div>
            )}
          </FormDrawerSection>

          <FormDrawerSection icon={<CalendarDays size={13} />} title="When">
            {(type === 'DAILY' || type === 'EXCEPTION') && (
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Date"
                  htmlFor={`${uid}-date`}
                  required
                  icon={<CalendarDays size={15} />}
                >
                  <input
                    id={`${uid}-date`}
                    type="date"
                    className="ui-input"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </FormDrawerField>
                {sharedShiftField}
              </div>
            )}

            {type === 'DATE_RANGE' && (
              <div className="ui-form-grid">
                {rangeFields}
                {sharedShiftField}
              </div>
            )}

            {type === 'WEEKLY' && (
              <>
                <div className="ui-form-grid">{rangeFields}</div>
                <div className="flex flex-col gap-2">
                  <span className="ui-form-label">Weekly pattern</span>
                  <span className="ui-form-hint shift-list-hint">
                    Leave a day empty to keep whatever else applies on it.
                  </span>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {WEEKDAYS.map((d, i) => (
                      <div
                        key={d}
                        className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2"
                      >
                        <span className="text-xs font-semibold text-slate-600">{d}</span>
                        {slotSelect(
                          weekdays[i] ?? '',
                          (v) => setWeekdays((w) => w.map((x, j) => (j === i ? v : x))),
                          `Shift on ${d}`,
                          'Not set',
                        )}
                        <button
                          type="button"
                          className={cx(rowBtn, !weekdays[i] && 'invisible')}
                          onClick={() => setWeekdays((w) => w.map((x, j) => (j === i ? '' : x)))}
                          aria-label={`Clear ${d}`}
                          title={`Clear ${d}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <ListError>{errorOf('plan')}</ListError>
                </div>
              </>
            )}

            {type === 'MONTHLY' && (
              <>
                <div className="ui-form-grid">
                  <FormDrawerField
                    label="Month"
                    htmlFor={`${uid}-month`}
                    required
                    icon={<CalendarDays size={15} />}
                  >
                    <input
                      id={`${uid}-month`}
                      type="month"
                      className="ui-input"
                      value={month}
                      onChange={(e) => setMonth(e.target.value)}
                    />
                  </FormDrawerField>
                  <div className="ui-form-field">
                    <span className="ui-form-label">Applies to</span>
                    <Segment
                      label="Applies to"
                      value={wholeMonth ? 'whole' : 'dates'}
                      onChange={(v) => setWholeMonth(v === 'whole')}
                      options={[
                        { value: 'whole', label: 'Whole month' },
                        { value: 'dates', label: 'Selected dates' },
                      ]}
                    />
                  </div>
                </div>
                {wholeMonth ? (
                  sharedShiftField
                ) : (
                  <div className="flex flex-col gap-2">
                    <span className="ui-form-label">Dates and shifts</span>
                    {entries.length > 0 && (
                      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                        {entries.map((en, i) => (
                          <div
                            key={i}
                            className="grid grid-cols-1 items-center gap-2 px-2.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
                          >
                            <input
                              type="date"
                              className="ui-input"
                              aria-label={`Date ${i + 1}`}
                              value={en.date}
                              min={`${month}-01`}
                              max={`${month}-31`}
                              onChange={(e) =>
                                setEntries((xs) =>
                                  xs.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)),
                                )
                              }
                            />
                            <div className="flex min-w-0 items-center gap-2 sm:contents">
                              <div className="min-w-0 flex-1">
                                {slotSelect(
                                  en.slot,
                                  (v) =>
                                    setEntries((xs) =>
                                      xs.map((x, j) => (j === i ? { ...x, slot: v } : x)),
                                    ),
                                  `Shift for date ${i + 1}`,
                                )}
                              </div>
                              <button
                                type="button"
                                className={rowBtn}
                                onClick={() => setEntries((xs) => xs.filter((_, j) => j !== i))}
                                aria-label={`Remove date ${i + 1}`}
                                title="Remove"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      className={addBtn}
                      onClick={() =>
                        setEntries((xs) => [
                          ...xs,
                          {
                            date: xs.length ? '' : `${month}-01`,
                            slot: xs[xs.length - 1]?.slot ?? '',
                          },
                        ])
                      }
                    >
                      <Plus size={13} /> Add date
                    </button>
                    <ListError>{errorOf('plan')}</ListError>
                  </div>
                )}
              </>
            )}

            {type === 'ROTATIONAL' && (
              <>
                <div className="ui-form-grid">{rangeFields}</div>
                <div className="flex flex-col gap-2">
                  <span className="ui-form-label">Rotation cycle</span>
                  <span className="ui-form-hint shift-list-hint">
                    Starts on the start date and repeats.
                  </span>
                  {rotation.length > 0 && (
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {rotation.map((r, i) => (
                        <div
                          key={i}
                          className="grid grid-cols-[28px_96px_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2"
                        >
                          <span className="text-center text-xs font-semibold text-slate-400">
                            {i + 1}
                          </span>
                          <div className="relative">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={31}
                              className="ui-input pr-9"
                              aria-label={`Days in step ${i + 1}`}
                              value={r.days}
                              onChange={(e) =>
                                setRotation((xs) =>
                                  xs.map((x, j) =>
                                    j === i
                                      ? { ...x, days: Math.max(1, Number(e.target.value) || 1) }
                                      : x,
                                  ),
                                )
                              }
                            />
                            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-slate-400">
                              days
                            </span>
                          </div>
                          {slotSelect(
                            r.slot,
                            (v) =>
                              setRotation((xs) =>
                                xs.map((x, j) => (j === i ? { ...x, slot: v } : x)),
                              ),
                            `Shift in step ${i + 1}`,
                          )}
                          <button
                            type="button"
                            className={rowBtn}
                            onClick={() => setRotation((xs) => xs.filter((_, j) => j !== i))}
                            aria-label={`Remove step ${i + 1}`}
                            title="Remove"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className={addBtn}
                      onClick={() => setRotation((xs) => [...xs, { days: 1, slot: '' }])}
                    >
                      <Plus size={13} /> Add step
                    </button>
                    {rotation.length > 0 && (
                      <span className="text-[11.5px] text-slate-500">
                        Cycle: {rotation.reduce((n, r) => n + (r.days || 0), 0)} day(s), then
                        repeats
                      </span>
                    )}
                  </div>
                  <ListError>{errorOf('plan')}</ListError>
                </div>
              </>
            )}
          </FormDrawerSection>

          {roster.length > 0 && (
            <FormDrawerSection
              icon={<ListChecks size={13} />}
              title={perPerson ? 'People and their shifts' : 'People'}
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="ui-checkbox"
                      checked={chosen.length === roster.length}
                      ref={(el) => {
                        if (el)
                          el.indeterminate = chosen.length > 0 && chosen.length < roster.length;
                      }}
                      onChange={(e) =>
                        setExcluded(
                          e.target.checked ? new Set() : new Set(roster.map((p) => p.user_id)),
                        )
                      }
                      aria-label="Select everyone"
                    />
                    <span className="text-xs font-semibold text-slate-700">
                      {chosen.length} of {roster.length} selected
                    </span>
                  </label>
                  {perPerson && Object.keys(personSlots).length > 0 && (
                    <button
                      type="button"
                      className="ui-tap h-7 cursor-pointer rounded-md px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                      onClick={() => setPersonSlots({})}
                    >
                      Reset to shared shift
                    </button>
                  )}
                </div>
                {!perPerson && (
                  <span className="ui-form-hint">
                    This type uses one pattern for everyone ticked. Untick anyone to leave them out.
                  </span>
                )}
                <div
                  className="max-h-80 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200"
                  data-testid="assign-roster"
                >
                  {roster.map((p) => {
                    const included = !excluded.has(p.user_id);
                    return (
                      <div
                        key={p.user_id}
                        className={cx(
                          'grid items-center gap-x-3 gap-y-2 px-3 py-2',
                          perPerson
                            ? 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.1fr)]'
                            : 'grid-cols-[auto_minmax(0,1fr)]',
                          !included && 'bg-slate-50/70',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="ui-checkbox"
                          checked={included}
                          onChange={(e) => toggleExcluded(p.user_id, e.target.checked)}
                          aria-label={`Include ${p.name}`}
                        />
                        <div className={cx('flex min-w-0 flex-col', !included && 'opacity-50')}>
                          <span className="truncate text-[13px] font-medium text-slate-800">
                            {p.name}
                          </span>
                          <span className="truncate text-[11px] text-slate-500">
                            {[p.role, p.branch_name].filter(Boolean).join(' · ') || '—'}
                          </span>
                        </div>
                        {perPerson && (
                          <div className="col-start-2 min-w-0 sm:col-start-auto">
                            <SearchableSelect
                              size="sm"
                              aria-label={`Shift for ${p.name}`}
                              disabled={!included}
                              value={personSlots[p.user_id] ?? ''}
                              onChange={(v) =>
                                setPersonSlots((prev) => {
                                  const next = { ...prev };
                                  if (v) next[p.user_id] = v;
                                  else delete next[p.user_id];
                                  return next;
                                })
                              }
                              options={[
                                {
                                  value: '',
                                  label: slot
                                    ? `Same as everyone (${slotLabel(slot)})`
                                    : 'Choose a shift',
                                },
                                ...slotOptions,
                              ]}
                              placeholder={
                                slot ? `Same as everyone (${slotLabel(slot)})` : 'Choose a shift'
                              }
                              isSet={Boolean(personSlots[p.user_id])}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <ListError>{errorOf('roster')}</ListError>
              </div>
            </FormDrawerSection>
          )}

          <FormDrawerSection icon={<StickyNote size={13} />} title="Notes">
            <FormDrawerField
              label="Note"
              htmlFor={`${uid}-note`}
              icon={<StickyNote size={15} />}
              hint="Optional. Shown in the assignment history."
            >
              <textarea
                id={`${uid}-note`}
                className="ui-textarea"
                aria-describedby={`${uid}-note-note`}
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Covering for a colleague on leave"
              />
            </FormDrawerField>
          </FormDrawerSection>

          {conflicts.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle size={14} className="text-amber-600" aria-hidden="true" />
                {conflicts.length} overlapping assignment(s)
              </div>
              <ul className="max-h-40 list-disc space-y-0.5 overflow-auto pl-5">
                {conflicts.map((c) => (
                  <li key={`${c.assignment_id}-${c.user_id}-${c.incoming}`}>
                    <b>{c.user_name}</b>: has “{c.existing}”, new “{c.incoming}”
                  </li>
                ))}
              </ul>
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  className="ui-checkbox"
                  checked={replaceExisting}
                  onChange={(e) => {
                    const replace = e.target.checked;
                    setReview((r) => r && { ...r, replace });
                  }}
                />
                Replace the overlapping days of these assignments
              </label>
            </div>
          )}
        </div>
        {footer}
      </form>
    </Modal>
  );
}
