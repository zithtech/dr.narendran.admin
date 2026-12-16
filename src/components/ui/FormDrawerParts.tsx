import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from './primitives';

/**
 * Pieces shared by the form drawers: `<Modal variant="drawer" className="ui-form-drawer">`.
 * Add `is-danger` to the class for a red accent (blocking, removing). Styles: ui.css.
 */
export function FormDrawerTitle({
  icon,
  title,
  subtitle,
}: {
  icon: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
}) {
  return (
    <span className="ui-form-drawer-title">
      <span className="ui-form-drawer-icon" aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className="ui-form-drawer-name">{title}</span>
        <span className="ui-form-drawer-sub">{subtitle}</span>
      </span>
    </span>
  );
}

export function FormDrawerSection({
  icon,
  title,
  extra,
  children,
}: {
  icon: ReactNode;
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ui-form-card">
      <div className="ui-form-card-head">
        <span className="ui-form-card-badge" aria-hidden="true">
          {icon}
        </span>
        <h3>{title}</h3>
        {extra && <div className="ui-form-card-extra">{extra}</div>}
      </div>
      {children}
    </section>
  );
}

/**
 * A labelled field: grey icon inside the input, hint below, replaced by the error when there
 * is one. Give the control `id={htmlFor}`; the note below it has the id `${htmlFor}-note`.
 */
export function FormDrawerField({
  label,
  htmlFor,
  icon,
  required = false,
  hint,
  error,
  full = false,
  children,
}: {
  label: string;
  htmlFor: string;
  icon?: ReactNode;
  required?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cx('ui-form-field', full && 'is-wide', error && 'has-error')}>
      <label className="ui-form-label" htmlFor={htmlFor}>
        {label}
        {required && (
          <span className="ui-form-required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {icon ? (
        <div className="ui-form-control">
          <span className="ui-form-control-icon" aria-hidden="true">
            {icon}
          </span>
          {children}
        </div>
      ) : (
        children
      )}
      {error ? (
        <div className="ui-form-error" id={`${htmlFor}-note`} role="alert">
          <AlertCircle size={12} aria-hidden="true" />
          {error}
        </div>
      ) : (
        hint && (
          <div className="ui-form-hint" id={`${htmlFor}-note`}>
            {hint}
          </div>
        )
      )}
    </div>
  );
}

/** Active / Inactive as two cards, each saying what it means. */
export function FormStatusCards({
  active,
  onChange,
  activeText,
  inactiveText,
}: {
  active: boolean;
  onChange: (active: boolean) => void;
  activeText: string;
  inactiveText: string;
}) {
  return (
    <div className="ui-form-grid" role="group" aria-label="Status">
      {[true, false].map((option) => (
        <button
          key={String(option)}
          type="button"
          aria-pressed={active === option}
          className="ui-form-status"
          onClick={() => onChange(option)}
        >
          <span className={cx('ui-form-status-dot', option && 'is-active')} aria-hidden="true" />
          <span>
            <strong>{option ? 'Active' : 'Inactive'}</strong>
            <span>{option ? activeText : inactiveText}</span>
          </span>
          {active === option && <CheckCircle2 size={16} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
