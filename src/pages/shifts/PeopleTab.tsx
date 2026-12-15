import { Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CalendarPlus, RefreshCw, Users } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';

import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Alert, Badge, cx } from '../../components/ui/primitives';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
import { filterQuery, type PeopleFilterState, type PersonWithShift, type ShiftMeta } from './shiftTypes';
import { Panel, PanelBar, PeopleFilters, ResolutionChip, SummaryChips } from './shiftUi';

type StatusFilter = 'ALL' | 'ASSIGNED' | 'UNASSIGNED' | 'WEEK_OFF' | 'CONFLICT' | 'INACTIVE';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'Any shift status' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'UNASSIGNED', label: 'Unassigned' },
  { value: 'WEEK_OFF', label: 'Weekly off' },
  { value: 'CONFLICT', label: 'Conflicts' },
  { value: 'INACTIVE', label: 'Inactive people' },
];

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
  const [filters, setFilters] = useState<PeopleFilterState>({});
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [rows, setRows] = useState<PersonWithShift[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!date) return;
    setLoading(true);
    try {
      const qs = filterQuery(filters);
      const res = await api.get<{ data: { users: PersonWithShift[] } }>(`shifts/users?date=${date}${qs ? `&${qs}` : ''}`);
      setRows(res.data.data.users);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load people.'));
    } finally {
      setLoading(false);
    }
  }, [date, filters]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches when the query changes; the loading flag is part of that request.
    void load();
  }, [load, reloadKey]);

  const visible = useMemo(
    () =>
      rows.filter((p) => {
        if (status === 'INACTIVE') return !p.active;
        if (!p.active) return false;
        if (status === 'ALL') return true;
        return status === 'CONFLICT' ? p.today.conflict : p.today.status === status;
      }),
    [rows, status]
  );
  const counts = useMemo(() => {
    const act = rows.filter((p) => p.active);
    return {
      assigned: act.filter((p) => p.today.status === 'ASSIGNED').length,
      unassigned: act.filter((p) => p.today.status === 'UNASSIGNED').length,
      off: act.filter((p) => p.today.status === 'WEEK_OFF').length,
      conflicts: act.filter((p) => p.today.conflict).length,
    };
  }, [rows]);

  const columns: ColumnsType<PersonWithShift> = [
    {
      title: 'Person',
      dataIndex: 'name',
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (_, p) => (
        <div className="flex flex-col min-w-0">
          <span className="text-[13px] font-medium text-slate-800 truncate">{p.name}</span>
          <span className="text-[11.5px] text-slate-500 truncate">{p.email ?? '—'}</span>
        </div>
      ),
    },
    {
      title: 'Role',
      dataIndex: 'role',
      sorter: (a, b) => (a.role ?? '').localeCompare(b.role ?? ''),
      render: (_, p) => <span className="text-xs text-slate-700">{p.role ?? '—'}</span>,
    },
    {
      title: 'Department',
      dataIndex: 'department',
      responsive: ['xl'],
      render: (_, p) => <span className="text-xs text-slate-700">{p.department ?? '—'}</span>,
    },
    {
      title: 'Branch',
      dataIndex: 'branch_name',
      responsive: ['lg'],
      render: (_, p) => <span className="text-xs text-slate-700">{p.branch_name ?? '—'}</span>,
    },
    { title: 'Shift', key: 'today', render: (_, p) => <ResolutionChip r={p.today} /> },
    {
      title: 'Status',
      key: 'status',
      responsive: ['md'],
      render: (_, p) => (p.active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>),
    },
    ...(canAssign
      ? [
          {
            title: <span className="sr-only">Actions</span>,
            key: 'act',
            align: 'right' as const,
            width: 96,
            render: (_: unknown, p: PersonWithShift) =>
              p.active ? (
                <button
                  type="button"
                  className="ui-tap inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50 cursor-pointer"
                  onClick={() => onAssign({ userIds: [p.user_id], date })}
                  aria-label={`Assign shift to ${p.name}`}
                >
                  <CalendarPlus size={12} aria-hidden="true" /> Assign
                </button>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <div className="ui-page space-y-3">
      <PageHeader
        overline="Workforce"
        title="Shift Management"
        subtitle="Who works which shift on the chosen date, and who still has none."
        icon={Users}
        actions={
          <button type="button" className={headerButtonClass.icon} onClick={() => {
            void load();
          }} aria-label="Refresh" title="Refresh">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        }
        primaryAction={
          canAssign ? (
            <button type="button" className={headerButtonClass.primary} onClick={() => onAssign({ date })}>
              <CalendarPlus size={13} aria-hidden="true" />
              <span>Assign shift</span>
            </button>
          ) : undefined
        }
      />
      {error && <Alert>{error}</Alert>}

      <Panel>
        {tabs}
        <PanelBar>
          <PeopleFilters meta={meta} value={filters} onChange={setFilters}>
            <SearchableSelect
              size="sm"
              aria-label="Shift status"
              value={status}
              onChange={(v) => setStatus((v || 'ALL') as StatusFilter)}
              options={STATUS_OPTIONS}
              searchable={false}
              isSet={status !== 'ALL'}
            />
            <div className="flex items-center gap-1.5 h-10 md:h-8 px-2.5 rounded-lg border border-slate-200 bg-white shadow-2xs min-w-0">
              <span className="text-[11px] font-medium text-slate-500 shrink-0">Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Shift date"
                className="flex-1 min-w-0 bg-transparent text-base md:text-xs text-slate-700 outline-none cursor-pointer"
              />
            </div>
          </PeopleFilters>
        </PanelBar>

        <div
          className={cx(
            'flex flex-wrap items-center justify-between gap-2 px-3 sm:px-3.5 py-2 border-b border-slate-100',
            selected.length > 0 ? 'bg-blue-50/60' : 'bg-slate-50/60'
          )}
        >
          {selected.length > 0 ? (
            <>
              <span className="text-xs font-semibold text-blue-800">{selected.length} selected</span>
              <div className="flex items-center gap-2">
                <button type="button" className="ui-tap h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white cursor-pointer" onClick={() => setSelected([])}>
                  Clear
                </button>
                <button type="button" className={cx(headerButtonClass.primary, 'w-auto')} onClick={() => onAssign({ userIds: selected, date })}>
                  <CalendarPlus size={13} aria-hidden="true" />
                  <span>Assign to selected</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <SummaryChips
                items={[
                  { label: 'assigned', count: counts.assigned, tone: 'green' },
                  { label: 'unassigned', count: counts.unassigned, tone: 'amber' },
                  { label: 'weekly off', count: counts.off, tone: 'violet' },
                  { label: 'conflicts', count: counts.conflicts, tone: 'red', hideZero: true },
                ]}
              />
              {canAssign && <span className="text-[11.5px] text-slate-500">Tick people to assign them together.</span>}
            </>
          )}
        </div>

        <Table<PersonWithShift>
          rowKey="user_id"
          size="middle"
          loading={loading}
          dataSource={visible}
          columns={columns}
          pagination={{ pageSize: 25, showSizeChanger: true, size: 'small', style: { padding: '0 14px' } }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No people match these filters.' }}
          {...(canAssign
            ? {
                rowSelection: {
                  selectedRowKeys: selected,
                  onChange: (keys) => setSelected(keys.map(String)),
                  getCheckboxProps: (p: PersonWithShift) => ({ disabled: !p.active }),
                },
              }
            : {})}
        />
      </Panel>
    </div>
  );
}
