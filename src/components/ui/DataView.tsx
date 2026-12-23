import { App } from 'antd';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Columns3,
  Eye,
  FileSpreadsheet,
  ListFilter,
  type LucideIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';

import { usePermission } from '../../context/PermissionContext';
import { usePageRefresh } from '../../hooks/usePageRefresh';
import { usePinnedOffsets } from '../../hooks/usePinnedOffsets';
import type { Resource } from '../../hooks/useResource';
import type { ServerListQuery, ServerPaging } from '../../hooks/useServerResource';
import {
  applyOrder,
  DEFAULT_TABLE_PREFS,
  type RowDensity,
  useTableViewPrefs,
} from '../../hooks/useTableViewPrefs';
import { formatDate, timeAgo } from '../../lib/format';
import { useIsBelow } from '../../shared/layout/breakpoints';
import { getErrorMessage } from '../../utils/errors';
import { CARD_SCROLL } from './cardScrollLayout';
import { type ColumnGroup, ColumnsPanel } from './ColumnsPanel';
import {
  CommonPagination,
  type CsvValue,
  exportToCSV,
  formatCsvValue,
  PrimaryAvatarCell,
} from './CommonTable';
import {
  AppliedFilters,
  type BackLink,
  type FilterChip,
  ToolbarPopover,
  WorkspaceHeader,
} from './DataViewWorkspace';
import { FilterSheet } from './FilterSheet';
import { type FilterSection, FiltersPanel } from './FiltersPanel';
import { HeartbeatLoader } from './HeartbeatLoader';
import { ConfirmDialog } from './Modal';
import { headerButtonClass, PageHeader } from './PageHeader';
import { Alert, cx } from './primitives';
import type { ProfileRowData, ViewProfile } from './ProfileDrawer';
import { RowViewDrawer } from './RowViewDrawer';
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
  /** Workspace layout: keep this filter in the toolbar on wide screens; the others sit under "More filters". */
  quick?: boolean;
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
  hideBelow?: 'md' | 'lg' | 'xl' | '2xl';
  /** Workspace layout: set false for the column that identifies the row, so it cannot be hidden. */
  hideable?: false;
  /** Workspace layout: id of the `columnGroups` entry that lists this column in the Columns popup. */
  group?: string;
  /**
   * Value written to the CSV export for this column. Without it the export
   * uses the record field named by `id`, or, when there is none, the plain
   * text the cell shows.
   */
  exportValue?: (item: T) => CsvValue;
  /** For a column that combines several fields: the separate CSV columns to write instead. */
  exportAs?: { header: string; value: (item: T) => CsvValue }[];
  /** Set false to leave the column (e.g. an action button) out of the CSV export. */
  export?: false;
  /** Same as `export: false` when false: the column holds only controls. */
  exportable?: boolean;
  /**
   * With `viewProfile`: the rows of the view drawer for this column, where its cell or CSV
   * fields do not read well there. An empty list leaves the column out.
   */
  viewAs?: (item: T) => ProfileRowData[];
}

/** Fallback export text for a column without `exportValue`: the row field named by its id. */
function defaultExportValue(item: unknown, id: string): string {
  const val = (item as Record<string, unknown>)[id];
  if (val === undefined || val === null) return '';
  const text = (v: unknown): string =>
    v === null || v === undefined || typeof v === 'object'
      ? '' // objects have no meaningful flat text; never write "[object Object]"
      : String(v);
  if (Array.isArray(val)) {
    return val
      .map((v: unknown) =>
        v !== null && typeof v === 'object' && 'name' in v ? text(v.name) : text(v),
      )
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
  '2xl': 'hidden 2xl:table-cell',
} as const;

/** Workspace layout: cell padding per row height choice. */
const DENSITY_CELL_CLASS: Record<RowDensity, string> = {
  compact: 'px-2.5 py-0.5',
  standard: 'px-2.5 py-1',
  roomy: 'px-2.5 py-2.5',
};

/** Rows listed under one heading per group, e.g. the appointments of each doctor. */
export interface RowGrouping<T> {
  /** Group of a row. Keep the function stable between renders. */
  idOf: (item: T) => string;
  heading: (groupId: string) => ReactNode;
  /** Groups without rows, listed last while no search or filter is applied. */
  emptyGroupIds?: string[];
  /** Lets the user fold a group's rows away under its heading. */
  collapsible?: boolean;
  /**
   * Repeats the column headings under each group's heading, in place of one
   * row of headings above the whole table.
   */
  headerPerGroup?: boolean;
  /** Name of a group for screen readers, e.g. the doctor's name. */
  labelOf?: (groupId: string) => string;
}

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
  /** Search text the list starts with, e.g. from a link. */
  initialSearch?: string;
  /** Called with the search text whenever it changes. */
  onSearchChange?: (text: string) => void;
  /** Ids of rows that match the search by data the rows do not carry. */
  searchMatchIds?: ReadonlySet<string> | undefined;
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
  /** Disables row-level click navigation/editing so actions stay on explicit row buttons. */
  disableRowClick?: boolean;
  /**
   * What the View button of each row opens. 'auto' (default): the same as clicking the row,
   * else a read-only drawer built from the columns. 'drawer': always that drawer, for lists
   * whose rows lead to a page or a form. 'own': no button, `rowActions` already has one.
   */
  view?: 'auto' | 'drawer' | 'own';
  /**
   * Clicking a row (or a card) opens the read-only view drawer, as its View button does,
   * also when the list can be edited: Edit is then in that drawer. Ignored with `onRowClick`.
   */
  rowOpensView?: boolean;
  /** Adds a button to the read-only drawer that does what clicking the row does. */
  viewOpenLabel?: string;
  /** More about the row in the read-only drawer, e.g. a long text. */
  viewExtra?: (item: T) => ReactNode;
  /** Gives the read-only drawer the profile look: name and status on a teal header. */
  viewProfile?: (item: T) => ViewProfile;
  /** Highlights the row whose details are currently open. */
  activeId?: string | null;
  /** Optional extra action buttons (e.g. Import Excel, Export Template) */
  extraActions?: ReactNode;
  /** Optional first row inside the list panel, above the filters (e.g. module tabs). */
  panelTop?: ReactNode;
  /** RBAC module slug */
  moduleSlug?: string;
  /**
   * Name the user's column choices are saved under. Needed when two tables would
   * otherwise share one: the default is `moduleSlug`, else `nounPlural`.
   */
  prefsKey?: string;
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
  /**
   * 'workspace': dense edge-to-edge layout without a card around the list. Row 1 holds the
   * title and page actions, row 2 the search, filters and column controls, and the
   * table follows directly. 'classic' (default) keeps the header above the panel.
   */
  layout?: 'classic' | 'workspace';
  /**
   * Accent of buttons and active states. 'teal' recolours this page only; status
   * colours stay as they are. See `.ui-theme-teal` in ui.css.
   */
  accent?: 'blue' | 'teal';
  /** Workspace layout: a button before the title that leads back to the parent list. */
  back?: BackLink;
  /** Workspace layout: a small tag after the title, e.g. the specialization of a doctor. */
  titleTag?: string | undefined;
  /** Workspace layout: no icon, an accent count pill, and the sync time beside the title. */
  plainTitle?: boolean;
  /** Workspace layout: a row between the title and the filters, e.g. a StatStrip. */
  summary?: ReactNode;
  /** Keeps the list mounted but out of sight, so its filters and page survive a detail view. */
  concealed?: boolean;
  /** Workspace layout: groups in the Columns popup (besides "All columns"). */
  columnGroups?: ColumnGroup[];
  /**
   * Workspace layout: groups the rows. Groups keep the order in which their rows arrive;
   * sorting a column orders the rows inside each group.
   */
  grouping?: RowGrouping<T>;
  /** Workspace layout: an extra control after the filters. */
  toolbarExtra?: ReactNode;
  /** Extra buttons for the ticked rows; also shows the checkboxes when rows cannot be deleted. */
  bulkActions?: ((items: T[], clear: () => void) => ReactNode) | undefined;
  /** What the rows belong to, e.g. a date. A new value starts again on page 1. */
  scope?: string;
  /** Heading and hint of the empty state when there are no rows at all. */
  emptyTitle?: string;
  emptyHint?: string;
  /**
   * Set when the rows of the current view could not be loaded. Shown in place of both the
   * "nothing yet" and the "no matching rows" states, which would be wrong: rows of another
   * tab, a search or a filter do not explain why this view is empty.
   */
  loadFailure?: { title: string; hint: string; action?: ReactNode } | undefined;
  /** Part of the list could not be loaded, so the total number of rows is not shown. */
  totalUnknown?: boolean;
  /** Optional custom mobile card renderer for row items */
  renderMobileCard?: (
    item: T,
    helpers: {
      isSel: boolean;
      toggleRow: () => void;
      onEdit?: (() => void) | undefined;
      onDelete?: (() => void) | undefined;
      /** Opens the read-only view drawer of the row, as the View button of the table does. */
      onView?: (() => void) | undefined;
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
/** SearchableSelect entry standing for several values ticked in the filters popup. */
const SEVERAL = '__several';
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
    initialSearch = '',
    onSearchChange,
    searchMatchIds,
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
    disableRowClick = false,
    view = 'auto',
    rowOpensView = false,
    viewOpenLabel,
    viewExtra,
    viewProfile,
    activeId: pageActiveId,
    extraActions,
    panelTop,
    moduleSlug,
    prefsKey,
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
    layout = 'classic',
    accent = 'blue',
    summary,
    columnGroups = [],
    concealed = false,
    back,
    titleTag,
    plainTitle,
    grouping,
    toolbarExtra,
    bulkActions,
    scope,
    emptyTitle = `No ${nounPlural} yet`,
    emptyHint,
    loadFailure,
    totalUnknown = false,
  } = props;
  const isWorkspace = layout === 'workspace';
  const { items, loading, error, syncedAt, refresh } = resource;
  // Server mode: the API filters, sorts and pages; `items` is the current page.
  const server = resource.server;
  const isServer = Boolean(server);
  const setServerQuery = server?.setQuery;
  const { message } = App.useApp();

  const {
    canCreate: permCanCreate,
    canUpdate: permCanUpdate,
    canDelete: permCanDelete,
  } = usePermission();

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

  const [search, setSearch] = useState(initialSearch);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [preset, setPreset] = useState<TimePreset>('any');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [pageScope, setPageScope] = useState(scope);
  if (pageScope !== scope) {
    setPageScope(scope);
    setPage(1);
  }
  // The selection belongs to one view of the list: in server mode, changing
  // page, search, filters or sort starts a new, empty selection (rows of other
  // pages are not loaded, so they cannot stay selected).
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>(() => ({
    key: '',
    ids: new Set(),
  }));
  // Search text sent to the server, updated once typing pauses.
  const [serverSearch, setServerSearch] = useState(initialSearch.trim());
  const [pendingDelete, setPendingDelete] = useState<T[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [filterSheetRequested, setIsFilterSheetOpen] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<'card' | 'table'>('card');
  // null = follow the viewport (Cards below md, Table from md up) until the user picks one.
  const [viewModeChoice, setViewModeChoice] = useState<'cards' | 'table' | null>(null);

  const isBelowMd = useIsBelow('md');
  const isBelowLg = useIsBelow('lg');
  const isBelowXl = useIsBelow('xl');
  const isBelow2xl = useIsBelow('2xl');
  const desktopViewMode: 'cards' | 'table' = viewModeChoice ?? (isBelowMd ? 'cards' : 'table');
  const setDesktopViewMode = (mode: 'cards' | 'table') => setViewModeChoice(mode);
  const filterSheetId = useId();
  // The sheet is a phone-only affordance: it never shows once the viewport reaches md.
  const isFilterSheetOpen = filterSheetRequested && isBelowMd;

  const [viewPrefs, setViewPrefs] = useTableViewPrefs(
    isWorkspace ? (prefsKey ?? moduleSlug ?? nounPlural) : null,
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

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

  // Refresh the user asked for: the page shows its skeleton and the heartbeat
  // until the list is back (not for paging, searching or after a save).
  const { refreshing: userRefreshing, refresh: refreshByUser } = usePageRefresh(refresh);

  // Keeps "Last synced 2 minutes ago" honest without a refetch.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  /* ── Filtering ─────────────────────────────────────────── */

  useEffect(() => {
    onSearchChange?.(search);
  }, [onSearchChange, search]);

  useEffect(() => {
    if (!isServer) return;
    const t = window.setTimeout(() => setServerSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [isServer, search]);

  const serverFacetCounts = server?.facetCounts;
  const facetOptions = useMemo(
    () =>
      facets.map((facet) => {
        const counts = new Map<string, number | null>();
        if (isServer) {
          // Counts over every row come from the API; the page holds only some.
          for (const [v, n] of Object.entries(serverFacetCounts?.[facet.id] ?? {})) {
            if (v && n !== 0) counts.set(v, n);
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
          options = options.sort(
            (a, b) => (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label),
          );
        }
        const total = options.reduce((sum, o) => sum + (o.count ?? 0), 0);
        return { facet, options, total };
      }),
    [facets, items, isServer, serverFacetCounts],
  );

  const groupIdOf = grouping?.idOf;
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const isCollapsed = (id: string | null) =>
    Boolean(grouping?.collapsible) && id !== null && collapsedGroups.has(id);
  const toggleGroup = (id: string) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  /** A group's heading, with a fold button in front when groups can be folded. */
  const groupHeading = (id: string, rowCount: number) => {
    const heading = grouping?.heading(id);
    if (!grouping?.collapsible || rowCount === 0) return heading;
    const collapsed = collapsedGroups.has(id);
    const name = grouping.labelOf?.(id) ?? 'group';
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => toggleGroup(id)}
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? 'Show' : 'Hide'} ${rowCount} ${rowCount === 1 ? 'row' : 'rows'} of ${name}`}
          title={collapsed ? 'Expand' : 'Collapse'}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
        </button>
        <div className="min-w-0 flex-1">{heading}</div>
      </div>
    );
  };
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
      if (
        q &&
        !searchFields(item).some((f) => f?.toLowerCase().includes(q)) &&
        !searchMatchIds?.has(item.id)
      ) {
        return false;
      }
      for (const facet of facets) {
        const want = filters[facet.id];
        if (want?.length && !want.includes(facet.value(item) ?? '')) return false;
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
    if (groupIdOf) {
      // Every group id first, so that sorting the rows does not reorder the groups.
      const groups = new Map<string, T[]>(items.map((item) => [groupIdOf(item), []]));
      for (const row of rows) groups.get(groupIdOf(row))?.push(row);
      return [...groups.values()].flat();
    }
    return rows;
  }, [
    isServer,
    groupIdOf,
    items,
    search,
    filters,
    facets,
    preset,
    from,
    to,
    dateOf,
    searchFields,
    searchMatchIds,
    sort,
    columns,
    tabFilter,
    activeTab,
  ]);

  const activeRules =
    Object.values(filters).filter((v) => v.length > 0).length +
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

  /** The page's rows per group; one unnamed group when the list is not grouped. */
  const pageGroups: { id: string | null; rows: T[] }[] = [];
  if (grouping) {
    for (const row of pageRows) {
      const id = grouping.idOf(row);
      const last = pageGroups[pageGroups.length - 1];
      if (last?.id === id) last.rows.push(row);
      else pageGroups.push({ id, rows: [row] });
    }
    if (current === pageCount && activeRules === 0) {
      pageGroups.push(...(grouping.emptyGroupIds ?? []).map((id) => ({ id, rows: [] })));
    }
  } else if (pageRows.length > 0) {
    pageGroups.push({ id: null, rows: pageRows });
  }

  const serverQuery = useMemo<ServerListQuery | null>(() => {
    if (!isServer) return null;
    const start = presetStart(preset);
    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null;
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null;
    const lower =
      start !== null && fromTime !== null ? Math.max(start, fromTime) : (start ?? fromTime);
    const selectedFilters: Record<string, string> = {};
    // The list endpoints take one value per filter (see `multiple` in the filters popup).
    for (const [id, [value]] of Object.entries(filters)) if (value) selectedFilters[id] = value;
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

  /* ── View a row ────────────────────────────────────────── */

  const [viewingId, setViewingId] = useState<string | null>(null);
  // Gone from the list (deleted, or another page): the drawer closes with it.
  const viewing = items.find((i) => i.id === viewingId) ?? null;
  const activeId = viewing?.id ?? pageActiveId;
  /** The row in words: `nameOf`, else what its first column exports. */
  const rowName = (item: T): string => {
    const first = columns[0];
    const value = first?.exportAs?.[0]?.value(item) ?? first?.exportValue?.(item);
    return nameOf?.(item) ?? (formatCsvValue(value) || capitalize(noun));
  };
  const openView = (item: T) => {
    if (onRowClick && view === 'auto') onRowClick(item);
    else setViewingId(item.id);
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
        const serverMsg = (firstSuccess?.value as { data?: { message?: unknown } } | undefined)
          ?.data?.message;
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
    const needsCellText = exportCols.some((c) => !c.exportValue && !c.exportAs);
    let toText: ((node: ReactNode) => string) | null = null;
    if (needsCellText) {
      try {
        const { renderToStaticMarkup } = await import('react-dom/server');
        toText = (node) => markupToText(renderToStaticMarkup(<>{node}</>));
      } catch {
        toText = null;
      }
    }
    const colsToExport = exportCols.flatMap((c) => {
      if (c.exportAs) return c.exportAs.map(({ header, value }) => ({ header, key: value }));
      return [
        {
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
        },
      ];
    });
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

  const syncedLabel = userRefreshing
    ? `Refreshing ${nounPlural}…`
    : syncedAt
      ? `Last synced ${timeAgo(new Date(syncedAt).toISOString(), now)}`
      : 'Syncing…';
  // Whether any row exists at all (vs. none matching the search and filters).
  const hasData = server ? server.overall > 0 || items.length > 0 : items.length > 0;
  const showCheckCol = (isDeleteAllowed && Boolean(onDelete)) || Boolean(bulkActions);
  const showActionsCol =
    view !== 'own' ||
    Boolean(rowActions) ||
    (Boolean(onEdit) && isUpdateAllowed) ||
    (Boolean(onDelete) && isDeleteAllowed);
  const belowBreakpoint = {
    md: isBelowMd,
    lg: isBelowLg,
    xl: isBelowXl,
    '2xl': isBelow2xl,
  } as const;
  /** Workspace layout: the user's choice wins; otherwise `hideBelow` decides. */
  const isColumnShown = (c: Column<T>) =>
    c.hideable === false ||
    (viewPrefs.columns[c.id] ?? !(c.hideBelow && belowBreakpoint[c.hideBelow]));
  const orderedColumns = isWorkspace ? applyOrder(columns, viewPrefs.order) : columns;
  const isPinned = (c: Column<T>) => isWorkspace && viewPrefs.pinned.includes(c.id);
  const shownColumns = isWorkspace ? orderedColumns.filter(isColumnShown) : columns;
  const visibleColumns = [
    ...shownColumns.filter(isPinned),
    ...shownColumns.filter((c) => !isPinned(c)),
  ];
  // On phones pinned columns would cover the whole table, so they only come first.
  const pinnedIds = isBelowMd ? [] : shownColumns.filter(isPinned).map((c) => c.id);
  const colSpan = visibleColumns.length + (showCheckCol ? 1 : 0) + (showActionsCol ? 1 : 0);

  const activeFilterCount =
    Object.values(filters).filter((v) => v.length > 0).length +
    (preset !== 'any' ? 1 : 0) +
    (from || to ? 1 : 0);
  const hasFilterControls = facetOptions.length > 0 || Boolean(dateOf);
  const showCardsView =
    Boolean(renderMobileCard) && (!enableDesktopCardView || desktopViewMode === 'cards');
  const showTableView = !enableDesktopCardView || desktopViewMode === 'table';
  // The min width only exists to stop crunching when every column shows; once
  // low-priority columns are hidden it would force needless sideways scrolling.
  const someColumnsHidden = columns.some((c) => c.hideBelow && belowBreakpoint[c.hideBelow]);
  const tableMinWidth = someColumnsHidden || isWorkspace ? undefined : minTableWidth;
  // The workspace layout filters `visibleColumns` instead of hiding cells with CSS.
  const hideClass = (c: Column<T>) =>
    c.hideBelow && !isWorkspace ? HIDE_BELOW_CLASS[c.hideBelow] : undefined;
  const pinnedOffsets = usePinnedOffsets(
    tableRef,
    showTableView && pinnedIds.length > 0 ? pinnedIds.join('|') : '',
  );
  const pinStyle = (id: string) => ({ left: pinnedOffsets[id] ?? 0 });
  /** Opaque, so cells scrolling underneath do not show through. */
  const pinnedCellClass = (highlighted: boolean) =>
    cx(
      'sticky z-10 transition-colors duration-100',
      highlighted ? 'bg-blue-50 group-hover:bg-blue-100' : 'bg-white group-hover:bg-slate-50',
    );
  // Separate borders: collapsed ones let scrolled cells show beside the pinned Actions column.
  const rowLine = isWorkspace && 'border-b border-b-slate-100';
  const gridLine = (c: Column<T>) =>
    isWorkspace &&
    (c.id === pinnedIds[pinnedIds.length - 1]
      ? 'border-r border-r-slate-300'
      : 'border-r border-r-slate-100');
  const headCellClass = isWorkspace
    ? 'px-2.5 py-1.5 shadow-[inset_0_-1px_0_#e2e8f0]'
    : 'px-3 xl:px-3.5 py-2';
  const cellClass = isWorkspace ? DENSITY_CELL_CLASS[viewPrefs.density] : 'px-3 xl:px-3.5 py-2';
  const resultsLabel = `Show ${matchCount} ${matchCount === 1 ? noun : nounPlural}`;
  // The table's own header row stays for screen readers and column measuring,
  // but takes no space; each group shows its own row of headings instead.
  const headingsPerGroup = Boolean(grouping?.headerPerGroup);
  const hiddenHeadClass = 'h-0 p-0 border-0 shadow-none';
  const sortButton = (c: Column<T>, sorted: 'asc' | 'desc' | null) => (
    <button
      type="button"
      className={cx(
        'inline-flex cursor-pointer items-center gap-1.5 rounded font-semibold transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
        sorted && 'text-blue-600',
      )}
      onClick={() => toggleSort(c.id)}
    >
      <span>{c.header}</span>
      {sorted === 'asc' && <ArrowUp size={11} aria-hidden="true" />}
      {sorted === 'desc' && <ArrowDown size={11} aria-hidden="true" />}
    </button>
  );
  /** The column headings shown under one group's heading. */
  const groupColumnsRow = (groupId: string) => (
    <tr key={`${groupId}:columns`} className="text-[11px] font-semibold text-slate-500">
      {showCheckCol && <td className={cx('w-9 bg-white', headCellClass)} />}
      {visibleColumns.map((c) => {
        const sorted = sort?.id === c.id ? sort.dir : null;
        const pinned = pinnedIds.includes(c.id);
        return (
          <td
            key={c.id}
            style={pinned ? pinStyle(c.id) : undefined}
            className={cx(
              'bg-white whitespace-nowrap',
              pinned && 'sticky z-10',
              headCellClass,
              gridLine(c),
              hideClass(c),
            )}
          >
            {c.sort ? sortButton(c, sorted) : <span>{c.header}</span>}
          </td>
        );
      })}
      {showActionsCol && (
        <td
          className={cx(
            'sticky right-0 z-10 bg-white text-right whitespace-nowrap',
            isWorkspace
              ? 'px-2.5 py-1.5 shadow-[inset_0_-1px_0_#e2e8f0,-4px_0_6px_-2px_rgba(0,0,0,0.05)]'
              : 'px-3 py-2 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)] xl:px-3.5',
          )}
        >
          Actions
        </td>
      )}
    </tr>
  );

  const setFacet = (id: string, values: string[]) => {
    setFilters((prev) => ({ ...prev, [id]: values }));
    setPage(1);
  };

  const renderFacetSelect = (
    { facet, options }: Pick<(typeof facetOptions)[number], 'facet' | 'options'>,
    size: 'sm' | 'lg',
  ) => {
    const values = filters[facet.id] ?? [];
    return (
      <SearchableSelect
        size={size}
        variant="default"
        aria-label={facet.label}
        value={values.length > 1 ? SEVERAL : (values[0] ?? '')}
        onChange={(val) => {
          if (val !== SEVERAL) setFacet(facet.id, val ? [val] : []);
        }}
        placeholder={facet.allLabel}
        searchPlaceholder={`Filter ${facet.label.toLowerCase()}...`}
        options={[
          { value: '', label: facet.allLabel },
          ...(values.length > 1 ? [{ value: SEVERAL, label: `${values.length} selected` }] : []),
          ...options.map((o) => ({
            value: o.value,
            label: o.count === null ? o.label : `${o.label} (${o.count})`,
          })),
        ]}
      />
    );
  };

  /** Facets + time range + date range. Inline grid from md up, bottom sheet below. */
  const renderFilterControls = (inSheet: boolean) => {
    const wrap = (key: string, label: string, control: ReactNode, wide = false) =>
      inSheet ? (
        <div key={key} className="flex min-w-0 flex-col gap-1.5">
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
          wrap(facet.id, facet.label, renderFacetSelect({ facet, options }, inSheet ? 'lg' : 'sm')),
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
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 text-[11px] font-semibold text-slate-600">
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
              <div className="ui-daterange flex h-8 w-full max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 shadow-2xs">
                <span className="shrink-0 text-[11px] font-medium text-slate-500 select-none">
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
                <ArrowRight size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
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

  const emptyState = loadFailure ? (
    <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
      <div className="p-2.5 rounded-full bg-amber-50 text-amber-600">
        <TriangleAlert size={22} aria-hidden="true" />
      </div>
      <strong className="text-xs font-semibold text-slate-700">{loadFailure.title}</strong>
      <span className="text-[11px] text-slate-500 max-w-sm">{loadFailure.hint}</span>
      {loadFailure.action && <div className="mt-1.5">{loadFailure.action}</div>}
    </div>
  ) : (
    <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
      <div className="rounded-full bg-slate-50 p-2.5 text-slate-400">
        {hasData ? <SearchX size={22} /> : <Icon size={22} />}
      </div>
      <strong className="text-xs font-semibold text-slate-700">
        {hasData ? `No matching ${nounPlural}` : emptyTitle}
      </strong>
      <span className="max-w-sm text-[11px] text-slate-500">
        {hasData
          ? 'Try a different search term or remove filters.'
          : (emptyHint ??
            (isCreateAllowed
              ? `Create your first ${noun} to get started.`
              : `No ${nounPlural} available.`))}
      </span>
      <div className="mt-1.5">
        {hasData ? (
          <button
            type="button"
            className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            onClick={clearAll}
          >
            Clear filters
          </button>
        ) : onCreate && isCreateAllowed ? (
          <button
            type="button"
            className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700"
            onClick={onCreate}
          >
            <Plus size={13} /> {createLabel || 'Create'}
          </button>
        ) : null}
      </div>
    </div>
  );

  const headerActions = (
    <>
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => {
          void refreshByUser();
        }}
        disabled={userRefreshing}
        aria-busy={userRefreshing}
        aria-label={userRefreshing ? `Refreshing ${nounPlural}` : 'Refresh'}
        title={isWorkspace ? `Refresh · ${syncedLabel}` : 'Refresh'}
      >
        <RefreshCw
          size={13}
          className={loading || userRefreshing ? 'animate-spin' : ''}
          aria-hidden="true"
        />
      </button>

      {enableDesktopCardView && renderMobileCard && desktopViewModePlacement === 'header' && (
        <ViewModeSwitcher
          viewMode={desktopViewMode}
          onViewModeChange={setDesktopViewMode}
          // Same height as the buttons beside it.
          {...(isWorkspace ? { className: 'min-h-8 items-stretch [&>button]:py-0' } : {})}
        />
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
        <span className={isWorkspace ? 'hidden xl:inline' : 'hidden sm:inline'}>{exportLabel}</span>
      </button>
    </>
  );
  const primaryAction =
    onCreate && isCreateAllowed ? (
      <button type="button" className={headerButtonClass.primary} onClick={onCreate}>
        <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
        <span>{createLabel || 'Create'}</span>
      </button>
    ) : undefined;

  /* ── Workspace layout: applied filters, toolbar ────────── */

  const chips: FilterChip[] = [];
  if (isWorkspace) {
    for (const { facet } of facetOptions) {
      const values = filters[facet.id] ?? [];
      if (values.length === 0) continue;
      chips.push({
        id: facet.id,
        label: facet.label,
        value: values.map((v) => facet.optionLabel?.(v) ?? v).join(', '),
        onRemove: () => setFacet(facet.id, []),
      });
    }
    // "Custom range…" filters nothing by itself; its dates get the chip below.
    if (preset !== 'any' && preset !== 'custom') {
      chips.push({
        id: '__time',
        label: dateLabel,
        value: TIME_PRESETS.find((p) => p.value === preset)?.label ?? preset,
        onRemove: () => {
          setPreset('any');
          setPage(1);
        },
      });
    }
    if (from || to) {
      chips.push({
        id: '__range',
        label: `${dateLabel} date`,
        value:
          from && to
            ? `${formatDate(from)} – ${formatDate(to)}`
            : from
              ? `from ${formatDate(from)}`
              : `until ${formatDate(to)}`,
        onRemove: () => {
          setFrom('');
          setTo('');
          setPreset((prev) => (prev === 'custom' ? 'any' : prev));
          setPage(1);
        },
      });
    }
  }

  // Below xl there is no room for inline filters, so the popover holds all of them.
  const quickFacets = isWorkspace && !isBelowXl ? facetOptions.filter((f) => f.facet.quick) : [];
  const popoverFacets = facetOptions.filter((f) => !quickFacets.includes(f));
  const popoverFilterCount = chips.filter(
    (c) => !quickFacets.some((f) => f.facet.id === c.id),
  ).length;

  const overallCount = server ? server.overall : items.length;

  const filterSections: FilterSection[] = popoverFacets.map(({ facet, options }) => {
    const selectedValues = filters[facet.id] ?? [];
    return {
      id: facet.id,
      label: facet.label,
      description: isServer
        ? `Show ${nounPlural} with this value.`
        : `Show ${nounPlural} that match any ticked option.`,
      options: isServer ? [{ value: '', label: facet.allLabel }, ...options] : options,
      selected: isServer && selectedValues.length === 0 ? [''] : selectedValues,
      multiple: !isServer,
      onChange: (values) => setFacet(facet.id, values.filter(Boolean)),
      count: `${selectedValues.length}/${options.length}`,
    };
  });
  if (dateOf) {
    const dateInputClass =
      'h-8 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
    // Typing dates replaces the preset, and picking a preset clears the dates.
    const setDate = (apply: () => void) => {
      apply();
      setPreset('any');
      setPage(1);
    };
    filterSections.push({
      id: '__date',
      label: `${dateLabel} date`,
      description: 'Pick a period or set your own dates.',
      options: TIME_PRESETS.filter((p) => p.value !== 'custom'),
      selected: from || to ? [] : [preset === 'custom' ? 'any' : preset],
      multiple: false,
      onChange: ([value]) => {
        setPreset((value ?? 'any') as TimePreset);
        setFrom('');
        setTo('');
        setPage(1);
      },
      count: from || to || (preset !== 'any' && preset !== 'custom') ? '1' : undefined,
      extra: (
        <div className="mt-1.5 grid grid-cols-1 gap-2 border-t border-slate-100 px-1.5 pt-2.5 sm:grid-cols-2">
          <label className="min-w-0 text-[11px] text-slate-500">
            From
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setDate(() => setFrom(e.target.value))}
              aria-label={`${dateLabel} from`}
              className={dateInputClass}
            />
          </label>
          <label className="min-w-0 text-[11px] text-slate-500">
            To
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setDate(() => setTo(e.target.value))}
              aria-label={`${dateLabel} to`}
              className={dateInputClass}
            />
          </label>
        </div>
      ),
    });
  }
  const resetPopoverFilters = () => {
    setFilters((prev) => {
      const next = { ...prev };
      for (const { facet } of popoverFacets) delete next[facet.id];
      return next;
    });
    setPreset('any');
    setFrom('');
    setTo('');
    setPage(1);
  };

  const workspaceControls = isWorkspace && (
    <>
      {quickFacets.map((f) => (
        <div key={f.facet.id} className="w-36 shrink-0 2xl:w-44">
          {renderFacetSelect(f, 'sm')}
        </div>
      ))}
      {filterSections.length > 0 && (
        <ToolbarPopover
          label={quickFacets.length > 0 ? 'More filters' : 'Filters'}
          icon={SlidersHorizontal}
          badge={popoverFilterCount > 0 ? popoverFilterCount : undefined}
          active={popoverFilterCount > 0}
          width={600}
          labelOnPhones
        >
          {(close) => (
            <FiltersPanel
              title={quickFacets.length > 0 ? 'More filters' : 'Filters'}
              subtitle={`Narrow the list to the ${nounPlural} you need.`}
              sections={filterSections}
              activeCount={popoverFilterCount}
              applyLabel={resultsLabel}
              onApply={close}
              onReset={resetPopoverFilters}
              summary={
                <>
                  <strong className="text-slate-900">{matchCount}</strong>
                  {totalUnknown ? '' : ` of ${overallCount}`} {nounPlural} shown
                </>
              }
            />
          )}
        </ToolbarPopover>
      )}
      {toolbarExtra}
      {showTableView && (
        <div className="ml-auto shrink-0">
          <ToolbarPopover
            label="Columns"
            icon={Columns3}
            badge={`${visibleColumns.length} of ${columns.length}`}
            width={600}
          >
            {() => (
              <ColumnsPanel
                columns={orderedColumns.map((c) => ({
                  id: c.id,
                  label: c.header,
                  group: c.group,
                  shown: isColumnShown(c),
                  pinned: isPinned(c),
                  locked: c.hideable === false,
                }))}
                groups={columnGroups}
                onToggle={(ids, shown) => {
                  const next = { ...viewPrefs.columns };
                  for (const id of ids) next[id] = shown;
                  setViewPrefs({ ...viewPrefs, columns: next });
                  // A hidden column must not keep ordering the list.
                  if (!shown && sort && ids.includes(sort.id)) setSort(null);
                }}
                onMove={(id, target) => {
                  const order = orderedColumns.map((c) => c.id).filter((other) => other !== id);
                  order.splice(order.indexOf(target.id) + (target.after ? 1 : 0), 0, id);
                  setViewPrefs({ ...viewPrefs, order });
                }}
                onPin={(id, pinned) =>
                  setViewPrefs({
                    ...viewPrefs,
                    pinned: pinned
                      ? [...viewPrefs.pinned, id]
                      : viewPrefs.pinned.filter((other) => other !== id),
                  })
                }
                onReset={() => setViewPrefs(DEFAULT_TABLE_PREFS)}
                canReset={
                  Object.keys(viewPrefs.columns).length > 0 ||
                  viewPrefs.order.length > 0 ||
                  viewPrefs.pinned.length > 0 ||
                  viewPrefs.density !== 'standard'
                }
                density={viewPrefs.density}
                onDensityChange={(density) => setViewPrefs({ ...viewPrefs, density })}
              />
            )}
          </ToolbarPopover>
        </div>
      )}
    </>
  );

  return (
    <div
      className={cx(
        'ui-page',
        isWorkspace ? 'ui-page--workspace' : 'space-y-3',
        accent === 'teal' && 'ui-theme-teal',
        CARD_SCROLL.page,
        Boolean(stats) && 'ui-page--fill-tall',
        concealed && 'hidden!',
        'ui-busy-host',
        userRefreshing && 'is-busy',
      )}
      aria-busy={userRefreshing}
    >
      <HeartbeatLoader active={userRefreshing} label={`Refreshing ${nounPlural}…`} />

      {/* ── Page Header ── */}
      {!isWorkspace && (
        <PageHeader
          overline={overline}
          title={title}
          subtitle={subtitle}
          meta={syncedLabel}
          actions={headerActions}
          primaryAction={primaryAction}
          trailing={afterCreateAction}
        />
      )}

      {stats}

      {error && <Alert>{error}</Alert>}

      <div
        className={cx(
          'flex min-w-0 flex-col overflow-hidden',
          // The workspace layout sits flat on the page: no card around the list.
          !isWorkspace && 'rounded-lg border border-slate-200/90 bg-white shadow-2xs',
          CARD_SCROLL.panel,
        )}
      >
        {isWorkspace && (
          <WorkspaceHeader
            title={title}
            subtitle={subtitle}
            icon={Icon}
            back={back}
            tag={titleTag}
            plainTitle={plainTitle}
            count={syncedAt && !totalUnknown ? overallCount : null}
            syncedLabel={syncedLabel}
            actions={headerActions}
            primaryAction={
              primaryAction || afterCreateAction ? (
                <div className="flex items-center gap-1.5 [&>button:not(:last-child)]:w-auto">
                  {primaryAction}
                  {afterCreateAction}
                </div>
              ) : undefined
            }
          />
        )}

        {isWorkspace && summary}

        {/* Above the filters; in the classic layout it is the panel's first row. */}
        {panelTop}

        {/* ── Optional Quick Filter Tabs Row ── */}
        {tabs && tabs.length > 0 && (
          <div
            className="ui-scroll-x flex shrink-0 flex-nowrap items-center gap-1 border-b border-slate-100 bg-slate-50/60 px-3.5 py-1.5"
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
                    'ui-tap inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                    isActive
                      ? 'border border-slate-200/80 bg-white font-semibold text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900',
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={cx(
                        'rounded px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors',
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
        <div
          className={cx(
            'flex min-w-0 shrink-0 flex-col border-b border-slate-100 bg-white',
            isWorkspace ? 'px-2.5 py-1.5' : 'gap-2.5 px-3 py-2.5 sm:px-3.5',
          )}
        >
          <div className={cx('flex min-w-0 items-center', isWorkspace ? 'gap-1.5' : 'gap-2')}>
            <div
              className={cx(
                'relative min-w-0 flex-1',
                isWorkspace ? 'md:max-w-72' : 'md:w-72 md:flex-none lg:w-80',
              )}
            >
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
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
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-8 pl-8 text-base text-slate-800 placeholder-slate-400 shadow-2xs transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none md:h-8 md:text-xs"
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
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Clear search"
                  data-testid="clear-search-button"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              ) : (
                <span
                  className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 text-[10px] font-medium text-slate-400 select-none md:inline"
                  aria-hidden="true"
                >
                  ⌘K
                </span>
              )}
            </div>

            {/* Phones: one "Filters" button opens the bottom sheet (the workspace layout has its
                Filters panel at every width, see workspaceControls) */}
            {hasFilterControls && !isWorkspace && (
              <button
                type="button"
                onClick={() => setIsFilterSheetOpen(true)}
                className={cx(
                  'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold shadow-2xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 md:hidden',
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
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            )}

            {workspaceControls}

            {/* Legacy mobile-only Cards/Table switch (pages without the desktop toggle) */}
            {renderMobileCard && !enableDesktopCardView && (
              <div
                className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 text-xs shadow-2xs md:hidden"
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
                      'ui-tap cursor-pointer rounded-md px-2.5 text-[11px] font-medium transition-colors',
                      mobileViewMode === mode
                        ? 'bg-white font-semibold text-blue-700 shadow-2xs'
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

            {hasFilterControls && !isWorkspace && !isBelowMd && facetOptions.length === 0 && (
              <div
                className="flex min-w-0 shrink-0 items-center gap-2 max-md:hidden [&>*:first-child]:min-w-[130px]"
                data-testid="data-view-filter-content"
              >
                {renderFilterControls(false)}
              </div>
            )}

            {/* md+: Reset sits at the end of the search row (the workspace strip has its own) */}
            {!isWorkspace && (
              <button
                type="button"
                onClick={clearAll}
                disabled={activeRules === 0}
                className={cx(
                  'hidden h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium shadow-2xs transition-colors md:inline-flex',
                  desktopViewModePlacement === 'header' || !enableDesktopCardView ? 'ml-auto' : '',
                  activeRules > 0
                    ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400 opacity-60',
                )}
                title="Reset all filters"
                data-testid="data-view-reset-filters"
              >
                <span>Reset</span>
                <X size={12} className="text-slate-500" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* md+: every filter in an aligned grid with equal-height controls when facet dropdowns exist */}
          {hasFilterControls && !isWorkspace && !isBelowMd && facetOptions.length > 0 && (
            <div
              className="grid min-w-0 grid-cols-2 items-center gap-2 max-md:hidden lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
              data-testid="data-view-filter-content"
            >
              {renderFilterControls(false)}
            </div>
          )}
        </div>

        {chips.length > 0 && (
          <AppliedFilters
            chips={chips}
            summary={
              <>
                Showing <strong className="text-slate-900">{matchCount}</strong>
                {!totalUnknown && (
                  <>
                    {' of '}
                    <strong className="text-slate-900">{overallCount}</strong>
                  </>
                )}
              </>
            }
            onClearAll={clearAll}
          />
        )}

        {/* ── Cards View ── */}
        {showCardsView && renderMobileCard && (
          <div
            className={cx(
              enableDesktopCardView
                ? cx(
                    isWorkspace ? 'p-2' : 'p-2.5 sm:p-4',
                    'min-h-[220px] w-full min-w-0 border-b border-slate-100 bg-slate-50/50',
                    CARD_SCROLL.list,
                  )
                : cx(
                    'min-h-[220px] space-y-2.5 bg-slate-50/50 p-2.5 sm:p-3 md:hidden',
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
                    ? 'grid w-full min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
                    : 'space-y-2.5'
                }
              >
                {SKELETON_ROWS.slice(0, enableDesktopCardView ? 6 : 4).map((i) => (
                  <div
                    key={i}
                    className="w-full min-w-0 animate-pulse space-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-4 w-32 rounded bg-slate-100" />
                      <div className="h-4 w-16 rounded bg-slate-100" />
                    </div>
                    <div className="h-3 w-48 max-w-full rounded bg-slate-50" />
                    <div className="h-3 w-40 max-w-full rounded bg-slate-50" />
                  </div>
                ))}
              </div>
            ) : pageGroups.length === 0 ? (
              <div className="py-10 text-center">{emptyState}</div>
            ) : (
              <div
                className={
                  enableDesktopCardView
                    ? 'grid w-full min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
                    : 'space-y-2.5'
                }
              >
                {pageGroups.map((group) => (
                  <Fragment key={group.id}>
                    {group.id !== null && (
                      <div className="col-span-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                        {groupHeading(group.id, group.rows.length)}
                      </div>
                    )}
                    {!isCollapsed(group.id) &&
                      group.rows.map((item) =>
                        renderMobileCard(item, {
                          isSel: selected.has(item.id),
                          toggleRow: () => toggleRow(item.id),
                          onEdit: onEdit ? () => onEdit(item) : undefined,
                          onDelete: onDelete ? () => setPendingDelete([item]) : undefined,
                          onView:
                            rowOpensView || view !== 'own'
                              ? () => setViewingId(item.id)
                              : undefined,
                          isUpdateAllowed,
                          isDeleteAllowed,
                          showCheckCol,
                        }),
                      )}
                  </Fragment>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Table View: scrolls sideways inside its own box; Actions stays pinned right ── */}
        {showTableView && (
          // Focusable so keyboard users can scroll it (axe: scrollable-region-focusable).

          <div
            className={cx(
              'no-scrollbar min-w-0 overflow-x-auto overscroll-x-contain md:min-h-0 md:flex-1 md:overflow-y-auto',
              renderMobileCard &&
                !enableDesktopCardView &&
                mobileViewMode === 'card' &&
                'hidden md:block',
              // Lets the group headings take the width of the visible part (see `100cqw`).
              grouping && '@container',
            )}
            data-testid="data-view-table-container"
            role="region"
            aria-label={`${title} table`}
            tabIndex={0}
          >
            <table
              ref={tableRef}
              className={cx(
                'w-full text-left',
                isWorkspace ? 'border-separate border-spacing-0' : 'border-collapse',
              )}
              style={tableMinWidth !== undefined ? { minWidth: tableMinWidth } : undefined}
            >
              <thead className="sticky top-0 z-20 bg-[#f8fafc]">
                <tr className="border-b border-slate-200/90 bg-[#f8fafc] text-[11px] font-semibold text-slate-600">
                  {showCheckCol && (
                    <th
                      {...(pinnedIds.length > 0 && { 'data-pin': '__check', style: { left: 0 } })}
                      className={cx(
                        'sticky top-0 w-9 bg-[#f8fafc] select-none',
                        pinnedIds.length > 0 ? 'z-30' : 'z-20',
                        headingsPerGroup
                          ? hiddenHeadClass
                          : isWorkspace
                            ? headCellClass
                            : 'px-3.5 py-2',
                      )}
                    >
                      <input
                        type="checkbox"
                        className={cx(
                          'h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500',
                          isWorkspace && 'block',
                        )}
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
                  {visibleColumns.map((c) => {
                    const sorted = sort?.id === c.id ? sort.dir : null;
                    const pinned = pinnedIds.includes(c.id);
                    return (
                      <th
                        key={c.id}
                        data-pin={pinned ? c.id : undefined}
                        style={{
                          ...(c.width !== undefined && { width: c.width }),
                          ...(pinned && pinStyle(c.id)),
                        }}
                        className={cx(
                          'sticky top-0 bg-[#f8fafc] whitespace-nowrap',
                          pinned ? 'z-30' : 'z-20',
                          headingsPerGroup ? hiddenHeadClass : headCellClass,
                          !headingsPerGroup && gridLine(c),
                          hideClass(c),
                        )}
                        aria-sort={
                          sorted === 'asc'
                            ? 'ascending'
                            : sorted === 'desc'
                              ? 'descending'
                              : undefined
                        }
                      >
                        {headingsPerGroup ? (
                          <span className="sr-only">{c.header}</span>
                        ) : c.sort ? (
                          sortButton(c, sorted)
                        ) : (
                          <span>{c.header}</span>
                        )}
                      </th>
                    );
                  })}
                  {showActionsCol && (
                    <th
                      className={cx(
                        'sticky top-0 right-0 z-30 bg-[#f8fafc] text-right font-semibold whitespace-nowrap',
                        headingsPerGroup
                          ? hiddenHeadClass
                          : isWorkspace
                            ? 'px-2.5 py-1.5 shadow-[inset_0_-1px_0_#e2e8f0,-4px_0_6px_-2px_rgba(0,0,0,0.05)]'
                            : 'px-3 py-2 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)] xl:px-3.5',
                      )}
                    >
                      {headingsPerGroup ? <span className="sr-only">Actions</span> : 'Actions'}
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
                          <div className="h-3.5 w-3.5 rounded bg-slate-100" />
                        </td>
                      )}
                      {visibleColumns.map((c, ci) => (
                        <td key={c.id} className={cx('px-3.5 py-2', hideClass(c))}>
                          {ci === 0 ? (
                            <div className="flex items-center gap-2.5">
                              <div className="h-7 w-7 shrink-0 rounded-full bg-slate-100" />
                              <div className="flex-1 space-y-1">
                                <div className="h-3 w-28 rounded bg-slate-100" />
                                <div className="h-2 w-16 rounded bg-slate-50" />
                              </div>
                            </div>
                          ) : (
                            <div
                              className="h-3 rounded bg-slate-100"
                              style={{ width: `${50 + ((i * 7 + ci * 13) % 40)}%` }}
                            />
                          )}
                        </td>
                      ))}
                      {showActionsCol && (
                        <td className="sticky right-0 z-10 bg-white px-3.5 py-2 text-right shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                          <div className="ml-auto h-4 w-4 rounded bg-slate-100" />
                        </td>
                      )}
                    </tr>
                  ))
                ) : pageGroups.length === 0 ? (
                  <tr>
                    <td colSpan={colSpan} className="py-12 text-center">
                      {emptyState}
                    </td>
                  </tr>
                ) : (
                  pageGroups.map((group) => (
                    <Fragment key={group.id}>
                      {group.id !== null && (
                        <tr>
                          <th
                            colSpan={colSpan}
                            scope="rowgroup"
                            className={cx('bg-slate-50 p-0 font-normal', rowLine)}
                          >
                            {/* Stays in view while the columns scroll sideways. */}
                            <div className="sticky left-0 w-[100cqw] px-2.5 py-1.5">
                              {groupHeading(group.id, group.rows.length)}
                            </div>
                          </th>
                        </tr>
                      )}
                      {headingsPerGroup &&
                        group.id !== null &&
                        group.rows.length > 0 &&
                        !isCollapsed(group.id) &&
                        groupColumnsRow(group.id)}
                      {!isCollapsed(group.id) &&
                        group.rows.map((item) => {
                          const isSel = selected.has(item.id);
                          return (
                            <tr
                              key={item.id}
                              className={cx(
                                'group transition-colors duration-100 hover:bg-slate-50/70',
                                isSel && 'bg-blue-50/40',
                                !disableRowClick &&
                                  (onRowClick || (onEdit && isUpdateAllowed) || rowOpensView) &&
                                  'cursor-pointer',
                                (activeId === item.id || (rowOpensView && viewingId === item.id)) &&
                                  'bg-blue-50/60',
                              )}
                              onClick={(e) => {
                                if (disableRowClick) return;
                                // Let buttons, links, inputs, and selects handle their own clicks
                                if (
                                  (e.target as HTMLElement).closest(
                                    'button, input, a, label, select',
                                  )
                                )
                                  return;
                                if (onRowClick) {
                                  onRowClick(item);
                                } else if (rowOpensView) {
                                  setViewingId(item.id);
                                } else if (onEdit && isUpdateAllowed) {
                                  onEdit(item);
                                }
                              }}
                            >
                              {/* Checkbox */}
                              {showCheckCol && (
                                <td
                                  className={cx(
                                    'w-9',
                                    pinnedIds.length > 0 &&
                                      cx('left-0', pinnedCellClass(isSel || activeId === item.id)),
                                    isWorkspace ? cx('align-middle', cellClass) : 'px-3.5 py-2',
                                    rowLine,
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    className={cx(
                                      'h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500',
                                      isWorkspace && 'block',
                                    )}
                                    checked={isSel}
                                    onChange={() => toggleRow(item.id)}
                                    aria-label={`Select ${nameOf ? nameOf(item) : noun}`}
                                  />
                                </td>
                              )}

                              {/* Data Columns */}
                              {visibleColumns.map((c) => (
                                <td
                                  key={c.id}
                                  style={pinnedIds.includes(c.id) ? pinStyle(c.id) : undefined}
                                  className={cx(
                                    pinnedIds.includes(c.id) &&
                                      pinnedCellClass(isSel || activeId === item.id),
                                    'align-middle text-xs whitespace-nowrap',
                                    cellClass,
                                    rowLine,
                                    gridLine(c),
                                    hideClass(c),
                                  )}
                                >
                                  {c.cell(item)}
                                </td>
                              ))}

                              {/* Action Buttons */}
                              {showActionsCol && (
                                <td
                                  className={cx(
                                    cellClass,
                                    rowLine,
                                    'sticky right-0 z-10 text-right align-middle whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)] transition-colors duration-100',
                                    isSel
                                      ? 'bg-blue-50/90 group-hover:bg-blue-100/70'
                                      : activeId === item.id
                                        ? 'bg-blue-50/90 group-hover:bg-blue-100/70'
                                        : 'bg-white group-hover:bg-slate-50',
                                  )}
                                >
                                  <div className="ui-row-actions flex items-center justify-end gap-1">
                                    {view !== 'own' && (
                                      <button
                                        type="button"
                                        className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-indigo-500"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openView(item);
                                        }}
                                        aria-label={`View ${rowName(item)}`}
                                        title="View"
                                      >
                                        <Eye size={14} aria-hidden="true" />
                                      </button>
                                    )}
                                    {rowActions?.(item)}
                                    {(!rowActions || keepDefaultActions) &&
                                      onEdit &&
                                      isUpdateAllowed && (
                                        <button
                                          type="button"
                                          className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-indigo-500"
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
                                    {(!rowActions || keepDefaultActions) &&
                                      onDelete &&
                                      isDeleteAllowed && (
                                        <button
                                          type="button"
                                          className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-indigo-500"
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
                        })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Bulk Action Bar */}
        {selectedItems.length > 0 && showCheckCol && (
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-blue-100 bg-blue-50/80 px-3 py-2 text-xs text-blue-900 sm:px-4"
            role="toolbar"
            aria-label="Bulk actions"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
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
                className="ui-tap cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                onClick={() => setSelected(new Set())}
              >
                Clear selection
              </button>
              {bulkActions?.(selectedItems, () => setSelected(new Set()))}
              {onDelete && isDeleteAllowed && (
                <button
                  type="button"
                  className="ui-tap inline-flex cursor-pointer items-center justify-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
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
            dense={isWorkspace}
            onPageChange={(p) => setPage(p)}
            onPerPageChange={(n) => {
              setPerPage(n);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* ── Phones: filter bottom sheet ── */}
      {hasFilterControls && !isWorkspace && (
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

      {viewing && (
        <RowViewDrawer
          item={viewing}
          name={rowName(viewing)}
          noun={noun}
          icon={Icon}
          columns={columns}
          groups={columnGroups}
          extra={viewExtra?.(viewing)}
          profile={viewProfile?.(viewing)}
          onClose={() => setViewingId(null)}
          onEdit={
            onEdit && isUpdateAllowed
              ? () => {
                  setViewingId(null);
                  onEdit(viewing);
                }
              : undefined
          }
          open={
            viewOpenLabel && onRowClick
              ? {
                  label: viewOpenLabel,
                  onClick: () => {
                    setViewingId(null);
                    onRowClick(viewing);
                  },
                }
              : undefined
          }
        />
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
                  <strong>{nameOf ? nameOf(pendingDelete[0]) : noun}</strong> will be permanently
                  removed.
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
  nameClassName,
}: {
  name: string;
  sub?: ReactNode;
  avatarSrc?: string | null | undefined;
  onOpen?: (() => void) | undefined;
  nameClassName?: string;
}) {
  return (
    <PrimaryAvatarCell
      name={name}
      {...(sub !== undefined ? { sub } : {})}
      {...(avatarSrc !== undefined ? { avatarSrc } : {})}
      {...(onOpen !== undefined ? { onOpen } : {})}
      {...(nameClassName !== undefined ? { nameClassName } : {})}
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
