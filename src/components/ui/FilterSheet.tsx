import { ListFilter, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { cx } from './primitives';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** Number of active filters, shown in the title. */
  activeCount?: number;
  onReset?: () => void;
  resetDisabled?: boolean;
  /** Label of the confirm button, e.g. "Show 11 doctors". */
  applyLabel?: string;
  children: ReactNode;
  id?: string;
}

/**
 * Mobile bottom sheet that hosts a page's filter controls. Filters apply live,
 * so the footer button only closes the sheet. Esc, the backdrop and the close
 * button all dismiss it; focus is trapped inside and restored to the trigger.
 */
export function FilterSheet({
  open,
  onClose,
  title = 'Filters',
  activeCount = 0,
  onReset,
  resetDisabled,
  applyLabel = 'Show results',
  children,
  id,
}: FilterSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Held in a ref so an inline onClose doesn't re-run the focus effect each render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Let an open dropdown inside the sheet close itself first.
        if (e.defaultPrevented) return;
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      // Only trap while focus is inside the sheet (portal menus manage their own focus).
      if (!panel.contains(document.activeElement)) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (n) => n.offsetParent !== null || n === document.activeElement,
      );
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    // Backdrop click is a pointer convenience; Esc and the Close button are the keyboard paths.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-900/45 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="filter-sheet-backdrop"
    >
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl outline-none"
        data-testid="filter-sheet"
      >
        {/* Grab handle (decorative) */}
        <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-slate-200" />
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 pb-3">
          <h2 id={titleId} className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ListFilter size={15} className="text-slate-500" aria-hidden="true" />
            {title}
            {activeCount > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                {activeCount}
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="ui-tap inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            aria-label="Close filters"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4">
          {children}
        </div>

        <div className="flex items-center gap-2 border-t border-slate-100 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={resetDisabled}
              className={cx(
                'inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold transition-colors',
                resetDisabled
                  ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 flex-[2] cursor-pointer items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {applyLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
