import { App, Select } from 'antd';
import axios from 'axios';
import { AlertTriangle, CalendarPlus, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Field, Modal, Section } from '../../components/ui/Modal';
import { cx } from '../../components/ui/primitives';
import { SearchableSelect, type SearchableSelectOption } from '../../components/ui/SearchableSelect';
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
import { FormDrawerTitle, Segment } from './shiftUi';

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

const slotBody = (slot: Slot) => (slot === OFF ? { weekOff: true, shiftId: null } : { shiftId: slot || null, weekOff: false });

const TYPE_HELP: Record<AssignmentType, string> = {
  DAILY: 'One specific date. Overrides every other kind of assignment on that day.',
  EXCEPTION: 'A one-off approved change for a single date.',
  WEEKLY: 'A shift (or weekly off) per weekday, repeating every week.',
  MONTHLY: 'A whole month, or chosen dates within a month.',
  DATE_RANGE: 'The same shift every day between two dates (end date optional).',
  ROTATIONAL: 'A repeating cycle, e.g. 2 days Morning → 2 Evening → 2 Night → 1 off.',
};

const rowBtn =
  'ui-tap inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer';
const addBtn =
  'ui-tap inline-flex h-8 items-center gap-1.5 self-start rounded-lg border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer';

export default function AssignShiftDrawer({ open, onClose, onSaved, meta, shifts, people, preset }: Props) {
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
  const [review, setReview] = useState<{ key: string; conflicts: AssignmentConflict[]; replace: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    }
  }

  const activeShifts = useMemo(() => shifts.filter((s) => s.is_active), [shifts]);
  const slotOptions = useMemo<SearchableSelectOption[]>(
    () => [
      ...activeShifts.map((s) => ({ value: s.id, label: s.name, sublabel: shiftWindow(s) })),
      { value: OFF, label: 'Weekly off', sublabel: 'Rest day' },
    ],
    [activeShifts]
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
      .filter((p) => set.has((p.role ?? '').toLowerCase()) && (!branchId || p.branch_id === branchId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [targetMode, activePeople, userIds, roles, branchId]);
  const chosen = useMemo(() => roster.filter((p) => !excluded.has(p.user_id)), [roster, excluded]);
  /** Types with one shift per person, so each person can get a different one. */
  const perPerson = type === 'DAILY' || type === 'EXCEPTION' || type === 'DATE_RANGE' || (type === 'MONTHLY' && wholeMonth);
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
    if (perPerson) body.perUser = chosen.map((p) => ({ userId: p.user_id, ...slotBody(slotFor(p.user_id)) }));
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
        else Object.assign(body, { month, wholeMonth: false, entries: entries.map((e) => ({ date: e.date, ...slotBody(e.slot) })) });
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

  const localError = (): string | null => {
    if (targetMode === 'roles' && roles.length === 0) return 'Choose at least one role.';
    if (chosen.length === 0) return 'Choose at least one person.';
    if (perPerson && chosen.some((p) => !slotFor(p.user_id)))
      return 'Choose a shift (or weekly off) for everyone, or for each person in the list.';
    if (type === 'WEEKLY' && !weekdays.some(Boolean)) return 'Set a shift or weekly off for at least one weekday.';
    if (type === 'MONTHLY' && !wholeMonth && (entries.length === 0 || entries.some((e) => !e.date || !e.slot)))
      return 'Add each date with its shift.';
    if (type === 'ROTATIONAL' && (rotation.length === 0 || rotation.some((r) => !r.slot || r.days < 1)))
      return 'Each rotation step needs a number of days and a shift or weekly off.';
    if (effectiveTo && ['DATE_RANGE', 'WEEKLY', 'ROTATIONAL'].includes(type) && effectiveTo < effectiveFrom)
      return 'The end date cannot be before the start date.';
    return null;
  };

  const send = async (dryRun: boolean) => {
    const problem = localError();
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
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
            : `No conflicts: ${result.assignments} assignment(s) for ${result.users} person(s) are ready to save.`
        );
        return;
      }
      void message.success(
        `Saved ${result.assignments} assignment(s) for ${result.users} person(s)` +
          (result.replaced ? `, replacing ${result.replaced} overlapping` : '') +
          '.'
      );
      onSaved();
    } catch (err) {
      if (axios.isAxiosError<{ details?: { conflicts?: AssignmentConflict[] } }>(err) && err.response?.status === 409) {
        setReview({ key: assignmentKey, conflicts: err.response.data?.details?.conflicts ?? [], replace: false });
      }
      setError(getErrorMessage(err, 'Could not save the assignment.'));
    } finally {
      setSaving(false);
    }
  };

  const slotSelect = (value: Slot, onChange: (v: Slot) => void, ariaLabel: string, placeholder = 'Choose a shift') => (
    <SearchableSelect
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
    <Field
      label={perPerson && roster.length > 1 ? 'Shift for everyone' : 'Shift'}
      required={!perPerson || roster.length <= 1}
      hint={perPerson && roster.length > 1 ? 'You can change it for each person below.' : ''}
    >
      {slotSelect(slot, setSlot, perPerson ? 'Shift for everyone' : 'Shift')}
    </Field>
  );

  const rangeFields = (
    <>
      <Field label="Starts on" required>
        <input type="date" className="ui-input" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
      </Field>
      <Field label="Ends on" hint="Leave empty for an ongoing assignment.">
        <input type="date" className="ui-input" value={effectiveTo} min={effectiveFrom} onChange={(e) => setEffectiveTo(e.target.value)} />
      </Field>
    </>
  );

  const footer = (
    <div className="ui-modal-foot">
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
      <button
        type="button"
        className="ui-btn ui-btn-subtle"
        disabled={saving}
        onClick={() => {
          void send(true);
        }}
      >
        Check for conflicts
      </button>
      <div className="flex items-center justify-end gap-2">
        <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
          {saving ? 'Saving…' : replaceExisting ? 'Save and replace' : 'Save assignment'}
        </button>
      </div>
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="shift-form"
      title={
        <FormDrawerTitle
          icon={<CalendarPlus size={19} />}
          title="Assign shift"
          subtitle="Pick people or a role, then give everyone the same shift or each person their own."
        />
      }
    >
      <form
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
          There are no active shifts yet. Create one on the Shifts tab first (weekly offs can still be assigned).
        </div>
      )}

      <Section title="Assignment type">
        <Field label="Type" required hint={TYPE_HELP[type]}>
          <SearchableSelect
            aria-label="Assignment type"
            value={type}
            onChange={(v) => setType((v || 'DAILY') as AssignmentType)}
            options={ASSIGNMENT_TYPES.map((t) => ({ value: t, label: ASSIGNMENT_TYPE_LABEL[t] }))}
            searchable={false}
          />
        </Field>
      </Section>

      <Section title="Who">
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
          <Field label="People" required hint={userIds.length ? `${userIds.length} selected` : 'Search and pick one or more people.'}>
            <Select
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
          </Field>
        ) : (
          <div className="ui-grid-2">
            <Field label="Roles" required hint={roles.length ? `${roster.length} active person(s) match` : 'Everyone in the role is listed below.'}>
              <Select
                mode="multiple"
                className="w-full"
                aria-label="Roles"
                value={roles}
                onChange={setRoles}
                options={(meta?.roles ?? []).map((r) => ({ value: r, label: r }))}
                placeholder="Choose roles"
                maxTagCount="responsive"
              />
            </Field>
            <Field label="Branch">
              <SearchableSelect
                aria-label="Branch"
                value={branchId}
                onChange={setBranchId}
                options={[{ value: '', label: 'All branches' }, ...(meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name }))]}
                placeholder="All branches"
              />
            </Field>
          </div>
        )}
      </Section>

      <Section title="When">
        {(type === 'DAILY' || type === 'EXCEPTION') && (
          <div className="ui-grid-2">
            <Field label="Date" required>
              <input type="date" className="ui-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            {sharedShiftField}
          </div>
        )}

        {type === 'DATE_RANGE' && (
          <div className="ui-grid-2">
            {rangeFields}
            <div className="col-span-full">{sharedShiftField}</div>
          </div>
        )}

        {type === 'WEEKLY' && (
          <>
            <div className="ui-grid-2">{rangeFields}</div>
            <div className="flex flex-col gap-2">
              <span className="ui-field-label">Weekly pattern</span>
              <span className="ui-field-hint -mt-1">Leave a day empty to keep whatever else applies on it.</span>
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                {WEEKDAYS.map((d, i) => (
                  <div key={d} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2">
                    <span className="text-xs font-semibold text-slate-600">{d}</span>
                    {slotSelect(weekdays[i] ?? '', (v) => setWeekdays((w) => w.map((x, j) => (j === i ? v : x))), `Shift on ${d}`, 'Not set')}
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
            </div>
          </>
        )}

        {type === 'MONTHLY' && (
          <>
            <div className="ui-grid-2">
              <Field label="Month" required>
                <input type="month" className="ui-input" value={month} onChange={(e) => setMonth(e.target.value)} />
              </Field>
              <div className="ui-field">
                <span className="ui-field-label">Applies to</span>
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
                <span className="ui-field-label">Dates and shifts</span>
                {entries.length > 0 && (
                  <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                    {entries.map((en, i) => (
                      <div key={i} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-2 px-2.5 py-2">
                        <input
                          type="date"
                          className="ui-input"
                          aria-label={`Date ${i + 1}`}
                          value={en.date}
                          min={`${month}-01`}
                          max={`${month}-31`}
                          onChange={(e) => setEntries((xs) => xs.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
                        />
                        <div className="flex items-center gap-2 min-w-0 sm:contents">
                          <div className="flex-1 min-w-0">
                            {slotSelect(en.slot, (v) => setEntries((xs) => xs.map((x, j) => (j === i ? { ...x, slot: v } : x))), `Shift for date ${i + 1}`)}
                          </div>
                          <button type="button" className={rowBtn} onClick={() => setEntries((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove date ${i + 1}`} title="Remove">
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
                  onClick={() => setEntries((xs) => [...xs, { date: xs.length ? '' : `${month}-01`, slot: xs[xs.length - 1]?.slot ?? '' }])}
                >
                  <Plus size={13} /> Add date
                </button>
              </div>
            )}
          </>
        )}

        {type === 'ROTATIONAL' && (
          <>
            <div className="ui-grid-2">{rangeFields}</div>
            <div className="flex flex-col gap-2">
              <span className="ui-field-label">Rotation cycle</span>
              <span className="ui-field-hint -mt-1">Starts on the start date and repeats.</span>
              {rotation.length > 0 && (
                <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {rotation.map((r, i) => (
                    <div key={i} className="grid grid-cols-[28px_96px_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2">
                      <span className="text-xs font-semibold text-slate-400 text-center">{i + 1}</span>
                      <div className="relative">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={31}
                          className="ui-input pr-9"
                          aria-label={`Days in step ${i + 1}`}
                          value={r.days}
                          onChange={(e) => setRotation((xs) => xs.map((x, j) => (j === i ? { ...x, days: Math.max(1, Number(e.target.value) || 1) } : x)))}
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">days</span>
                      </div>
                      {slotSelect(r.slot, (v) => setRotation((xs) => xs.map((x, j) => (j === i ? { ...x, slot: v } : x))), `Shift in step ${i + 1}`)}
                      <button type="button" className={rowBtn} onClick={() => setRotation((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`} title="Remove">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className={addBtn} onClick={() => setRotation((xs) => [...xs, { days: 1, slot: '' }])}>
                  <Plus size={13} /> Add step
                </button>
                {rotation.length > 0 && (
                  <span className="text-[11.5px] text-slate-500">
                    Cycle: {rotation.reduce((n, r) => n + (r.days || 0), 0)} day(s), then repeats
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </Section>

      {roster.length > 0 && (
        <Section title={perPerson ? 'People and their shifts' : 'People'}>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="ui-checkbox"
                  checked={chosen.length === roster.length}
                  ref={(el) => {
                    if (el) el.indeterminate = chosen.length > 0 && chosen.length < roster.length;
                  }}
                  onChange={(e) => setExcluded(e.target.checked ? new Set() : new Set(roster.map((p) => p.user_id)))}
                  aria-label="Select everyone"
                />
                <span className="text-xs font-semibold text-slate-700">
                  {chosen.length} of {roster.length} selected
                </span>
              </label>
              {perPerson && Object.keys(personSlots).length > 0 && (
                <button type="button" className="ui-tap h-7 px-2.5 rounded-md text-xs font-medium text-blue-700 hover:bg-blue-50 cursor-pointer" onClick={() => setPersonSlots({})}>
                  Reset to shared shift
                </button>
              )}
            </div>
            {!perPerson && (
              <span className="ui-field-hint">This type uses one pattern for everyone ticked. Untick anyone to leave them out.</span>
            )}
            <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 divide-y divide-slate-100" data-testid="assign-roster">
              {roster.map((p) => {
                const included = !excluded.has(p.user_id);
                return (
                  <div
                    key={p.user_id}
                    className={cx(
                      'grid items-center gap-x-3 gap-y-2 px-3 py-2',
                      perPerson ? 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.1fr)]' : 'grid-cols-[auto_minmax(0,1fr)]',
                      !included && 'bg-slate-50/70'
                    )}
                  >
                    <input
                      type="checkbox"
                      className="ui-checkbox"
                      checked={included}
                      onChange={(e) => toggleExcluded(p.user_id, e.target.checked)}
                      aria-label={`Include ${p.name}`}
                    />
                    <div className={cx('flex flex-col min-w-0', !included && 'opacity-50')}>
                      <span className="text-[13px] font-medium text-slate-800 truncate">{p.name}</span>
                      <span className="text-[11px] text-slate-500 truncate">{[p.role, p.branch_name].filter(Boolean).join(' · ') || '—'}</span>
                    </div>
                    {perPerson && (
                      <div className="col-start-2 sm:col-start-auto min-w-0">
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
                          options={[{ value: '', label: slot ? `Same as everyone (${slotLabel(slot)})` : 'Choose a shift' }, ...slotOptions]}
                          placeholder={slot ? `Same as everyone (${slotLabel(slot)})` : 'Choose a shift'}
                          isSet={Boolean(personSlots[p.user_id])}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Section>
      )}

      <Section title="Notes">
        <Field label="Notes" hint="Optional. Shown in the assignment history.">
          <textarea className="ui-textarea" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </Section>

      {conflicts.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle size={14} className="text-amber-600" aria-hidden="true" />
            {conflicts.length} overlapping assignment(s)
          </div>
          <ul className="list-disc pl-5 max-h-40 overflow-auto space-y-0.5">
            {conflicts.map((c) => (
              <li key={`${c.assignment_id}-${c.user_id}-${c.incoming}`}>
                <b>{c.user_name}</b>: has “{c.existing}”, new “{c.incoming}”
              </li>
            ))}
          </ul>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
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
