import { CalendarPlus, Eye, UserRound, Users } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { RecordAction, RecordCard } from '../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { StatusDot } from '../../components/ui/primitives';
import { activeStatus } from '../../components/ui/ProfileDrawer';
import { StatStrip } from '../../components/ui/StatStrip';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
import { inScope, type PeopleScope, peopleStats } from './shiftStats';
import { type PersonWithShift, type ShiftMeta, SHORT_TYPE_LABEL } from './shiftTypes';
import { controlClass, ResolutionChip } from './shiftUi';

type Row = PersonWithShift & { id: string };

const FACETS: Facet<Row>[] = [
  { id: 'role', label: 'Role', allLabel: 'All roles', quick: true, value: (p) => p.role },
  {
    id: 'department',
    label: 'Department',
    allLabel: 'All departments',
    quick: true,
    value: (p) => p.department,
  },
  {
    id: 'branch',
    label: 'Branch',
    allLabel: 'All branches',
    quick: true,
    value: (p) => p.branch_name,
  },
  {
    id: 'shift',
    label: 'Shift',
    allLabel: 'All shifts',
    value: (p) => p.today.shift?.name,
  },
];

const COLUMN_GROUPS = [
  { id: 'person', label: 'Person', description: 'Who they are and where they work.' },
  { id: 'shift', label: 'Shift', description: 'What they work on the chosen date.' },
];

const shiftText = (p: Row) =>
  p.today.shift?.name ?? (p.today.status === 'WEEK_OFF' ? 'Weekly off' : 'Unassigned');

const plain = (value: string | null) => value ?? <span className="ui-muted">—</span>;

const COLUMNS: Column<Row>[] = [
  {
    id: 'name',
    header: 'Person',
    group: 'person',
    hideable: false,
    sort: (p) => p.name.toLowerCase(),
    exportAs: [
      { header: 'Name', value: (p) => p.name },
      { header: 'Email', value: (p) => p.email },
    ],
    cell: (p) => (
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium text-slate-800">{p.name}</span>
        <span className="ui-cell-sub truncate">{p.email ?? 'No email'}</span>
      </div>
    ),
  },
  {
    id: 'role',
    header: 'Role',
    group: 'person',
    sort: (p) => p.role ?? '',
    cell: (p) => plain(p.role),
  },
  {
    id: 'department',
    header: 'Department',
    group: 'person',
    hideBelow: 'xl',
    sort: (p) => p.department ?? '',
    cell: (p) => plain(p.department),
  },
  {
    id: 'branch_name',
    header: 'Branch',
    group: 'person',
    hideBelow: 'lg',
    sort: (p) => p.branch_name ?? '',
    cell: (p) => plain(p.branch_name),
  },
  {
    id: 'shift',
    header: 'Shift',
    group: 'shift',
    sort: shiftText,
    exportAs: [
      { header: 'Shift', value: shiftText },
      {
        header: 'Assignment type',
        value: (p) => (p.today.source ? SHORT_TYPE_LABEL[p.today.source] : ''),
      },
      { header: 'Conflict', value: (p) => p.today.conflict },
    ],
    cell: (p) => <ResolutionChip r={p.today} />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'person',
    hideBelow: 'md',
    exportValue: (p) => (p.active ? 'Active' : 'Inactive'),
    cell: (p) => <StatusDot active={p.active} />,
  },
];

interface Loaded {
  items: Row[];
  error: string;
  syncedAt: number | null;
}

/** Everyone with the shift they work on one date. */
function usePeople(date: string, reloadKey: number) {
  const [loaded, setLoaded] = useState<Loaded>({ items: [], error: '', syncedAt: null });
  const [loading, setLoading] = useState(false);
  // Stepping quickly through dates: only the answer to the last request counts.
  const lastRequest = useRef(0);

  const load = useMemo(
    () => async () => {
      if (!date) return;
      lastRequest.current += 1;
      const request = lastRequest.current;
      setLoading(true);
      let next: (prev: Loaded) => Loaded;
      try {
        const res = await api.get<{ data: { users: PersonWithShift[] } }>('shifts/users', {
          params: { date },
        });
        const items = res.data.data.users.map((p) => ({ ...p, id: p.user_id }));
        next = () => ({ items, error: '', syncedAt: Date.now() });
      } catch (err) {
        // The people of another date must not stand under this one.
        next = () => ({
          items: [],
          error: getErrorMessage(err, 'Could not load people.'),
          syncedAt: null,
        });
      }
      if (request !== lastRequest.current) return;
      setLoaded(next);
      setLoading(false);
    },
    [date],
  );

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  return { ...loaded, loading, refresh: load };
}

export default function PeopleTab({
  tabs,
  meta,
  canAssign,
  reloadKey,
  onAssign,
}: {
  tabs: ReactNode;
  meta: ShiftMeta | null;
  canAssign: boolean;
  reloadKey: number;
  onAssign: (preset: AssignPreset | null) => void;
}) {
  const [pickedDate, setDate] = useState('');
  const date = pickedDate || (meta?.today ?? '');
  const [scope, setScope] = useState<PeopleScope>('ACTIVE');
  const resource = usePeople(date, reloadKey);

  return (
    <DataView
      moduleSlug="SHIFT_ASSIGNMENTS"
      prefsKey="SHIFT_ASSIGNMENT_PEOPLE"
      canCreate={canAssign}
      canUpdate={false}
      canDelete={false}
      layout="workspace"
      accent="teal"
      title="Shift Management"
      subtitle="Who works which shift on the chosen date, and who still has none."
      icon={Users}
      noun="person"
      nounPlural="people"
      columnGroups={COLUMN_GROUPS}
      summary={
        resource.error ? null : (
          <StatStrip
            label="Shift assignments summary"
            items={peopleStats(resource.items, scope, setScope)}
            loading={!resource.syncedAt}
          />
        )
      }
      panelTop={tabs}
      resource={resource}
      scope={date}
      activeTab={scope}
      tabFilter={inScope}
      searchPlaceholder="Search name, email, role…"
      searchFields={(p) => [p.name, p.email, p.role, p.department, p.branch_name, shiftText(p)]}
      facets={FACETS}
      columns={COLUMNS}
      nameOf={(p) => p.name}
      viewProfile={(p) => ({ name: p.name, sub: p.role, status: activeStatus(p.active) })}
      minTableWidth={720}
      enableDesktopCardView
      desktopViewModePlacement="header"
      renderMobileCard={(p, h) => (
        <RecordCard
          key={p.id}
          testId={`shift-person-card-${p.id}`}
          icon={UserRound}
          name={p.name}
          sub={p.email ?? 'No email'}
          badge={<StatusDot active={p.active} />}
          details={[
            { label: 'Role', value: p.role ?? '—' },
            { label: 'Department', value: p.department ?? '—' },
            { label: 'Branch', value: p.branch_name ?? '—' },
            { label: 'Shift', value: <ResolutionChip r={p.today} /> },
          ]}
          footer={date ? `Shift on ${date}` : 'Shift today'}
          selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
          onOpen={h.onView}
          actions={
            <>
              {canAssign && p.active && (
                <RecordAction
                  icon={CalendarPlus}
                  text="Assign"
                  label={`Assign shift to ${p.name}`}
                  onClick={() => onAssign({ userIds: [p.user_id], date })}
                />
              )}
              {h.onView && <RecordAction icon={Eye} label={`View ${p.name}`} onClick={h.onView} />}
            </>
          }
        />
      )}
      emptyTitle="No people yet"
      emptyHint="Doctors and staff appear here once they are added."
      extraActions={
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Shift date"
          title="Shift date"
          className={`${controlClass} w-40! shrink-0 cursor-pointer font-semibold md:w-32!`}
        />
      }
      createLabel="Assign shift"
      {...(canAssign && {
        onCreate: () => onAssign({ date }),
        rowActions: (p: Row) =>
          p.active && (
            <button
              type="button"
              className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              onClick={() => onAssign({ userIds: [p.user_id], date })}
              aria-label={`Assign shift to ${p.name}`}
            >
              <CalendarPlus size={12} aria-hidden="true" /> Assign
            </button>
          ),
        // Inactive people cannot be given a shift.
        ...(scope !== 'INACTIVE' && {
          bulkActions: (items: Row[]) => {
            const userIds = items.filter((p) => p.active).map((p) => p.user_id);
            return (
              userIds.length > 0 && (
                <button
                  type="button"
                  className={`${headerButtonClass.primary} h-7! w-auto!`}
                  onClick={() => onAssign({ userIds, date })}
                >
                  <CalendarPlus size={12} aria-hidden="true" />
                  <span>Assign to selected</span>
                </button>
              )
            );
          },
        }),
      })}
    />
  );
}
