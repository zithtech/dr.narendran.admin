import { ArrowLeft, ChevronDown, type LucideIcon, X } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { headerButtonClass } from './PageHeader';
import { cx } from './primitives';

/**
 * Building blocks of DataView's `layout="workspace"`: one dense, flat page with a title
 * row, a toolbar row (search, filters, columns) and the table straight below.
 */

/* ───────────────────────── Row 1: title + page actions ───────────────────────── */

export interface BackLink {
  label: string;
  onClick: () => void;
}

export function WorkspaceHeader({
  title,
  subtitle,
  icon: Icon,
  back,
  tag,
  count,
  syncedLabel,
  actions,
  primaryAction,
  plainTitle = false,
}: {
  title: string;
  subtitle?: string | undefined;
  icon: LucideIcon;
  /** Leads back to the list this page belongs to. */
  back?: BackLink | undefined;
  /** Small tag after the title. */
  tag?: string | undefined;
  /** Total records, shown as a pill beside the title. Null while loading. */
  count: number | null;
  syncedLabel: string;
  actions: ReactNode;
  primaryAction?: ReactNode;
  /** No icon, an accent count pill, and the sync time beside the title. */
  plainTitle?: boolean | undefined;
}) {
  return (
    <header className="ui-busy-keep flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-100 px-2.5 py-1.5">
      <div className="flex min-w-0 flex-1 items-center gap-2" title={subtitle}>
        {back && (
          <button
            type="button"
            className={headerButtonClass.secondary}
            onClick={back.onClick}
            aria-label={`Back to ${back.label}`}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span className="hidden sm:inline">{back.label}</span>
          </button>
        )}
        {!plainTitle && (
          <span
            className={cx(
              'h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600',
              // Beside a back button the title needs the room on phones.
              back ? 'hidden sm:inline-flex' : 'inline-flex',
            )}
          >
            <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
          </span>
        )}
        <h1 className="truncate text-[15px] leading-tight font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        {tag && (
          <span className="hidden shrink-0 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 sm:inline">
            {tag}
          </span>
        )}
        {count !== null && (
          <span
            className={cx(
              'shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-none font-semibold tabular-nums',
              plainTitle ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600',
            )}
            data-testid="workspace-count"
          >
            {count.toLocaleString()}
          </span>
        )}
        {plainTitle && (
          <span className="hidden truncate text-[11.5px] text-slate-500 sm:inline">
            {syncedLabel}
          </span>
        )}
      </div>

      {primaryAction && <div className="shrink-0 md:order-last">{primaryAction}</div>}

      <div
        className="ui-page-actions ui-scroll-x flex w-full min-w-0 items-center gap-1.5 py-0.5 md:w-auto"
        role="toolbar"
        aria-label={`${title} actions`}
      >
        {/* Right before the Refresh button, which comes first in `actions`. */}
        {!plainTitle && (
          <span className="mr-0.5 hidden text-[11px] whitespace-nowrap text-slate-500 min-[1360px]:inline">
            {syncedLabel}
          </span>
        )}
        {actions}
      </div>
    </header>
  );
}

/* ───────────────────────── Toolbar popover ───────────────────────── */

export interface ToolbarPopoverProps {
  label: string;
  icon: LucideIcon;
  /** Small count beside the label, e.g. active filters or "9 of 11". */
  badge?: string | number | undefined;
  /** Highlights the trigger, e.g. while filters are applied. */
  active?: boolean;
  width: number;
  /** Keeps the label and badge on phones, where other triggers show only their icon. */
  labelOnPhones?: boolean;
  children: (close: () => void) => ReactNode;
}

/** Height a panel needs to show its header, list and footer. */
const PHONE_PANEL_HEIGHT = 490;

/**
 * Toolbar button that opens a panel under it. The panel is portalled so the
 * list's scroll boxes never clip it. Esc and outside clicks close it.
 */
export function ToolbarPopover({
  label,
  icon: Icon,
  badge,
  active = false,
  width,
  labelOnPhones = false,
  children,
}: ToolbarPopoverProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>({});
  const [isTeal, setIsTeal] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      // Portalled out of the page, so the page's accent has to be carried over.
      setIsTeal(trigger.closest('.ui-theme-teal') !== null);
      const gutter = 8;
      const panelWidth = Math.min(width, window.innerWidth - gutter * 2);
      const below = rect.bottom + 4;
      // Phones: little room is left under the toolbar, so the panel moves up over it.
      const top =
        window.innerWidth < 768
          ? Math.max(gutter, Math.min(below, window.innerHeight - PHONE_PANEL_HEIGHT - gutter))
          : below;
      setPosition({
        top,
        left: Math.max(gutter, Math.min(rect.left, window.innerWidth - panelWidth - gutter)),
        width: panelWidth,
        maxHeight: Math.max(200, window.innerHeight - top - gutter),
        // Portalled to <body>, whose font differs from the admin pages'.
        fontFamily: getComputedStyle(trigger).fontFamily,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, width]);

  useEffect(() => {
    if (!open) return undefined;
    const trigger = triggerRef.current;
    panelRef.current?.focus();

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      // Option lists of selects inside the panel are portalled to <body>.
      if (target.closest('.ui-searchable-menu')) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // An open select inside the panel handles the first Esc itself.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      // The focused element went away with the panel: continue from its button.
      if (document.activeElement === document.body) trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={cx(
          'ui-tap inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
          labelOnPhones && 'max-md:h-10',
          active || open
            ? 'border-blue-200 bg-blue-50 text-blue-700'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
        )}
      >
        <Icon size={13} aria-hidden="true" />
        {/* Phones: icon only, so the search box keeps its width. */}
        <span className={cx(!labelOnPhones && 'max-md:sr-only')}>{label}</span>
        {badge !== undefined && (
          <span
            className={cx(
              'rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums',
              !labelOnPhones && 'max-md:hidden',
              active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600',
            )}
          >
            {badge}
          </span>
        )}
        <ChevronDown
          size={12}
          className={cx(
            'text-slate-400 transition-transform',
            !labelOnPhones && 'max-md:hidden',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={position}
            className={cx(
              'fixed z-[900] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl outline-none',
              isTeal && 'ui-theme-teal',
            )}
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </>
  );
}

/* ───────────────────────── Applied filters strip ───────────────────────── */

export interface FilterChip {
  id: string;
  label: string;
  value: string;
  onRemove: () => void;
}

/** "Showing 12 of 206 …" plus one removable chip per applied filter. */
export function AppliedFilters({
  chips,
  summary,
  onClearAll,
}: {
  chips: FilterChip[];
  summary: ReactNode;
  onClearAll: () => void;
}) {
  return (
    <div
      className="flex min-w-0 shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/60 px-2.5 py-1 text-[11px] text-slate-600"
      role="group"
      aria-label="Applied filters"
    >
      <span className="mr-1 whitespace-nowrap">{summary}</span>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pr-0.5 pl-2"
        >
          <span className="truncate">
            <span className="font-semibold text-blue-700">{chip.label}</span> · {chip.value}
          </span>
          <button
            type="button"
            onClick={chip.onRemove}
            aria-label={`Remove ${chip.label} filter`}
            className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X size={11} aria-hidden="true" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="cursor-pointer rounded px-1.5 py-0.5 font-semibold text-blue-700 hover:bg-blue-50"
      >
        Clear all
      </button>
    </div>
  );
}
