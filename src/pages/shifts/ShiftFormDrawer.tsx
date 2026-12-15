import { App, Select } from 'antd';
import { Clock, Moon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Field, Modal, Section, StatusSegment } from '../../components/ui/Modal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { hhmm, minutesLabel, type Shift, SHIFT_CATEGORIES, type ShiftMeta, titleCase } from './shiftTypes';
import { FormDrawerTitle } from './shiftUi';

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
    category: (SHIFT_CATEGORIES as readonly string[]).includes(s.shift_type) ? s.shift_type : 'CUSTOM',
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

export default function ShiftFormDrawer({
  open,
  shift,
  meta,
  onClose,
  onSaved,
}: {
  open: boolean;
  shift: Shift | null;
  meta: ShiftMeta | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the form each time the drawer opens (adjusting state during render, not in an effect).
  const [openedWith, setOpenedWith] = useState<{ open: boolean; shift: Shift | null }>({ open: false, shift: null });
  if (openedWith.open !== open || (open && openedWith.shift !== shift)) {
    setOpenedWith({ open, shift });
    if (open) {
      setForm(shift ? fromShift(shift) : EMPTY);
      setError(null);
    }
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const timing = useMemo(() => {
    const s = toMinutes(form.startTime);
    const e = toMinutes(form.endTime);
    if (s == null || e == null) return null;
    const overnight = e <= s;
    const duration = overnight ? e + 1440 - s : e - s;
    return { overnight, duration, working: duration - toInt(form.breakMinutes) };
  }, [form.startTime, form.endTime, form.breakMinutes]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim() || !form.startTime || !form.endTime) {
      setError('Name, code, start time and end time are required.');
      return;
    }
    if (timing && timing.working <= 0) {
      setError('The break must be shorter than the shift.');
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      ...form,
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      breakMinutes: toInt(form.breakMinutes),
      gracePeriodMinutes: toInt(form.gracePeriodMinutes),
      description: form.description.trim() || null,
      department: form.department.trim() || null,
      branchId: form.branchId || null,
    };
    try {
      if (shift) await api.put(`shifts/${shift.id}`, body);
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
      className="shift-form"
      title={
        <FormDrawerTitle
          icon={<Clock size={19} />}
          title={shift ? `Edit ${shift.name}` : 'New shift'}
          subtitle="These timings drive attendance, the calendar and every assignment."
        />
      }
    >
      <form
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
          {shift.active_assignments} active assignment(s) use this shift. Changes apply to future days; attendance already
          recorded keeps the timings it was recorded with.
        </div>
      )}

      <Section title="Details">
        <div className="ui-grid-2">
          <Field label="Shift name" required>
            <input className="ui-input" value={form.name} maxLength={100} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Night Duty" />
          </Field>
          <Field label="Code" required hint="Letters, numbers, - and _">
            <input
              className="ui-input"
              value={form.code}
              maxLength={30}
              onChange={(e) => set('code', e.target.value.toUpperCase())}
              placeholder="e.g. NIGHT-A"
            />
          </Field>
          <Field label="Category" required>
            <SearchableSelect
              aria-label="Category"
              value={form.category}
              onChange={(v) => set('category', v || 'CUSTOM')}
              options={SHIFT_CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))}
              searchable={false}
            />
          </Field>
          <Field label="Colour" hint="Used on the calendar.">
            <div className="flex items-center gap-2">
              <input type="color" className="ui-input" style={{ width: 52, flexShrink: 0 }} value={form.colorCode} onChange={(e) => set('colorCode', e.target.value)} aria-label="Colour" />
              <input
                className="ui-input font-mono"
                value={form.colorCode}
                maxLength={7}
                onChange={(e) => set('colorCode', e.target.value)}
                aria-label="Colour hex code"
              />
            </div>
          </Field>
          <Field label="Description" full>
            <textarea className="ui-textarea" rows={2} maxLength={500} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section title="Timing">
        <div className="ui-grid-2">
          <Field label="Start time" required>
            <input type="time" className="ui-input" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} />
          </Field>
          <Field label="End time" required hint="At or before the start time = ends the next day.">
            <input type="time" className="ui-input" value={form.endTime} onChange={(e) => set('endTime', e.target.value)} />
          </Field>
          <Field label="Break (minutes)">
            <input type="number" inputMode="numeric" min={0} max={600} className="ui-input" value={form.breakMinutes} onChange={(e) => set('breakMinutes', e.target.value)} />
          </Field>
          <Field label="Late grace (minutes)" hint="Check-ins after this are marked late.">
            <input type="number" inputMode="numeric" min={0} max={240} className="ui-input" value={form.gracePeriodMinutes} onChange={(e) => set('gracePeriodMinutes', e.target.value)} />
          </Field>
        </div>
        {timing && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">Duration</div>
              <div className="text-sm font-semibold text-slate-800">{minutesLabel(timing.duration)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">Working time</div>
              <div className={timing.working > 0 ? 'text-sm font-semibold text-slate-800' : 'text-sm font-semibold text-rose-600'}>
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
      </Section>

      <Section title="Who can work it">
        <div className="ui-grid-2">
          <Field label="Applicable roles" hint="Leave empty to allow every role." full>
            <Select
              mode="tags"
              className="w-full"
              value={form.applicableRoles}
              onChange={(v: string[]) => set('applicableRoles', v)}
              options={(meta?.roles ?? []).map((r) => ({ value: r, label: r }))}
              placeholder="All roles"
              aria-label="Applicable roles"
            />
          </Field>
          <Field label="Department">
            <SearchableSelect
              aria-label="Department"
              value={form.department}
              onChange={(v) => set('department', v)}
              options={[{ value: '', label: 'Any department' }, ...(meta?.departments ?? []).map((d) => ({ value: d, label: d }))]}
              placeholder="Any department"
            />
          </Field>
          <Field label="Branch" hint="Limits the shift to people of that branch.">
            <SearchableSelect
              aria-label="Branch"
              value={form.branchId}
              onChange={(v) => set('branchId', v)}
              options={[{ value: '', label: 'All branches' }, ...(meta?.branches ?? []).map((b) => ({ value: b.id, label: b.name }))]}
              placeholder="All branches"
            />
          </Field>
        </div>
      </Section>

      <Section title="Status">
        <StatusSegment value={form.isActive ? 'ACTIVE' : 'INACTIVE'} onChange={(v) => set('isActive', v === 'ACTIVE')} />
      </Section>
        </div>

        <div className="ui-modal-foot">
          <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
            {saving ? 'Saving…' : shift ? 'Save shift' : 'Create shift'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
