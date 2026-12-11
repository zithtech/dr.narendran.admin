import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { CopyableCode } from './ui/CopyableCode';
import { cx } from './ui/primitives';

/** Cells, buttons and card shared by the Operations lists, e.g. Pharmacy and Orders. */

/** A value with a smaller line under it; long texts are cut off and shown in full on hover. */
export function TwoLineCell({
  main,
  sub,
  empty = '—',
  className = 'max-w-40 2xl:max-w-56',
}: {
  main: string | null | undefined;
  sub?: string | null | undefined;
  /** Shown when there is no `main`. */
  empty?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      {main ? (
        <div className="truncate font-medium text-slate-900" title={main}>
          {main}
        </div>
      ) : (
        <span className="ui-muted">{empty}</span>
      )}
      {sub && (
        <div className="ui-cell-sub truncate" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}

/** A row or card button; `text` makes it a labelled one. Never triggers the row itself. */
export function RecordAction({
  icon: Icon,
  label,
  text,
  onClick,
  iconClassName,
}: {
  icon: LucideIcon;
  /** Accessible name and tooltip. */
  label: string;
  text?: string;
  onClick: () => void;
  iconClassName?: string | undefined;
}) {
  return (
    <button
      type="button"
      className={cx(
        'ui-tap inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold whitespace-nowrap text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
        text ? 'px-2' : 'w-7',
      )}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={label}
      aria-label={label}
    >
      <Icon size={12} className={iconClassName} aria-hidden="true" />
      {text}
    </button>
  );
}

export interface RecordCardDetail {
  label: string;
  value: ReactNode;
  sub?: string | undefined;
}

/** One record in the Cards view; the same build as NetworkCard, for records without an address. */
export function RecordCard({
  testId,
  icon: Icon,
  name,
  code,
  codeLabel = 'code',
  sub,
  badge,
  details,
  children,
  footer,
  actions,
  selection,
  isActive = false,
  onOpen,
}: {
  testId: string;
  icon: LucideIcon;
  name: string;
  code?: string | null | undefined;
  /** What the copy button copies, e.g. "medicine code". */
  codeLabel?: string;
  sub?: string | null | undefined;
  badge: ReactNode;
  /** Boxes under the name, two in a row. */
  details: RecordCardDetail[];
  children?: ReactNode;
  footer: string;
  actions: ReactNode;
  /** Left out when rows cannot be selected. */
  selection?: { checked: boolean; onToggle: () => void } | undefined;
  /** The record whose details are open. */
  isActive?: boolean;
  onOpen?: (() => void) | undefined;
}) {
  return (
    // The buttons inside are the keyboard route; the card is a bigger click target.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-testid={testId}
      className={cx(
        'flex w-full min-w-0 flex-col justify-between space-y-3 rounded-xl border bg-white p-3.5 shadow-2xs transition-colors',
        onOpen && 'cursor-pointer',
        isActive || selection?.checked
          ? 'border-blue-500 ring-1 ring-blue-200'
          : 'border-slate-200/90 hover:border-slate-300',
      )}
      onClick={onOpen}
    >
      <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {selection && (
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300"
                checked={selection.checked}
                onChange={selection.onToggle}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Select ${name}`}
              />
            )}
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-200 bg-linear-to-br from-emerald-500 to-teal-600 text-white">
              <Icon size={17} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm" title={name}>
                {name}
              </h4>
              {code && (
                <div className="mt-0.5">
                  <CopyableCode
                    code={code}
                    label={codeLabel}
                    codeClassName="text-[10.5px] font-mono font-bold text-[#1447e6] bg-[#eff6ff] px-2 py-0.5 rounded border border-[#bedbff]/80"
                  />
                </div>
              )}
              {sub && (
                <span className="block truncate text-[11px] text-slate-500" title={sub}>
                  {sub}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">{badge}</div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px]">
          {details.map((d) => (
            <div key={d.label} className="min-w-0">
              <span className="block text-[10px] text-slate-500">{d.label}</span>
              <span
                className="block truncate font-medium text-slate-800"
                title={typeof d.value === 'string' ? d.value : undefined}
              >
                {d.value}
              </span>
              {d.sub && (
                <span className="block truncate text-[10px] text-slate-500" title={d.sub}>
                  {d.sub}
                </span>
              )}
            </div>
          ))}
        </div>

        {children}
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <span className="text-[10px] text-slate-500">{footer}</span>
        <div className="flex flex-wrap items-center gap-1">{actions}</div>
      </div>
    </div>
  );
}
