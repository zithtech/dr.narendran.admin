import { CheckCircle2, Eye, Loader2, type LucideIcon, Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';

import { PrimaryCell } from '../../../components/ui/DataView';
import { FormDrawerTitle } from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../../components/ui/SearchableSelect';
import { getErrorMessage } from '../../../utils/errors';

/* ───────────────────────────── List cells ───────────────────────────── */

/** First column of a list: the underlined name that opens the record, as on All Patients. */
export function WardNameCell({
  name,
  sub,
  onOpen,
}: {
  name: string;
  sub: ReactNode;
  onOpen: () => void;
}) {
  return (
    <PrimaryCell
      name={name}
      nameClassName="pb-0.5 text-sm underline decoration-slate-400 underline-offset-3 hover:decoration-current"
      sub={sub}
      onOpen={onOpen}
    />
  );
}

/** A value with a muted line under it, e.g. hospital over branch. */
export function TwoLineCell({ main, sub }: { main: ReactNode; sub: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate" style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
        {main}
      </div>
      <div className="ui-cell-sub truncate">{sub}</div>
    </div>
  );
}

/** "2 of 4 free" over a bar showing how full the room is. */
export function OccupancyCell({
  total,
  occupied,
  available,
}: {
  total: number;
  occupied: number;
  available: number;
}) {
  if (total === 0) {
    return <TwoLineCell main={<span className="ui-muted">No beds</span>} sub="Add beds to book" />;
  }
  const percent = Math.round((occupied / total) * 100);
  return (
    <div className="min-w-28">
      <div className="flex items-baseline justify-between gap-2">
        <span style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
          {available} of {total} free
        </span>
        <span className="ui-cell-sub tabular-nums">{percent}%</span>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"
        role="img"
        aria-label={`${occupied} of ${total} beds occupied`}
      >
        <div
          className={cx(
            'h-full rounded-full',
            percent >= 100 ? 'bg-rose-500' : percent >= 75 ? 'bg-amber-500' : 'bg-teal-500',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

/* ───────────────────────────── Form drawer ───────────────────────────── */

/** Problems with the form, keyed by field, in the order the fields appear. */
export type FieldErrors = Record<string, string>;

export interface WardFormKit {
  /** Id for the field's control, which its label points to. */
  id: (key: string) => string;
  /** Props for `FormDrawerField`: the label target and the error to show under it. */
  field: (key: string) => { htmlFor: string; error: string | undefined };
}

/**
 * Drawer form shell in the style of the other create/edit drawers: titled header, sections,
 * errors under each field after the first try to save, API errors on top, a sticky footer.
 */
export function WardFormDrawer({
  icon: Icon,
  title,
  subtitle,
  submitLabel,
  loadError,
  notice,
  validate,
  onSubmit,
  onClose,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  submitLabel: string;
  /** Problem loading the form's dropdowns. */
  loadError?: string;
  /** Shown above the sections, e.g. what cannot be changed and why. */
  notice?: ReactNode;
  validate: () => FieldErrors;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: (form: WardFormKit) => ReactNode;
}) {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  /** Field errors show after the first try to save, then follow what is entered. */
  const [showErrors, setShowErrors] = useState(false);
  const problems = validate();
  const errors = showErrors ? problems : {};

  const id = (key: string) => `${uid}-${key}`;
  const kit: WardFormKit = {
    id,
    field: (key) => ({ htmlFor: id(key), error: errors[key] }),
  };

  const focusField = (key: string) => {
    const control = formRef.current?.querySelector<HTMLElement>(`[id="${id(key)}"]`);
    // A dropdown's labelled element is a hidden <select>; focus the button people use instead.
    const target =
      control && control.tabIndex < 0
        ? control.closest('.ui-form-field')?.querySelector<HTMLElement>('button')
        : control;
    target?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const first = Object.keys(problems)[0];
    if (first) {
      setShowErrors(true);
      setError('');
      focusField(first);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSubmit();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Something went wrong. Please try again.'));
      setSaving(false);
    }
  };

  const shown = error || loadError;
  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer ui-theme-teal"
      title={<FormDrawerTitle icon={<Icon size={19} />} title={title} subtitle={subtitle} />}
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
          {shown && <Alert>{shown}</Alert>}
          {notice}
          {children(kit)}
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
              {saving ? 'Saving…' : submitLabel}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** A dropdown inside a `FormDrawerField`; `label` is its accessible name. */
export function WardSelect({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  icon,
  disabled = false,
  loading = false,
  emptyText,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder: string;
  /** Shown before each option. */
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  emptyText?: string;
}) {
  return (
    <SearchableSelect
      id={id}
      aria-label={label}
      value={value}
      onChange={onChange}
      options={icon ? options.map((o) => ({ ...o, icon: o.icon ?? icon })) : options}
      placeholder={placeholder}
      disabled={disabled}
      loading={loading}
      emptyText={emptyText}
      searchable={options.length > 6}
      isSet={false}
    />
  );
}

export interface ChoiceCard<V extends string> {
  value: V;
  label: string;
  text: string;
  /** Colour of the dot before the text. */
  dot: string;
  disabled?: boolean;
}

/** A status chosen from cards that each say what it means, like the Active / Inactive cards. */
export function ChoiceCards<V extends string>({
  id,
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  /** Lets a `FormDrawerField` label and error point at the group. */
  id?: string;
  label: string;
  value: V | '';
  onChange: (value: V) => void;
  options: ChoiceCard<V>[];
  disabled?: boolean;
}) {
  return (
    <div
      id={id}
      className={cx('ui-form-grid', options.length === 3 && 'sm:grid-cols-3!')}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          className="ui-form-status"
          disabled={disabled || option.disabled}
          onClick={() => onChange(option.value)}
        >
          <span
            className="ui-form-status-dot"
            style={{ background: option.dot }}
            aria-hidden="true"
          />
          <span>
            <strong>{option.label}</strong>
            <span>{option.text}</span>
          </span>
          {value === option.value && <CheckCircle2 size={16} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────── Actions & cards ───────────────────────────── */

const ACTION_TONE = {
  blue: 'hover:text-blue-600 hover:bg-blue-50',
  green: 'hover:text-emerald-600 hover:bg-emerald-50',
  red: 'hover:text-rose-600 hover:bg-rose-50',
} as const;

/** Icon button used in table rows and cards. */
export function RowAction({
  label,
  title,
  icon: Icon,
  tone = 'blue',
  onClick,
}: {
  /** Full accessible name, e.g. "Discharge Ravi". */
  label: string;
  /** Tooltip, e.g. "Discharge". */
  title: string;
  icon: LucideIcon;
  tone?: keyof typeof ACTION_TONE;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cx(
        'ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500',
        ACTION_TONE[tone],
      )}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={title}
    >
      <Icon size={14} aria-hidden="true" />
    </button>
  );
}

/** Card version of a row, used on phones and in the Cards view. */
export function WardCard({
  name,
  subtitle,
  icon: Icon,
  status,
  details,
  footnote,
  selected,
  onToggle,
  onView,
  onEdit,
  onDelete,
  actions,
}: {
  name: string;
  subtitle: string;
  icon: LucideIcon;
  status: ReactNode;
  details: { label: string; value: ReactNode }[];
  /** Muted line beside the buttons, e.g. when the record last changed. */
  footnote?: string;
  selected?: boolean;
  /** Shows the selection checkbox. */
  onToggle?: (() => void) | undefined;
  onView: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  actions?: ReactNode;
}) {
  return (
    <div
      className={cx(
        'flex h-full min-w-0 flex-col gap-2.5 rounded-xl border bg-white p-3.5 text-xs shadow-2xs transition-colors',
        selected
          ? 'border-teal-400 ring-1 ring-teal-300'
          : 'border-slate-200/90 hover:border-slate-300',
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {onToggle && (
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300"
            checked={Boolean(selected)}
            onChange={onToggle}
            aria-label={`Select ${name}`}
          />
        )}
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-teal-100 bg-teal-50 text-teal-600">
          <Icon size={17} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onView}
            className="cursor-pointer text-left text-sm font-semibold break-words text-slate-900 underline decoration-slate-300 underline-offset-3 hover:decoration-current"
          >
            {name}
          </button>
          <div className="truncate text-[11.5px] text-slate-500">{subtitle}</div>
        </div>
        {status}
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5">
        {details.map((d) => (
          <div key={d.label} className="min-w-0">
            <dt className="text-[10.5px] text-slate-400">{d.label}</dt>
            <dd className="m-0 font-medium break-words text-slate-700">{d.value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <span className="truncate text-[11px] text-slate-400">{footnote}</span>
        <div className="flex shrink-0 items-center gap-1">
          <RowAction label={`View ${name}`} title="View" icon={Eye} onClick={onView} />
          {onEdit && (
            <RowAction label={`Edit ${name}`} title="Edit" icon={Pencil} onClick={onEdit} />
          )}
          {actions}
          {onDelete && (
            <RowAction
              label={`Delete ${name}`}
              title="Delete"
              icon={Trash2}
              tone="red"
              onClick={onDelete}
            />
          )}
        </div>
      </div>
    </div>
  );
}
