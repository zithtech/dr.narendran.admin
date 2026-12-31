import { App, Select } from 'antd';
import {
  Building2,
  CircleCheck,
  Clock,
  Coffee,
  FileText,
  Hash,
  IdCard,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  Network,
  Tag,
  Timer,
  Users,
} from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
  FormStatusCards,
} from '../../components/ui/FormDrawerParts';
import { Modal } from '../../components/ui/Modal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import {
  hhmm,
  minutesLabel,
  type Shift,
  SHIFT_CATEGORIES,
  type ShiftMeta,
  titleCase,
} from './shiftTypes';

interface FormState {
  name: string;
  code: string;
  category: string;
  description: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  gracePeriodMinutes: string;
  applicableRoles: string[];
  department: string;
  branchId: string;
  colorCode: string;
  isActive: boolean;
}

const EMPTY: FormState = {
  name: '',
  code: '',
  category: 'CUSTOM',
  description: '',
  startTime: '',
  endTime: '',
  breakMinutes: '0',
  gracePeriodMinutes: '15',
  applicableRoles: [],
  department: '',
  branchId: '',
  colorCode: '#2563eb',
  isActive: true,
};

function fromShift(s: Shift): FormState {
  return {
    name: s.name,
    code: s.code,
    category: (SHIFT_CATEGORIES as readonly string[]).includes(s.shift_type)
      ? s.shift_type
      : 'CUSTOM',
    description: s.description ?? '',
    startTime: hhmm(s.start_time),
    endTime: hhmm(s.end_time),
    breakMinutes: String(s.break_minutes ?? 0),
    gracePeriodMinutes: String(s.grace_period_minutes ?? 15),
    applicableRoles: s.applicable_roles ?? [],
    department: s.department ?? '',
    branchId: s.branch_id ?? '',
    colorCode: s.color_code || '#2563eb',
    isActive: s.is_active,
  };
}

function toMinutes(t: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const toInt = (v: string) => (v.trim() === '' ? 0 : Math.max(0, Math.floor(Number(v)) || 0));

type FieldErrors = Partial<Record<keyof FormState, string>>;

/** The server's rules (shifts.schema.ts), so a problem shows under its field before saving. */
function validate(form: FormState, working: number | null): FieldErrors {
  const errors: FieldErrors = {};
  const name = form.name.trim();
  const code = form.code.trim();
  if (!name) errors.name = 'Shift name is required.';
  else if (name.length < 2) errors.name = 'Use at least 2 characters.';
  if (!code) errors.code = 'Code is required.';
  else if (code.length < 2) errors.code = 'Use at least 2 characters.';
  else if (!/^[A-Za-z0-9_-]+$/.test(code)) errors.code = 'Use only letters, numbers, - and _.';
  if (!/^#[0-9a-fA-F]{6}$/.test(form.colorCode.trim()))
    errors.colorCode = 'Use a hex colour like #2563eb.';
  if (!form.startTime) errors.startTime = 'Start time is required.';
  if (!form.endTime) errors.endTime = 'End time is required.';
  if (toInt(form.breakMinutes) > 600) errors.breakMinutes = 'Use 600 minutes or less.';
  else if (working != null && working <= 0)
    errors.breakMinutes = 'The break must be shorter than the shift.';
  if (toInt(form.gracePeriodMinutes) > 240) errors.gracePeriodMinutes = 'Use 240 minutes or less.';
  return errors;
}

export default function ShiftFormDrawer({
  open,
  shift,
  meta,
  onClose,
  onSaved,
  save,
}: {
  open: boolean;
  shift: Shift | null;
  meta: ShiftMeta | null;
  onClose: () => void;
  onSaved: () => void;
  /** Sends the shift (id null: a new one) in place of a plain PUT or POST, e.g. with the table's view. */
  save?: ((id: string | null, body: Record<string, unknown>) => Promise<void>) | undefined;
}) {
  const { message } = App.useApp();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Field errors show after the first try to save, then follow what is typed. */
  const [showErrors, setShowErrors] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();

  // Reset the form each time the drawer opens (adjusting state during render, not in an effect).
  const [openedWith, setOpenedWith] = useState<{ open: boolean; shift: Shift | null }>({
    open: false,
    shift: null,
  });
  if (openedWith.open !== open || (open && openedWith.shift !== shift)) {
    setOpenedWith({ open, shift });
    if (open) {
      setForm(shift ? fromShift(shift) : EMPTY);
      setError(null);
      setShowErrors(false);
    }
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const timing = useMemo(() => {
    const s = toMinutes(form.startTime);
    const e = toMinutes(form.endTime);
    if (s == null || e == null) return null;
    const overnight = e <= s;
    const duration = overnight ? e + 1440 - s : e - s;
    return { overnight, duration, working: duration - toInt(form.breakMinutes) };
  }, [form.startTime, form.endTime, form.breakMinutes]);

  const problems = validate(form, timing ? timing.working : null);
  const errors = showErrors ? problems : {};
  /** Ties a control to its label, hint and error. */
  const control = (key: keyof FormState, hasHint = false) => ({
    id: `${uid}-${key}`,
    'aria-invalid': Boolean(errors[key]),
    'aria-describedby': errors[key] || hasHint ? `${uid}-${key}-note` : undefined,
  });
  const field = (key: keyof FormState) => ({ htmlFor: `${uid}-${key}`, error: errors[key] });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // `problems` is in the order of the form, so the first one is the topmost field.
    const firstProblem = Object.keys(problems)[0];
    if (firstProblem) {
      setShowErrors(true);
      formRef.current?.querySelector<HTMLElement>(`[id="${uid}-${firstProblem}"]`)?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      ...form,
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      colorCode: form.colorCode.trim(),
      breakMinutes: toInt(form.breakMinutes),
      gracePeriodMinutes: toInt(form.gracePeriodMinutes),
      description: form.description.trim() || null,
      department: form.department.trim() || null,
      branchId: form.branchId || null,
    };
    try {
      if (save) await save(shift?.id ?? null, body);
      else if (shift) await api.put(`shifts/${shift.id}`, body);
      else await api.post('shifts', body);
      void message.success(shift ? 'Shift updated' : 'Shift created');
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the shift.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer shift-form"
      title={
        <FormDrawerTitle
          icon={<Clock size={19} />}
          title={shift ? `Edit ${shift.name}` : 'New shift'}
          subtitle="These timings drive attendance, the calendar and every assignment."
        />
      }
    >
      <form
        ref={formRef}
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        <div className="ui-modal-body">
          {error && (
            <div className="ui-alert" role="alert">
              {error}
            </div>
          )}
          {shift && (shift.active_assignments ?? 0) > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
              {shift.active_assignments} active assignment(s) use this shift. Changes apply to
              future days; attendance already recorded keeps the timings it was recorded with.
            </div>
          )}

          <FormDrawerSection icon={<Tag size={13} />} title="Details">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Shift name"
                required
                icon={<Clock size={15} />}
                {...field('name')}
              >
                <input
                  {...control('name')}
                  className="ui-input"
                  aria-required="true"
                  value={form.name}
                  maxLength={100}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="e.g. Night Duty"
                />
              </FormDrawerField>
              <FormDrawerField
                label="Code"
                required
                icon={<Hash size={15} />}
                hint="Letters, numbers, - and _"
                {...field('code')}
              >
                <input
                  {...control('code', true)}
                  className="ui-input"
                  aria-required="true"
                  value={form.code}
                  maxLength={30}
                  onChange={(e) => set('code', e.target.value.toUpperCase())}
                  placeholder="e.g. NIGHT-A"
                />
              </FormDrawerField>
              <FormDrawerField label="Category" required {...field('category')}>
                <SearchableSelect
                  id={`${uid}-category`}
                  aria-label="Category"
                  value={form.category}
                  onChange={(v) => set('category', v || 'CUSTOM')}
                  options={SHIFT_CATEGORIES.map((c) => ({
                    value: c,
                    label: titleCase(c),
                    icon: <Layers size={15} className="text-slate-400" />,
                  }))}
                  searchable={false}
                  isSet={false}
                />
              </FormDrawerField>
              <FormDrawerField label="Colour" hint="Used on the calendar." {...field('colorCode')}>
                <div className="shift-colour">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.colorCode) ? form.colorCode : '#000000'}
                    onChange={(e) => set('colorCode', e.target.value)}
                    aria-label="Pick a colour"
                  />
                  <input
                    {...control('colorCode', true)}
                    className="ui-input"
                    value={form.colorCode}
                    maxLength={7}
                    onChange={(e) => set('colorCode', e.target.value)}
                  />
                </div>
              </FormDrawerField>
              <FormDrawerField
                label="Description"
                full
                icon={<FileText size={15} />}
                {...field('description')}
              >
                <textarea
                  {...control('description')}
                  className="ui-textarea"
                  rows={2}
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="e.g. Covers the ICU and emergency desk overnight"
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Clock size={13} />} title="Timing">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Start time"
                required
                icon={<LogIn size={15} />}
                {...field('startTime')}
              >
                <input
                  {...control('startTime')}
                  type="time"
                  className="ui-input"
                  aria-required="true"
                  value={form.startTime}
                  onChange={(e) => set('startTime', e.target.value)}
                />
              </FormDrawerField>
              <FormDrawerField
                label="End time"
                required
                icon={<LogOut size={15} />}
                hint="At or before the start time = ends the next day."
                {...field('endTime')}
              >
                <input
                  {...control('endTime', true)}
                  type="time"
                  className="ui-input"
                  aria-required="true"
                  value={form.endTime}
                  onChange={(e) => set('endTime', e.target.value)}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Break (minutes)"
                icon={<Coffee size={15} />}
                {...field('breakMinutes')}
              >
                <input
                  {...control('breakMinutes')}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={600}
                  className="ui-input"
                  value={form.breakMinutes}
                  onChange={(e) => set('breakMinutes', e.target.value)}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Late grace (minutes)"
                icon={<Timer size={15} />}
                hint="Check-ins after this are marked late."
                {...field('gracePeriodMinutes')}
              >
                <input
                  {...control('gracePeriodMinutes', true)}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={240}
                  className="ui-input"
                  value={form.gracePeriodMinutes}
                  onChange={(e) => set('gracePeriodMinutes', e.target.value)}
                />
              </FormDrawerField>
            </div>
            {timing && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-medium text-slate-500">Duration</div>
                  <div className="text-sm font-semibold text-slate-800">
                    {minutesLabel(timing.duration)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-medium text-slate-500">Working time</div>
                  <div
                    className={
                      timing.working > 0
                        ? 'text-sm font-semibold text-slate-800'
                        : 'text-sm font-semibold text-rose-600'
                    }
                  >
                    {minutesLabel(Math.max(timing.working, 0))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-[11px] font-medium text-slate-500">Type</div>
                  <div className="flex items-center gap-1 text-sm font-semibold text-slate-800">
                    {timing.overnight ? (
                      <>
                        <Moon size={13} className="text-violet-600" aria-hidden="true" /> Overnight
                      </>
                    ) : (
                      'Same day'
                    )}
                  </div>
                </div>
              </div>
            )}
          </FormDrawerSection>

          <FormDrawerSection icon={<Users size={13} />} title="Who can work it">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Applicable roles"
                hint="Leave empty to allow every role."
                full
                {...field('applicableRoles')}
              >
                <Select
                  id={`${uid}-applicableRoles`}
                  prefix={<IdCard size={15} className="text-slate-400" />}
                  mode="tags"
                  className="w-full"
                  value={form.applicableRoles}
                  onChange={(v: string[]) => set('applicableRoles', v)}
                  options={(meta?.roles ?? []).map((r) => ({ value: r, label: r }))}
                  placeholder="All roles"
                  aria-label="Applicable roles"
                />
              </FormDrawerField>
              <FormDrawerField label="Department" {...field('department')}>
                <SearchableSelect
                  id={`${uid}-department`}
                  aria-label="Department"
                  value={form.department}
                  onChange={(v) => set('department', v)}
                  options={[
                    { value: '', label: 'Any department' },
                    ...(meta?.departments ?? []).map((d) => ({ value: d, label: d })),
                  ].map((o) => ({ ...o, icon: <Network size={15} className="text-slate-400" /> }))}
                  placeholder="Any department"
                  isSet={false}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Branch"
                hint="Limits the shift to people of that branch."
                {...field('branchId')}
              >
                <SearchableSelect
                  id={`${uid}-branchId`}
                  aria-label="Branch"
                  value={form.branchId}
                  onChange={(v) => set('branchId', v)}
                  options={[
                    { value: '', label: 'All branches' },
                    ...(meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name })),
                  ].map((o) => ({
                    ...o,
                    icon: <Building2 size={15} className="text-slate-400" />,
                  }))}
                  placeholder="All branches"
                  isSet={false}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<CircleCheck size={13} />} title="Status">
            <FormStatusCards
              active={form.isActive}
              onChange={(v) => set('isActive', v)}
              activeText="Can be assigned to people."
              inactiveText="Kept in the list, but can’t be newly assigned."
            />
          </FormDrawerSection>
        </div>

        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">Fields marked * are required.</span>
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
              {saving ? 'Saving…' : shift ? 'Save shift' : 'Create shift'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
