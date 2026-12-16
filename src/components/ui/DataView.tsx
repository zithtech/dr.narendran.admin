import { App } from 'antd';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  FileSpreadsheet,
  ListFilter,
  type LucideIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';

import { usePermission } from '../../context/PermissionContext';
import type { Resource } from '../../hooks/useResource';
import type { ServerListQuery, ServerPaging } from '../../hooks/useServerResource';
import { timeAgo } from '../../lib/format';
import { useIsBelow } from '../../shared/layout/breakpoints';
import { getErrorMessage } from '../../utils/errors';
import { CARD_SCROLL } from './cardScrollLayout';
import { CommonPagination, type CsvValue, exportToCSV, PrimaryAvatarCell } from './CommonTable';
import { FilterSheet } from './FilterSheet';
import { ConfirmDialog } from './Modal';
import { headerButtonClass, PageHeader } from './PageHeader';
import { Alert, cx } from './primitives';
import { SearchableSelect } from './SearchableSelect';
import { ViewModeSwitcher } from './ViewModeSwitcher';

/** A dimension the list can be sliced by: shown in the left panel and the filter bar. */
export interface Facet<T> {
  id: string;
  /** Group heading in the panel, e.g. "Hospitals". */
  label: string;
  /** Placeholder option in the filter bar, e.g. "All hospitals". */
  allLabel: string;
  value: (item: T) => string | null | undefined;
  optionLabel?: (value: string) => string;
  /** Fixed option order (e.g. Active before Inactive). Defaults to count, descending. */
  order?: readonly string[];
  /** 'value-desc' sorts by raw value, newest first - for YYYY-MM month buckets. */
  sortBy?: 'count' | 'value-desc';
  /** Set false to keep a facet out of the left panel (filter bar only). */
  inPanel?: boolean;
}

export interface Column<T> {
  id: string;
  header: string;
  cell: (item: T) => ReactNode;
  sort?: (item: T) => string | number;
  width?: number | string;
  /**
   * Responsive priority: hide this column on viewports narrower than the given
   * breakpoint (e.g. 'lg' shows it from 1024px up). Low-priority columns drop
   * away on tablets instead of squeezing the important ones.
   */
  hideBelow?: 'md' | 'lg' | 'xl';
  /**
   * Value written to the CSV export for this column. Without it the export
   * uses the record field named by `id`, or, when there is none, the plain
   * text the cell shows.
   */
  exportValue?: (item: T) => CsvValue;
  /** Set false to leave the column (e.g. an action button) out of the CSV export. */
  export?: false;
  /** Same as `export: false` when false: the column holds only controls. */
  exportable?: boolean;
}

/** Fallback export text for a column without `exportValue`: the row field named by its id. */
function defaultExportValue(item: unknown, id: string): string {
  const val = (item as Record<string, unknown>)[id];
  if (val === undefined || val === null) return '';
  const text = (v: unknown): string =>
    v === null || v === undefined || typeof v === 'object'
      ? '' // objects have no meaningful flat text; never write "[object Object]"
      : String(v as string | number | boolean);
  if (Array.isArray(val)) {
    return val
      .map((v: unknown) => (v !== null && typeof v === 'object' && 'name' in v ? text(v.name) : text(v)))
      .filter(Boolean)
      .join('; ');
  }
  return text(val);
}

/**
 * Rejection reason for an `onDelete` handler whose own (second) confirmation the
 * user cancelled. DataView then treats that row as untouched: no "deleted" toast,
 * no error toast, no refresh, and the selection is kept.
 */
export class DeleteCancelledError extends Error {
  constructor() {
    super('Delete cancelled');
    this.name = 'DeleteCancelledError';
  }
}

/** Tailwind classes per breakpoint (literal strings so Tailwind generates them). */
const HIDE_BELOW_CLASS = {
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
  xl: 'hidden xl:table-cell',
} as const;

export interface DataViewTab {
  id: string;
  label: string;
  count?: number;
}

export interface DataViewProps<T extends { id: string }> {
  overline?: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  noun: string;
  nounPlural: string;
  /**
   * The rows. A resource from useServerResource (with `server`) is paged by the
   * API: `items` is then the current page, and DataView sends page, search,
   * filters and sort to the server instead of applying them itself.
   */
  resource: Resource<T> & { server?: ServerPaging<T> };
  /** Optional summary (e.g. stat cards) shown between the header and the list. */
  stats?: ReactNode;
  searchPlaceholder: string;
  searchFields: (item: T) => (string | null | undefined)[];
  facets: Facet<T>[];
  /** Optional quick filter tabs (e.g. All, Placed, Processing, Delivered) */
  tabs?: DataViewTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  tabFilter?: (item: T, activeTab: string) => boolean;
  /** Date used by the "Any time" preset and the date range. */
  dateOf?: (item: T) => string | null | undefined;
  dateLabel?: string;
  columns: Column<T>[];
  createLabel?: string;
  onCreate?: () => void;
  afterCreateAction?: ReactNode;
  onEdit?: (item: T) => void;
  onDelete?: (item: T) => Promise<unknown>;
  nameOf?: (item: T) => string;
  deleteWarning?: string;
  rowActions?: (item: T) => ReactNode;
  /** Keep default edit and delete actions visible even when rowActions is provided. */
  keepDefaultActions?: boolean;
  /** Makes the whole row clickable (e.g. to open a details drawer). */
  onRowClick?: (item: T) => void;
  /** Highlights the row whose details are currently open. */
  activeId?: string | null;
  /** Optional extra action buttons (e.g. Import Excel, Export Template) */
  extraActions?: ReactNode;
  /** Optional first row inside the list panel, above the filters (e.g. module tabs). */
  panelTop?: ReactNode;
  /** RBAC module slug */
  moduleSlug?: string;
  fallbackSlugs?: string[];
  /** Explicit RBAC permission overrides */
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
  /** Optional custom export action or label */
  onExport?: () => void;
  exportLabel?: string;
  /** Optional minimum table width (e.g. 720) to prevent column crunching on small screens */
  minTableWidth?: number | string | undefined;
  /** Optional opt-in Cards/Table view toggle across all viewports (used on Patients page) */
  enableDesktopCardView?: boolean;
  /** Where to place the desktop Cards/Table view toggle ('filterBar' default, or 'header' to the right of Refresh) */
  desktopViewModePlacement?: 'filterBar' | 'header';
  /** Optional custom mobile card renderer for row items */
  renderMobileCard?: (
    item: T,
    helpers: {
      isSel: boolean;
      toggleRow: () => void;
      onEdit?: (() => void) | undefined;
      onDelete?: (() => void) | undefined;
      isUpdateAllowed: boolean;
      isDeleteAllowed: boolean;
      showCheckCol: boolean;
    },
  ) => ReactNode;
}

type TimePreset = 'any' | 'today' | '7' | '30' | '90' | 'year' | 'custom';
const TIME_PRESETS: { value: TimePreset; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
  { value: 'custom', label: 'Custom range…' },
];
const SKELETON_ROWS = Array.from({ length: 7 }, (_, i) => i);
/** Shared empty selection; never mutated (updates always build a new Set). */
const NO_SELECTION = new Set<string>();

function presetStart(preset: TimePreset): number | null {
  const now = new Date();
  switch (preset) {
    case 'any':
    case 'custom':
      return null;
    case 'today':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    case 'year':
      return new Date(now.getFullYear(), 0, 1).getTime();
    default:
      return now.getTime() - Number(preset) * 86_400_000;
  }
}

export function DataView<T extends { id: string }>(props: DataViewProps<T>) {
  const {
    overline,
    title,
    subtitle,
    icon: Icon,
    noun,
    nounPlural,
    resource,
    stats,
    searchPlaceholder,
    searchFields,
    facets,
    tabs,
    activeTab,
    onTabChange,
    tabFilter,
    dateOf,
    dateLabel = 'Added',
    columns,
    createLabel,
    onCreate,
    afterCreateAction,
    onEdit,
    onDelete,
    nameOf,
    deleteWarning,
    rowActions,
    keepDefaultActions,
    onRowClick,
    activeId,
    extraActions,
    panelTop,
    moduleSlug,
    fallbackSlugs,
    canCreate: propCanCreate,
    canUpdate: propCanUpdate,
    canDelete: propCanDelete,
    onExport,
    exportLabel = 'Export',
    minTableWidth,
    enableDesktopCardView = false,
    desktopViewModePlacement = 'filterBar',
    renderMobileCard,
  } = props;
  const { items, loading, error, syncedAt, refresh } = resource;
  // Server mode: the API filters, sorts and pages; `items` is the current page.
  const server = resource.server;
  const isServer = Boolean(server);
  const setServerQuery = server?.setQuery;
  const { message } = App.useApp();

  const { canCreate: permCanCreate, canUpdate: permCanUpdate, canDelete: permCanDelete } = usePermission();

  const isCreateAllowed =
    propCanCreate !== undefined
      ? propCanCreate
      : moduleSlug
        ? permCanCreate(moduleSlug, fallbackSlugs)
        : true;

  const isUpdateAllowed =
    propCanUpdate !== undefined
      ? propCanUpdate
      : moduleSlug
        ? permCanUpdate(moduleSlug, fallbackSlugs)
        : true;

  const isDeleteAllowed =
    propCanDelete !== undefined
      ? propCanDelete
      : moduleSlug
        ? permCanDelete(moduleSlug, fallbackSlugs)
        : true;

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [preset, setPreset] = useState<TimePreset>('any');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  // The selection belongs to one view of the list: in server mode, changing
  // page, search, filters or sort starts a new, empty selection (rows of other
  // pages are not loaded, so they cannot stay selected).
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>(() => ({
    key: '',
    ids: new Set(),
  }));
  // Search text sent to the server, updated once typing pauses.
  const [serverSearch, setServerSearch] = useState('');
  const [pendingDelete, setPendingDelete] = useState<T[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [filterSheetRequested, setIsFilterSheetOpen] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<'card' | 'table'>('card');
  // null = follow the viewport (Cards below md, Table from md up) until the user picks one.
  const [viewModeChoice, setViewModeChoice] = useState<'cards' | 'table' | null>(null);

  const isBelowMd = useIsBelow('md');
  const isBelowLg = useIsBelow('lg');
  const isBelowXl = useIsBelow('xl');
  const desktopViewMode: 'cards' | 'table' = viewModeChoice ?? (isBelowMd ? 'cards' : 'table');
  const setDesktopViewMode = (mode: 'cards' | 'table') => setViewModeChoice(mode);
  const filterSheetId = useId();
  // The sheet is a phone-only affordance: it never shows once the viewport reaches md.
  const isFilterSheetOpen = filterSheetRequested && isBelowMd;

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut ⌘K / Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Keeps "Last synced 2 minutes ago" honest without a refetch.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  /* ── Filtering ─────────────────────────────────────────── */

  useEffect(() => {
    if (!isServer) return;
    const t = window.setTimeout(() => setServerSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [isServer, search]);

  const serverFacetCounts = server?.facetCounts;
  const facetOptions = useMemo(
    () =>
      facets.map((facet) => {
        const counts = new Map<string, number>();
        if (isServer) {
          // Counts over every row come from the API; the page holds only some.
          for (const [v, n] of Object.entries(serverFacetCounts?.[facet.id] ?? {})) {
            if (v && n > 0) counts.set(v, n);
          }
        } else {
          for (const item of items) {
            const v = facet.value(item);
            if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
          }
        }
        let options = [...counts.entries()].map(([value, count]) => ({
          value,
          count,
          label: facet.optionLabel ? facet.optionLabel(value) : value,
        }));
        if (facet.order) {
          const order = facet.order;
          options.sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
        } else if (facet.sortBy === 'value-desc') {
          options.sort((a, b) => b.value.localeCompare(a.value));
        } else {
          options = options.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
        }
        const total = options.reduce((sum, o) => sum + o.count, 0);
        return { facet, options, total };
      }),
    [facets, items, isServer, serverFacetCounts],
  );

  const filtered = useMemo(() => {
    // In server mode the API already filtered and sorted the page.
    if (isServer) return items;
    const q = search.trim().toLowerCase();
    const start = presetStart(preset);
    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null;

    const rows = items.filter((item) => {
      if (tabFilter && activeTab && activeTab !== 'ALL' && activeTab !== 'all') {
        if (!tabFilter(item, activeTab)) return false;
      }
      if (q && !searchFields(item).some((f) => f?.toLowerCase().includes(q))) return false;
      for (const facet of facets) {
        const want = filters[facet.id];
        if (want && facet.value(item) !== want) return false;
      }
      if (dateOf && (start !== null || fromTime !== null || toTime !== null)) {
        const raw = dateOf(item);
        const t = raw ? new Date(raw).getTime() : NaN;
        if (Number.isNaN(t)) return false;
        if (start !== null && t < start) return false;
        if (fromTime !== null && t < fromTime) return false;
        if (toTime !== null && t > toTime) return false;
      }
      return true;
    });

    const col = sort && columns.find((c) => c.id === sort.id);
    if (col?.sort && sort) {
      const key = col.sort;
      const dir = sort.dir === 'asc' ? 1 : -1;
      rows.sort((a, b) => {
        const av = key(a);
        const bv = key(b);
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
      });
    }
    return rows;
  }, [isServer, items, search, filters, facets, preset, from, to, dateOf, searchFields, sort, columns, tabFilter, activeTab]);

  const activeRules =
    Object.values(filters).filter(Boolean).length +
    (preset !== 'any' ? 1 : 0) +
    (from || to ? 1 : 0) +
    (search.trim() ? 1 : 0) +
    (activeTab && activeTab !== 'ALL' && activeTab !== 'all' ? 1 : 0);

  // Rows matching the search and filters, across all pages.
  const matchCount = server ? server.total : filtered.length;
  const pageCount = Math.max(1, Math.ceil(matchCount / perPage));
  // Past the last page (e.g. after deleting its rows) shows the last page, which
  // in server mode also requests it.
  const current = Math.min(page, pageCount);
  const startIdx = (current - 1) * perPage;
  const pageRows = isServer ? items : filtered.slice(startIdx, startIdx + perPage);

  const serverQuery = useMemo<ServerListQuery | null>(() => {
    if (!isServer) return null;
    const start = presetStart(preset);
    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null;
    const lower = start !== null && fromTime !== null ? Math.max(start, fromTime) : (start ?? fromTime);
    const selectedFilters: Record<string, string> = {};
    for (const [id, value] of Object.entries(filters)) if (value) selectedFilters[id] = value;
    return {
      page: current,
      perPage,
      search: serverSearch,
      filters: selectedFilters,
      from: lower !== null ? new Date(lower).toISOString() : null,
      to: toTime !== null ? new Date(toTime).toISOString() : null,
      sort,
      tab: activeTab,
    };
  }, [isServer, preset, from, to, filters, current, perPage, serverSearch, sort, activeTab]);

  useEffect(() => {
    if (serverQuery && setServerQuery) setServerQuery(serverQuery);
  }, [serverQuery, setServerQuery]);

  const selectionKey = serverQuery ? JSON.stringify(serverQuery) : '';
  const selected = selection.key === selectionKey ? selection.ids : NO_SELECTION;
  const setSelected = (update: Set<string> | ((prev: Set<string>) => Set<string>)) => {
    setSelection((prev) => {
      const ids = prev.key === selectionKey ? prev.ids : NO_SELECTION;
      return { key: selectionKey, ids: typeof update === 'function' ? update(ids) : update };
    });
  };

  const clearAll = () => {
    setFilters({});
    setPreset('any');
    setFrom('');
    setTo('');
    setSearch('');
    setPage(1);
    if (onTabChange && activeTab) {
      onTabChange('ALL');
    }
  };

  const toggleSort = (id: string) => {
    setSort((prev) => {
      if (prev?.id !== id) return { id, dir: 'asc' };
      if (prev.dir === 'asc') return { id, dir: 'desc' };
      return null;
    });
  };

  /* ── Selection & delete ────────────────────────────────── */

  const selectedItems = items.filter((i) => selected.has(i.id));
  const pageAllSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));
  const pageSomeSelected = pageRows.some((r) => selected.has(r.id));

  const togglePage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of pageRows) {
        if (pageAllSelected) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  };

  const toggleRow = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Guards against a second run while one is in flight (double clicks, Enter repeat).
  const deleteInFlight = useRef(false);

  const runDelete = async (targets: T[]) => {
    if (!onDelete || deleteInFlight.current) return;
    deleteInFlight.current = true;
    try {
      const results = await Promise.allSettled(targets.map((t) => onDelete(t)));
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      // A handler whose own confirmation was cancelled did not delete anything.
      const cancelled = rejected.filter((r) => r.reason instanceof DeleteCancelledError).length;
      const failed = rejected.filter((r) => !(r.reason instanceof DeleteCancelledError));
      const done = targets.length - rejected.length;

      if (done > 0) {
        const firstSuccess = results.find(
          (r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled',
        );
        const serverMsg = (firstSuccess?.value as { data?: { message?: unknown } } | undefined)?.data
          ?.message;
        const successText =
          done === 1 && typeof serverMsg === 'string' && serverMsg.trim()
            ? serverMsg.trim()
            : done === 1
              ? `${capitalize(noun)} deleted`
              : `${done} ${nounPlural} deleted`;
        void message.success(successText);
      }
      if (failed[0]) {
        void message.error(getErrorMessage(failed[0].reason, `Failed to delete ${noun}.`));
      }
      setPendingDelete(null);
      if (cancelled === targets.length) return; // nothing changed: keep selection, skip refresh
      setSelected(new Set());
      await refresh();
    } finally {
      deleteInFlight.current = false;
    }
  };

  const handleExport = async () => {
    if (onExport) {
      onExport();
      return;
    }
    // Default CSV export of the current filtered (and sorted) rows: the table's
    // columns in table order, each header with that column's own value.
    const exportCols = columns.filter(
      (c) => c.export !== false && c.exportable !== false && c.header.trim() !== '',
    );
    const needsCellText = exportCols.some((c) => !c.exportValue);
    let toText: ((node: ReactNode) => string) | null = null;
    if (needsCellText) {
      try {
        const { renderToStaticMarkup } = await import('react-dom/server');
        toText = (node) => markupToText(renderToStaticMarkup(<>{node}</>));
      } catch {
        toText = null;
      }
    }
    const colsToExport = exportCols.map((c) => ({
      header: c.header,
      key: (item: T): CsvValue => {
        if (c.exportValue) return c.exportValue(item);
        // A column whose id names a plain field keeps exporting that field, as
        // before. Only columns that have no such field fall back to the cell text.
        const raw = (item as Record<string, unknown>)[c.id];
        if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
          return raw;
        }
        // A list field (e.g. branches) exports its items' names.
        if (Array.isArray(raw)) return defaultExportValue(item, c.id);
        if (!toText) return '';
        try {
          const text = toText(c.cell(item));
          // A lone dash is the table's "no value" placeholder.
          return /^[—–-]$/.test(text) ? '' : text;
        } catch {
          return '';
        }
      },
    }));
    // Server mode exports every matching row, not only the page on screen.
    let rows = filtered;
    if (server && serverQuery) {
      try {
        rows = await server.fetchAll(serverQuery);
      } catch (err: unknown) {
        void message.error(getErrorMessage(err, `Failed to export ${nounPlural}.`));
        return;
      }
    }
    exportToCSV(nounPlural, rows, colsToExport);
    void message.success(`Exported ${rows.length} ${nounPlural} to CSV`);
  };

  /* ── Render ────────────────────────────────────────────── */

  const syncedLabel = syncedAt
    ? `Last synced ${timeAgo(new Date(syncedAt).toISOString(), now)}`
    : 'Syncing…';
  // Whether any row exists at all (vs. none matching the search and filters).
  const hasData = server ? server.overall > 0 || items.length > 0 : items.length > 0;
  const showCheckCol = isDeleteAllowed && Boolean(onDelete);
  const showActionsCol =
    Boolean(rowActions) ||
    (Boolean(onEdit) && isUpdateAllowed) ||
    (Boolean(onDelete) && isDeleteAllowed);
  const colSpan = columns.length + (showCheckCol ? 1 : 0) + (showActionsCol ? 1 : 0);

  const activeFilterCount =
    Object.values(filters).filter(Boolean).length + (preset !== 'any' ? 1 : 0) + (from || to ? 1 : 0);
  const hasFilterControls = facetOptions.length > 0 || Boolean(dateOf);
  const showCardsView = Boolean(renderMobileCard) && (!enableDesktopCardView || desktopViewMode === 'cards');
  const showTableView = !enableDesktopCardView || desktopViewMode === 'table';
  const belowBreakpoint = { md: isBelowMd, lg: isBelowLg, xl: isBelowXl } as const;
  // The min width only exists to stop crunching when every column shows; once
  // low-priority columns are hidden it would force needless sideways scrolling.
  const someColumnsHidden = columns.some((c) => c.hideBelow && belowBreakpoint[c.hideBelow]);
  const tableMinWidth = someColumnsHidden ? undefined : minTableWidth;
  const hideClass = (c: Column<T>) => (c.hideBelow ? HIDE_BELOW_CLASS[c.hideBelow] : undefined);
  const resultsLabel = `Show ${matchCount} ${matchCount === 1 ? noun : nounPlural}`;

  /** Facets + time range + date range. Inline grid from md up, bottom sheet below. */
  const renderFilterControls = (inSheet: boolean) => {
    const wrap = (key: string, label: string, control: ReactNode, wide = false) =>
      inSheet ? (
        <div key={key} className="flex flex-col gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-slate-600" aria-hidden="true">
            {label}
          </span>
          {control}
        </div>
      ) : (
        <div key={key} className={cx('min-w-0', wide && 'col-span-2')}>
          {control}
        </div>
      );

    const dateInputClass = inSheet
      ? 'h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 cursor-pointer'
      : 'bg-transparent text-xs text-slate-700 outline-none flex-1 min-w-0 cursor-pointer';

    return (
      <>
        {facetOptions.map(({ facet, options }) =>
          wrap(
            facet.id,
            facet.label,
            <SearchableSelect
              size={inSheet ? 'lg' : 'sm'}
              variant="default"
              aria-label={facet.label}
              value={filters[facet.id] ?? ''}
              onChange={(val) => {
                setFilters((prev) => ({ ...prev, [facet.id]: val }));
                setPage(1);
              }}
              placeholder={facet.allLabel}
              searchPlaceholder={`Filter ${facet.label.toLowerCase()}...`}
              options={[
                { value: '', label: facet.allLabel },
                ...options.map((o) => ({
                  value: o.value,
                  label: `${o.label} (${o.count})`,
                })),
              ]}
            />,
          ),
        )}

        {dateOf &&
          wrap(
            '__time',
            'Time range',
            <SearchableSelect
              size={inSheet ? 'lg' : 'sm'}
              variant="default"
              aria-label="Time range"
              value={preset}
              onChange={(val) => {
                setPreset(val as TimePreset);
                setPage(1);
              }}
              placeholder="Time range"
              searchable={false}
              options={TIME_PRESETS.map((p) => ({
                value: p.value,
                label: p.value === 'any' ? p.label : `${dateLabel} · ${p.label.toLowerCase()}`,
              }))}
            />,
          )}

        {dateOf &&
          (inSheet ? (
            <fieldset className="flex flex-col gap-1.5 min-w-0 border-0 p-0 m-0">
              <legend className="text-[11px] font-semibold text-slate-600 mb-1.5">
                {dateLabel} between
              </legend>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                  aria-label={`${dateLabel} from`}
                  className={dateInputClass}
                />
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                  aria-label={`${dateLabel} to`}
                  className={dateInputClass}
                />
              </div>
            </fieldset>
          ) : (
            wrap(
              '__range',
              `${dateLabel} range`,
              <div className="ui-daterange flex items-center gap-1.5 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 shadow-2xs w-full max-w-full min-w-0">
                <span className="text-slate-500 font-medium text-[11px] select-none shrink-0">
                  {dateLabel}
                </span>
                <input
                  type="date"
                  value={from}
                  max={to || undefined}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                  aria-label={`${dateLabel} from`}
                  className={dateInputClass}
                />
                <ArrowRight size={11} className="text-slate-400 shrink-0" aria-hidden="true" />
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                  aria-label={`${dateLabel} to`}
                  className={dateInputClass}
                />
              </div>,
              true,
            )
          ))}
      </>
    );
  };

  const emptyState = (
    <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
      <div className="p-2.5 rounded-full bg-slate-50 text-slate-400">
        {hasData ? <SearchX size={22} /> : <Icon size={22} />}
      </div>
      <strong className="text-xs font-semibold text-slate-700">
        {hasData ? `No matching ${nounPlural}` : `No ${nounPlural} yet`}
      </strong>
      <span className="text-[11px] text-slate-500 max-w-sm">
        {hasData
          ? 'Try a different search term or remove filters.'
          : isCreateAllowed
            ? `Create your first ${noun} to get started.`
            : `No ${nounPlural} available.`}
      </span>
      <div className="mt-1.5">
        {hasData ? (
          <button
            type="button"
            className="ui-tap inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            onClick={clearAll}
          >
            Clear filters
          </button>
        ) : onCreate && isCreateAllowed ? (
          <button
            type="button"
            className="ui-tap inline-flex items-center gap-1.5 h-7 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
            onClick={onCreate}
          >
            <Plus size={13} /> {createLabel || 'Create'}
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className={cx('ui-page space-y-3', CARD_SCROLL.page, Boolean(stats) && 'ui-page--fill-tall')}>
      {/* ── Page Header ── */}
      <PageHeader
        overline={overline}
        title={title}
        subtitle={subtitle}
        meta={syncedLabel}
        actions={
          <>
            <button
              type="button"
              className={headerButtonClass.icon}
              onClick={() => {
                void refresh();
              }}
              aria-label="Refresh"
              title="Refresh"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            </button>

            {enableDesktopCardView && renderMobileCard && desktopViewModePlacement === 'header' && (
              <ViewModeSwitcher viewMode={desktopViewMode} onViewModeChange={setDesktopViewMode} />
            )}

            {extraActions}

            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => {
                void handleExport();
              }}
              aria-label={exportLabel}
              title={exportLabel}
            >
              <FileSpreadsheet size={13} className="text-slate-500" aria-hidden="true" />
              <span className="hidden sm:inline">{exportLabel}</span>
            </button>
          </>
        }
        primaryAction={
          onCreate && isCreateAllowed ? (
            <button type="button" className={headerButtonClass.primary} onClick={onCreate}>
              <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
              <span>{createLabel || 'Create'}</span>
            </button>
          ) : undefined
        }
        trailing={afterCreateAction}
      />

      {stats}

      {error && <Alert>{error}</Alert>}

      <div className={cx('bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col min-w-0', CARD_SCROLL.panel)}>
        {panelTop}

        {/* ── Optional Quick Filter Tabs Row ── */}
        {tabs && tabs.length > 0 && (
          <div
            className="ui-scroll-x flex items-center gap-1 px-3.5 py-1.5 border-b border-slate-100 bg-slate-50/60 flex-nowrap shrink-0"
            role="group"
            aria-label={`Filter ${nounPlural}`}
          >
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onTabChange?.(tab.id);
                    setPage(1);
                  }}
                  className={cx(
                    'ui-tap inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0',
                    isActive
                      ? 'bg-white text-blue-700 font-semibold shadow-2xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60',
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={cx(
                        'px-1.5 py-0.5 rounded text-[10.5px] font-semibold transition-colors',
                        isActive ? 'bg-blue-50 text-blue-700' : 'bg-slate-200/70 text-slate-600',
                      )}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ── Filter Bar: search always visible; filters inline (md+) or in a sheet (< md) ── */}
        <div className="px-3 sm:px-3.5 py-2.5 border-b border-slate-100 bg-white min-w-0 flex flex-col gap-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0 md:flex-none md:w-72 lg:w-80">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="w-full h-10 md:h-8 pl-8 pr-8 rounded-lg border border-slate-200 bg-white text-base md:text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs"
                aria-label={`Search ${nounPlural}`}
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPage(1);
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
                  aria-label="Clear search"
                  data-testid="clear-search-button"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              ) : (
                <span
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none select-none font-medium hidden md:inline"
                  aria-hidden="true"
                >
                  ⌘K
                </span>
              )}
            </div>

            {/* Phones: one "Filters" button opens the bottom sheet */}
            {hasFilterControls && (
              <button
                type="button"
                onClick={() => setIsFilterSheetOpen(true)}
                className={cx(
                  'md:hidden inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-semibold transition-colors shrink-0 cursor-pointer shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                  activeFilterCount > 0
                    ? 'border-blue-200 bg-blue-50/70 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                )}
                aria-expanded={isFilterSheetOpen}
                aria-controls={filterSheetId}
                aria-haspopup="dialog"
                aria-label="Toggle filters"
                data-testid="filter-accordion-toggle"
              >
                <ListFilter
                  size={14}
                  className={activeFilterCount > 0 ? 'text-blue-600' : 'text-slate-500'}
                  aria-hidden="true"
                />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white leading-none">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            )}

            {/* Legacy mobile-only Cards/Table switch (pages without the desktop toggle) */}
            {renderMobileCard && !enableDesktopCardView && (
              <div
                className="md:hidden inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 text-xs shrink-0 shadow-2xs"
                role="group"
                aria-label="View presentation"
                data-testid="data-view-mobile-switcher"
              >
                {(['card', 'table'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setMobileViewMode(mode)}
                    className={cx(
                      'ui-tap px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer',
                      mobileViewMode === mode
                        ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                    aria-pressed={mobileViewMode === mode}
                  >
                    {mode === 'card' ? 'Cards' : 'Table'}
                  </button>
                ))}
              </div>
            )}

            {enableDesktopCardView && renderMobileCard && desktopViewModePlacement !== 'header' && (
              <ViewModeSwitcher
                viewMode={desktopViewMode}
                onViewModeChange={setDesktopViewMode}
                className="ml-auto"
              />
            )}

            {hasFilterControls && !isBelowMd && facetOptions.length === 0 && (
              <div
                className="max-md:hidden flex items-center gap-2 min-w-0 shrink-0 [&>*:first-child]:min-w-[130px]"
                data-testid="data-view-filter-content"
              >
                {renderFilterControls(false)}
              </div>
            )}

            {/* md+: Reset sits at the end of the search row */}
            <button
              type="button"
              onClick={clearAll}
              disabled={activeRules === 0}
              className={cx(
                'hidden md:inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors shadow-2xs cursor-pointer shrink-0',
                desktopViewModePlacement === 'header' || !enableDesktopCardView ? 'ml-auto' : '',
                activeRules > 0
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                  : 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed opacity-60',
              )}
              title="Reset all filters"
              data-testid="data-view-reset-filters"
            >
              <span>Reset</span>
              <X size={12} className="text-slate-500" aria-hidden="true" />
            </button>
          </div>

          {/* md+: every filter in an aligned grid with equal-height controls when facet dropdowns exist */}
          {hasFilterControls && !isBelowMd && facetOptions.length > 0 && (
            <div
              className="max-md:hidden grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 items-center min-w-0"
              data-testid="data-view-filter-content"
            >
              {renderFilterControls(false)}
            </div>
          )}
        </div>

        {/* ── Cards View ── */}
        {showCardsView && renderMobileCard && (
          <div
            className={cx(
              enableDesktopCardView
                ? cx('p-2.5 sm:p-4 bg-slate-50/50 min-h-[220px] border-b border-slate-100 w-full min-w-0', CARD_SCROLL.list)
                : cx(
                  'md:hidden p-2.5 sm:p-3 space-y-2.5 bg-slate-50/50 min-h-[220px]',
                  mobileViewMode === 'table' && 'hidden',
                ),
            )}
            data-testid={enableDesktopCardView ? 'data-view-cards' : 'data-view-mobile-cards'}
            data-card-list=""
          >
            {loading && !hasData ? (
              <div
                className={
                  enableDesktopCardView
                    ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 w-full min-w-0'
                    : 'space-y-2.5'
                }
              >
                {SKELETON_ROWS.slice(0, enableDesktopCardView ? 6 : 4).map((i) => (
                  <div
                    key={i}
                    className="animate-pulse bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs space-y-2.5 w-full min-w-0"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-4 bg-slate-100 rounded w-32" />
                      <div className="h-4 bg-slate-100 rounded w-16" />
                    </div>
                    <div className="h-3 bg-slate-50 rounded w-48 max-w-full" />
                    <div className="h-3 bg-slate-50 rounded w-40 max-w-full" />
                  </div>
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="py-10 text-center">{emptyState}</div>
            ) : (
              <div
                className={
                  enableDesktopCardView
                    ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 w-full min-w-0'
                    : 'space-y-2.5'
                }
              >
                {pageRows.map((item) =>
                  renderMobileCard(item, {
                    isSel: selected.has(item.id),
                    toggleRow: () => toggleRow(item.id),
                    onEdit: onEdit ? () => onEdit(item) : undefined,
                    onDelete: onDelete ? () => setPendingDelete([item]) : undefined,
                    isUpdateAllowed,
                    isDeleteAllowed,
                    showCheckCol,
                  }),
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Table View: scrolls sideways inside its own box; Actions stays pinned right ── */}
        {showTableView && (
          // Focusable so keyboard users can scroll it (axe: scrollable-region-focusable).

          <div
            className={cx(
              'overflow-x-auto overscroll-x-contain no-scrollbar min-w-0 lg:flex-1 lg:min-h-0 lg:overflow-y-auto',
              renderMobileCard && !enableDesktopCardView && mobileViewMode === 'card' && 'hidden md:block',
            )}
            data-testid="data-view-table-container"
            role="region"
            aria-label={`${title} table`}
            tabIndex={0}
          >
            <table
              className="w-full text-left border-collapse"
              style={tableMinWidth !== undefined ? { minWidth: tableMinWidth } : undefined}
            >
              <thead className="sticky top-0 z-20 bg-[#f8fafc]">
                <tr className="border-b border-slate-200/90 bg-[#f8fafc] text-[11px] font-semibold text-slate-600">
                  {showCheckCol && (
                    <th className="w-9 px-3.5 py-2 select-none sticky top-0 z-20 bg-[#f8fafc]">
                      <input
                        type="checkbox"
                        className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        checked={pageAllSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = !pageAllSelected && pageSomeSelected;
                        }}
                        onChange={togglePage}
                        aria-label="Select all on this page"
                        disabled={pageRows.length === 0}
                      />
                    </th>
                  )}
                  {columns.map((c) => {
                    const sorted = sort?.id === c.id ? sort.dir : null;
                    return (
                      <th
                        key={c.id}
                        style={c.width !== undefined ? { width: c.width } : undefined}
                        className={cx(
                          'px-3 xl:px-3.5 py-2 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]',
                          hideClass(c),
                        )}
                        aria-sort={
                          sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined
                        }
                      >
                        {c.sort ? (
                          <button
                            type="button"
                            className={cx(
                              'inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors font-semibold cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                              sorted && 'text-blue-600',
                            )}
                            onClick={() => toggleSort(c.id)}
                          >
                            <span>{c.header}</span>
                            {sorted === 'asc' && <ArrowUp size={11} aria-hidden="true" />}
                            {sorted === 'desc' && <ArrowDown size={11} aria-hidden="true" />}
                          </button>
                        ) : (
                          <span>{c.header}</span>
                        )}
                      </th>
                    );
                  })}
                  {showActionsCol && (
                    <th className="px-3 xl:px-3.5 py-2 text-right whitespace-nowrap font-semibold sticky top-0 right-0 z-30 bg-[#f8fafc] shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-600">
                {loading && !hasData ? (
                  SKELETON_ROWS.map((i) => (
                    <tr key={i} className="animate-pulse">
                      {showCheckCol && (
                        <td className="px-3.5 py-2">
                          <div className="w-3.5 h-3.5 bg-slate-100 rounded" />
                        </td>
                      )}
                      {columns.map((c, ci) => (
                        <td key={c.id} className={cx('px-3.5 py-2', hideClass(c))}>
                          {ci === 0 ? (
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-slate-100 shrink-0" />
                              <div className="space-y-1 flex-1">
                                <div className="h-3 bg-slate-100 rounded w-28" />
                                <div className="h-2 bg-slate-50 rounded w-16" />
                              </div>
                            </div>
                          ) : (
                            <div
                              className="h-3 bg-slate-100 rounded"
                              style={{ width: `${50 + ((i * 7 + ci * 13) % 40)}%` }}
                            />
                          )}
                        </td>
                      ))}
                      {showActionsCol && (
                        <td className="px-3.5 py-2 text-right sticky right-0 z-10 bg-white shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                          <div className="w-4 h-4 bg-slate-100 rounded ml-auto" />
                        </td>
                      )}
                    </tr>
                  ))
                ) : pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={colSpan} className="py-12 text-center">
                      {emptyState}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((item) => {
                    const isSel = selected.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className={cx(
                          'group transition-colors duration-100 hover:bg-slate-50/70',
                          isSel && 'bg-blue-50/40',
                          (onRowClick || (onEdit && isUpdateAllowed)) && 'cursor-pointer',
                          activeId === item.id && 'bg-blue-50/60',
                        )}
                        onClick={(e) => {
                          // Let buttons, links, inputs, and selects handle their own clicks
                          if ((e.target as HTMLElement).closest('button, input, a, label, select'))
                            return;
                          if (onRowClick) {
                            onRowClick(item);
                          } else if (onEdit && isUpdateAllowed) {
                            onEdit(item);
                          }
                        }}
                      >
                        {/* Checkbox */}
                        {showCheckCol && (
                          <td className="w-9 px-3.5 py-2">
                            <input
                              type="checkbox"
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              checked={isSel}
                              onChange={() => toggleRow(item.id)}
                              aria-label={`Select ${nameOf ? nameOf(item) : noun}`}
                            />
                          </td>
                        )}

                        {/* Data Columns */}
                        {columns.map((c) => (
                          <td
                            key={c.id}
                            className={cx('px-3 xl:px-3.5 py-2 align-middle whitespace-nowrap text-xs', hideClass(c))}
                          >
                            {c.cell(item)}
                          </td>
                        ))}

                        {/* Action Buttons */}
                        {showActionsCol && (
                          <td
                            className={cx(
                              'px-3 xl:px-3.5 py-2 text-right whitespace-nowrap align-middle sticky right-0 z-10 transition-colors duration-100 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]',
                              isSel
                                ? 'bg-blue-50/90 group-hover:bg-blue-100/70'
                                : activeId === item.id
                                  ? 'bg-blue-50/90 group-hover:bg-blue-100/70'
                                  : 'bg-white group-hover:bg-slate-50',
                            )}
                          >
                            <div className="ui-row-actions flex items-center justify-end gap-1">
                              {rowActions?.(item)}
                              {(!rowActions || keepDefaultActions) && onEdit && isUpdateAllowed && (
                                <button
                                  type="button"
                                  className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-500"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEdit(item);
                                  }}
                                  aria-label={`Edit ${nameOf ? nameOf(item) : noun}`}
                                  title="Edit"
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                </button>
                              )}
                              {(!rowActions || keepDefaultActions) && onDelete && isDeleteAllowed && (
                                <button
                                  type="button"
                                  className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-500"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDelete([item]);
                                  }}
                                  aria-label={`Delete ${nameOf ? nameOf(item) : noun}`}
                                  title="Delete"
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Bulk Action Bar */}
        {selectedItems.length > 0 && showCheckCol && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-blue-50/80 border-t border-blue-100 text-xs text-blue-900 shrink-0"
            role="toolbar"
            aria-label="Bulk actions"
          >
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center">
                {selectedItems.length}
              </span>
              <span>
                <strong>{selectedItems.length}</strong>{' '}
                {selectedItems.length === 1 ? noun : nounPlural} selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ui-tap px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                onClick={() => setSelected(new Set())}
              >
                Clear selection
              </button>
              {onDelete && isDeleteAllowed && (
                <button
                  type="button"
                  className="ui-tap px-2.5 py-1 rounded-md bg-rose-600 text-white hover:bg-rose-700 font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  onClick={() => setPendingDelete(selectedItems)}
                >
                  <Trash2 size={12} aria-hidden="true" /> Delete
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── Footer / Pagination ── */}
        <div className="shrink-0">
          <CommonPagination
            total={matchCount}
            startIdx={matchCount === 0 ? 0 : startIdx + 1}
            endIdx={startIdx + pageRows.length}
            nounPlural={nounPlural}
            page={current}
            pageCount={pageCount}
            perPage={perPage}
            onPageChange={(p) => setPage(p)}
            onPerPageChange={(n) => {
              setPerPage(n);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* ── Phones: filter bottom sheet ── */}
      {hasFilterControls && (
        <FilterSheet
          id={filterSheetId}
          open={isFilterSheetOpen}
          onClose={() => setIsFilterSheetOpen(false)}
          title={`Filter ${nounPlural}`}
          activeCount={activeFilterCount}
          onReset={clearAll}
          resetDisabled={activeRules === 0}
          applyLabel={resultsLabel}
        >
          {renderFilterControls(true)}
        </FilterSheet>
      )}

      {onDelete && (
        <ConfirmDialog
          open={pendingDelete !== null}
          title={
            pendingDelete && pendingDelete.length > 1
              ? `Delete ${pendingDelete.length} ${nounPlural}?`
              : `Delete ${noun}?`
          }
          message={
            <>
              {pendingDelete?.length === 1 && pendingDelete[0] ? (
                <>
                  <strong>{nameOf ? nameOf(pendingDelete[0]) : noun}</strong> will be permanently removed.
                </>
              ) : (
                <>The selected {nounPlural} will be permanently removed.</>
              )}{' '}
              {deleteWarning ?? 'This cannot be undone.'}
            </>
          }
          onClose={() => setPendingDelete(null)}
          onConfirm={() => (pendingDelete ? runDelete(pendingDelete) : undefined)}
        />
      )}
    </div>
  );
}

/** Avatar + name + secondary line; the name opens the edit dialog. */
export function PrimaryCell({
  name,
  sub,
  avatarSrc,
  onOpen,
}: {
  name: string;
  sub?: ReactNode;
  avatarSrc?: string | null | undefined;
  onOpen?: (() => void) | undefined;
}) {
  return (
    <PrimaryAvatarCell
      name={name}
      {...(sub !== undefined ? { sub } : {})}
      {...(avatarSrc !== undefined ? { avatarSrc } : {})}
      {...(onOpen !== undefined ? { onOpen } : {})}
    />
  );
}

/**
 * Visible text of rendered cell markup. Parsed with DOMParser, which loads no
 * images and runs no scripts; text from separate elements is joined with a
 * space and runs of whitespace are collapsed.
 */
export function markupToText(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const parts: string[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent?.trim();
    if (t) parts.push(t);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
