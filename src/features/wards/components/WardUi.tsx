import { Eye, type LucideIcon, Pencil, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';

import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../../components/ui/SearchableSelect';
import { getErrorMessage } from '../../../utils/errors';

export interface WardStat {
  label: string;
  value: number;
  icon: LucideIcon;
}

/** Summary cards above a list; shows a dash until the numbers have loaded. */
export function StatCards({ stats, ready }: { stats: WardStat[]; ready: boolean }) {
  return (
    <div
      className={cx(
        'grid shrink-0 grid-cols-2 gap-2.5',
        stats.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4',
      )}
    >
      {stats.map(({ label, value, icon: Icon }) => (
        <div key={label} className="ui-dash-stat-card" style={{ cursor: 'default' }}>
          <div className="ui-dash-stat-label-wrap">
            <Icon size={17} strokeWidth={2} className="ui-dash-stat-icon" />
            <span className="ui-dash-stat-title">{label}</span>
          </div>
          <span className="ui-dash-stat-value">{ready ? value : '—'}</span>
        </div>
      ))}
    </div>
  );
}

/** A labelled dropdown; not a <label>, so a click on the open menu is not redirected. */
export function SelectField({
  label,
  required = false,
  hint,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  loading = false,
  emptyText,
}: {
  label: string;
  required?: boolean;
  hint?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  emptyText?: string;
}) {
  return (
    <div className="ui-field">
      <span className="ui-field-label">
        {label}
        {required && <em>*</em>}
      </span>
      <SearchableSelect
        aria-label={label}
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        loading={loading}
        emptyText={emptyText}
      />
      {hint && <span className="ui-field-hint">{hint}</span>}
    </div>
  );
}

/** Drawer form shell: shows the first problem, blocks double submits, reports API errors. */
export function WardFormDrawer({
  title,
  description,
  submitLabel,
  loadError,
  validate,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description: string;
  submitLabel: string;
  /** Problem loading the form's dropdowns. */
  loadError?: string;
  /** First problem with the form, or null when it can be saved. */
  validate: () => string | null;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = validate();
    setError(problem ?? '');
    if (problem) return;
    setSaving(true);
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
      title={title}
      description={description}
      variant="drawer"
    >
      <form
        onSubmit={(e) => {
          void submit(e);
        }}
        noValidate
        style={{ display: 'contents' }}
      >
        <div className="ui-modal-body">
          {shown && <Alert>{shown}</Alert>}
          {children}
        </div>
        <div className="ui-modal-foot">
          <button type="button" className="ui-btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
            {saving ? 'Saving…' : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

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
        'flex h-full min-w-0 flex-col gap-2.5 rounded-xl border bg-white p-3.5 text-xs shadow-2xs',
        selected ? 'border-blue-400 ring-1 ring-blue-300' : 'border-slate-200/90',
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
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600">
          <Icon size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onView}
            className="cursor-pointer text-left text-sm font-semibold break-words text-slate-900 hover:text-blue-600"
          >
            {name}
          </button>
          <div className="truncate text-[11.5px] text-slate-500">{subtitle}</div>
        </div>
        {status}
      </div>
      <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-2.5">
        {details.map((d) => (
          <div key={d.label} className="min-w-0">
            <dt className="text-[10.5px] text-slate-400">{d.label}</dt>
            <dd className="m-0 font-medium break-words text-slate-700">{d.value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex items-center justify-end gap-1 border-t border-slate-100 pt-2">
        <RowAction label={`View ${name}`} title="View" icon={Eye} onClick={onView} />
        {onEdit && <RowAction label={`Edit ${name}`} title="Edit" icon={Pencil} onClick={onEdit} />}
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
  );
}
