import { CheckCircle2, Eye, Loader2, type LucideIcon, Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';

import { RecordAction, TwoLineCell } from '../../../components/RecordCard';
import { FormDrawerTitle } from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../../components/ui/SearchableSelect';
import { getErrorMessage } from '../../../utils/errors';

/* ───────────────────────────── List cells ───────────────────────────── */

/** "2 of 4 free" over a bar showing how full the room is. */
export function OccupancyCell({
  total,
  occupied,
  available,
  note,
}: {
  total: number;
  occupied: number;
  available: number;
  /** Shown under the bar, e.g. the room's capacity. */
  note?: string;
}) {
  if (total === 0) {
    return <TwoLineCell main={null} empty="No beds" sub={note ?? 'Add beds to book'} />;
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
      {note && <div className="ui-cell-sub mt-0.5">{note}</div>}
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

/**
 * The buttons of a card in the Cards view, as on Client Portals: View, the record's own
 * actions, then Edit and Delete. Each is left out when it is not allowed.
 */
export function CardActions({
  name,
  onView,
  onEdit,
  onDelete,
  children,
}: {
  name: string;
  onView: () => void;
  onEdit?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  children?: ReactNode;
}) {
  return (
    <>
      <RecordAction icon={Eye} label={`View ${name}`} text="View" onClick={onView} />
      {children}
      {onEdit && <RecordAction icon={Pencil} label={`Edit ${name}`} onClick={onEdit} />}
      {onDelete && (
        <RecordAction
          icon={Trash2}
          label={`Delete ${name}`}
          iconClassName="text-rose-600"
          onClick={onDelete}
        />
      )}
    </>
  );
}
