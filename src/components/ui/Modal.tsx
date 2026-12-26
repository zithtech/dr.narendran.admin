import { AlertCircle, Trash2, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cx } from './primitives';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** 'drawer' slides in from the right at full height instead of centering. */
  variant?: 'dialog' | 'drawer';
  className?: string;
  zIndex?: number | undefined;
  /** Buttons at the top right of the header, before Close, e.g. the main action of a list. */
  headerActions?: ReactNode;
  children: ReactNode;
}

/**
 * Centered dialog. Esc and a click on the backdrop close it; the body scrolls
 * while header and footer stay put. Children render the body/footer so a form
 * can wrap both and keep the submit button inside it.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  variant = 'dialog',
  className,
  zIndex,
  headerActions,
  children,
}: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    // Backdrop click is a mouse shortcut only; keyboard users close with Esc (above).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className={cx('ui-overlay', variant === 'drawer' && 'is-drawer')}
      style={zIndex !== undefined ? { zIndex } : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cx('ui-modal', `is-${size}`, variant === 'drawer' && 'is-drawer', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="ui-modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {headerActions ? (
            <div className="ui-modal-head-actions">
              {headerActions}
              <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
          ) : (
            <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

export function Field({
  label,
  required = false,
  hint,
  full = false,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={cx('ui-field', full && 'is-full')}>
      <span className="ui-field-label">
        {label}
        {required && <em>*</em>}
      </span>
      {children}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ui-section">
      <div className="ui-section-title">{title}</div>
      {children}
    </section>
  );
}

export function StatusSegment({
  value,
  onChange,
}: {
  value: 'ACTIVE' | 'INACTIVE';
  onChange: (value: 'ACTIVE' | 'INACTIVE') => void;
}) {
  return (
    <div className="ui-segment" role="radiogroup" aria-label="Status">
      {(['ACTIVE', 'INACTIVE'] as const).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          className={value === s ? 'is-on' : ''}
          onClick={() => onChange(s)}
        >
          {s === 'ACTIVE' ? 'Active' : 'Inactive'}
        </button>
      ))}
    </div>
  );
}

export function SwitchRow({
  checked,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  description: string;
}) {
  return (
    // The label's text lives in <strong>; the checkbox also carries it as aria-label.

    <label className="ui-switch-row">
      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      <input
        type="checkbox"
        className="ui-switch"
        aria-label={title}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  message: ReactNode;
  /** What the user should know before confirming, in a red strip below the message. */
  warning?: ReactNode;
  /** Icon beside the title; a bin unless given. */
  icon?: ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

/** Replaces `window.confirm` for destructive actions. */
export function ConfirmDialog({
  open,
  title,
  message,
  warning,
  icon = <Trash2 size={18} />,
  confirmLabel = 'Delete',
  onConfirm,
  onClose,
}: ConfirmProps) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async () => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      size="sm"
      className="ui-form-drawer is-danger ui-confirm"
      title={
        <span className="ui-form-drawer-title">
          <span className="ui-form-drawer-icon" aria-hidden="true">
            {icon}
          </span>
          <span className="ui-form-drawer-name">{title}</span>
        </span>
      }
    >
      <div className="ui-modal-body">
        {/* One element, so that names in bold stay inside the sentence. */}
        <div className="ui-confirm-message">{message}</div>
        {warning && (
          <div className="ui-confirm-warning">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{warning}</span>
          </div>
        )}
      </div>
      <div className="ui-modal-foot">
        <button type="button" className="ui-btn" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="ui-btn ui-btn-danger"
          onClick={() => {
            void run();
          }}
          disabled={busy}
        >
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
