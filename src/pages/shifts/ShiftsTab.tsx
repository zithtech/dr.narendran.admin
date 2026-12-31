import { App } from 'antd';
import { CalendarPlus, Clock, Eye, Pencil, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { RecordAction, RecordCard } from '../../components/RecordCard';
import { type Column, DataView, type Facet, PrimaryCell } from '../../components/ui/DataView';
import { statusFacet } from '../../components/ui/facets';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { Badge, StatusDot } from '../../components/ui/primitives';
import { StatStrip } from '../../components/ui/StatStrip';
import { usePermission } from '../../context/PermissionContext';
import { deleteWithView, saveWithView, usePagedResource, withRows } from '../../hooks/usePagedResource';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { plural } from '../networkStats';
import type { AssignPreset } from './AssignShiftDrawer';
import { ShiftDrawer } from './ShiftDrawers';
import ShiftFormDrawer from './ShiftFormDrawer';
import { shiftStats } from './shiftStats';
import { minutesLabel, type Shift, type ShiftMeta, shiftWindow, titleCase } from './shiftTypes';

const FACETS: Facet<Shift>[] = [
  {
    quick: true,
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    value: (s) => s.shift_type,
    optionLabel: titleCase,
  },
  {
    quick: true,
    id: 'branch',
    label: 'Branch',
    allLabel: 'All branches',
    value: (s) => s.branch_name ?? 'All branches',
  },
  { ...statusFacet<Shift>(), quick: true },
];

const DELETE_WARNING =
  'A shift that has assignments or attendance records cannot be deleted; deactivate it instead.';

const COLUMN_GROUPS = [
  { id: 'shift', label: 'Shift details', description: 'What the shift is and when it runs.' },
  { id: 'use', label: 'Who & usage', description: 'Who can work it and whether it is in use.' },
];

/** What a change of a shift answers: the shift, and with the view the list and meta too. */
interface ShiftAnswer {
  status: string;
  data?: unknown;
  list?: unknown;
  shiftMeta?: ShiftMeta;
}

export default function ShiftsTab({
  meta,
  tabs,
  canAssign,
  onAssign,
  reloadKey,
  onChanged,
}: {
  meta: ShiftMeta | null;
  tabs: ReactNode;
  canAssign: boolean;
  onAssign: (preset: AssignPreset | null) => void;
  /** Changes when assignments were saved, which the figures count. */
  reloadKey: number;
  /**
   * A shift was added, changed or deleted here. `shiftMeta` is the reference data as the
   * server sent it with the change; without it the page loads it again.
   */
  onChanged: (shiftMeta?: ShiftMeta) => void;
}) {
  const list = usePagedResource<Omit<Shift, 'status'>>('shifts', 'shifts', {
    _: String(reloadKey),
  });
  const resource = useMemo(() => {
    const rows = withRows(list, (s): Shift => ({
      ...s,
      status: s.is_active ? 'ACTIVE' : 'INACTIVE',
    }));
    return {
      ...rows,
      refresh: async () => {
        await list.refresh();
        onChanged();
      },
    };
  }, [list, onChanged]);
  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isCreatable = canCreate('SHIFT_MANAGEMENT');
  const isUpdatable = canUpdate('SHIFT_MANAGEMENT');
  const isDeletable = canDelete('SHIFT_MANAGEMENT');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((s) => s.id === viewingId) ?? null) : null;
  const [editing, setEditing] = useState<Shift | null>(null);
  const [open, setOpen] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const openEditor = (s: Shift | null) => {
    if (s ? !isUpdatable : !isCreatable) return;
    setEditing(s);
    setOpen(true);
  };

  // Changes send the table's view: their answers bring the row or page, and the reference
  // data, so neither the list nor the meta loads again.
  const withView = (view: Record<string, string | number | undefined> | undefined) =>
    view ? { params: view } : undefined;
  const saveShift = async (id: string | null, body: Record<string, unknown>) => {
    if (id) {
      const res = await saveWithView(list, id, (view) =>
        api.put<ShiftAnswer>(`shifts/${id}`, body, withView(view)),
      );
      onChanged(res.data.shiftMeta);
      return;
    }
    // A new shift's place in the view is the server's to work out: the page loads again.
    const res = await api.post<ShiftAnswer>('shifts', body, withView({ paged: 'true' }));
    await list.refresh();
    onChanged(res.data.shiftMeta);
  };
  const deleteShift = async (s: Shift) => {
    const res = await deleteWithView(list, (view) =>
      api.delete<ShiftAnswer>(`shifts/${s.id}`, withView(view)),
    );
    // Otherwise DataView reloads through resource.refresh, the meta with it.
    if (res.listUpdated) onChanged(res.data.shiftMeta);
    return res;
  };

  // The status switch lives in the memoised columns: it reads the list as it is now.
  const latestList = useRef(list);
  useEffect(() => {
    latestList.current = list;
  }, [list]);

  const toggle = async (s: Shift, active: boolean) => {
    setToggling(s.id);
    try {
      const res = await saveWithView(latestList.current, s.id, (view) =>
        api.patch<ShiftAnswer>(`shifts/${s.id}/status`, { isActive: active }, withView(view)),
      );
      void message.success(`${s.name} ${active ? 'activated' : 'deactivated'}`);
      onChanged(res.data.shiftMeta);
    } catch (err) {
      void message.error(getErrorMessage(err, 'Could not change the shift status.'));
    } finally {
      setToggling(null);
    }
  };

  const columns: Column<Shift>[] = useMemo(
    () => [
      {
        id: 'name',
        group: 'shift',
        hideable: false,
        header: 'Shift',
        sort: (s) => s.name.toLowerCase(),
        exportValue: (s) => s.name,
        cell: (s, openView) => (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: s.color_code }}
            />
            <PrimaryCell
              name={s.name}
              sub={s.description ?? titleCase(s.shift_type)}
              {...(openView && { onOpen: openView })}
            />
          </div>
        ),
      },
      {
        id: 'code',
        group: 'shift',
        header: 'Code',
        sort: (s) => s.code,
        exportValue: (s) => s.code,
        cell: (s) => <Badge mono>{s.code}</Badge>,
        // The code stands in the drawer's header.
        viewAs: (s) => [
          { label: 'Category', value: titleCase(s.shift_type) },
          { label: 'Description', value: s.description },
        ],
      },
      {
        id: 'timing',
        group: 'shift',
        header: 'Timing',
        sort: (s) => s.start_time,
        exportValue: (s) => shiftWindow(s),
        cell: (s) => (
          <div className="flex flex-col">
            <span className="font-medium text-slate-800">{shiftWindow(s)}</span>
            <span className="text-[11.5px] text-slate-500">
              {minutesLabel(s.working_minutes)} working
              {s.break_minutes ? ` · ${s.break_minutes}m break` : ''} · {s.grace_period_minutes}m
              grace
            </span>
          </div>
        ),
      },
      {
        id: 'roles',
        group: 'use',
        header: 'Roles',
        hideBelow: 'lg',
        exportValue: (s) =>
          s.applicable_roles?.length ? s.applicable_roles.join(', ') : 'All roles',
        cell: (s) =>
          s.applicable_roles?.length ? (
            <div className="flex flex-wrap gap-1">
              {s.applicable_roles.map((r) => (
                <Badge key={r}>{r}</Badge>
              ))}
            </div>
          ) : (
            <span className="ui-muted">All roles</span>
          ),
      },
      {
        id: 'scope',
        group: 'use',
        header: 'Branch / dept.',
        hideBelow: 'xl',
        exportValue: (s) =>
          [s.branch_name ?? 'All branches', s.department].filter(Boolean).join(' · '),
        cell: (s) => (
          <div className="flex flex-col text-[12.5px]">
            <span>{s.branch_name ?? 'All branches'}</span>
            {s.department && <span className="ui-muted">{s.department}</span>}
          </div>
        ),
      },
      {
        id: 'assignments',
        group: 'use',
        header: 'In use',
        hideBelow: 'lg',
        sort: (s) => s.active_assignments ?? 0,
        exportValue: (s) => String(s.active_assignments ?? 0),
        cell: (s) => plural(s.active_assignments ?? 0, 'assignment'),
      },
      {
        id: 'status',
        group: 'use',
        header: 'Status',
        sort: (s) => s.status,
        exportValue: (s) => (s.is_active ? 'Active' : 'Inactive'),
        cell: (s) =>
          isUpdatable ? (
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                role="switch"
                className="ui-switch"
                checked={s.is_active}
                disabled={toggling === s.id}
                onChange={(e) => {
                  void toggle(s, e.target.checked);
                }}
                aria-label={`${s.is_active ? 'Deactivate' : 'Activate'} ${s.name}`}
              />
              <StatusDot active={s.is_active} />
            </div>
          ) : (
            <StatusDot active={s.is_active} />
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isUpdatable, toggling],
  );

  return (
    <>
      <DataView
        moduleSlug="SHIFT_MANAGEMENT"
        fallbackSlugs={['SHIFT_ASSIGNMENTS']}
        canDelete={isDeletable}
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Shift summary"
              items={shiftStats(resource.server)}
              loading={!resource.syncedAt}
            />
          )
        }
        title="Shift Management"
        subtitle="Define working shifts, then assign them to people from the Assignments or Calendar tab."
        panelTop={tabs}
        extraActions={
          canAssign ? (
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={() => onAssign(null)}
            >
              <CalendarPlus size={13} className="text-slate-500" aria-hidden="true" />
              <span>Assign shift</span>
            </button>
          ) : undefined
        }
        icon={Clock}
        noun="shift"
        nounPlural="shifts"
        resource={resource}
        searchPlaceholder="Search shift, code, role…"
        facets={FACETS}
        dateOf={(s) => s.created_at}
        columns={columns}
        createLabel="New shift"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteShift}
        deleteWarning={DELETE_WARNING}
        nameOf={(s) => s.name}
        onRowClick={(s) => setViewingId(s.id)}
        activeId={viewingId}
        minTableWidth={820}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(s, h) => (
          <RecordCard
            key={s.id}
            testId={`shift-card-${s.id}`}
            icon={Clock}
            name={s.name}
            code={s.code}
            codeLabel="shift code"
            sub={s.description ?? titleCase(s.shift_type)}
            badge={<StatusDot active={s.is_active} />}
            details={[
              {
                label: 'Timing',
                value: shiftWindow(s),
                sub: `${minutesLabel(s.working_minutes)} working`,
              },
              { label: 'Category', value: titleCase(s.shift_type) },
              {
                label: 'Roles',
                value: s.applicable_roles?.length ? s.applicable_roles.join(', ') : 'All roles',
              },
              {
                label: 'Branch / dept.',
                value: s.branch_name ?? 'All branches',
                sub: s.department ?? undefined,
              },
            ]}
            footer={`In use: ${plural(s.active_assignments ?? 0, 'assignment')}`}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            onOpen={h.onView}
            actions={
              <>
                {h.isUpdateAllowed && h.onEdit && (
                  <RecordAction icon={Pencil} label={`Edit ${s.name}`} onClick={h.onEdit} />
                )}
                {h.isDeleteAllowed && h.onDelete && (
                  <RecordAction icon={Trash2} label={`Delete ${s.name}`} onClick={h.onDelete} />
                )}
                {h.onView && (
                  <RecordAction icon={Eye} label={`View ${s.name}`} onClick={h.onView} />
                )}
              </>
            }
          />
        )}
      />
      {viewing && (
        <ShiftDrawer
          shift={viewing}
          onClose={() => setViewingId(null)}
          // The form and the assign drawer open in place of the details.
          onEdit={
            isUpdatable
              ? () => {
                  setViewingId(null);
                  openEditor(viewing);
                }
              : undefined
          }
          onAssign={
            canAssign
              ? () => {
                  setViewingId(null);
                  onAssign({ shiftId: viewing.id });
                }
              : undefined
          }
          onToggle={isUpdatable ? (active) => toggle(viewing, active) : undefined}
          onDelete={
            isDeletable
              ? async () => {
                  // Without the page in its answer the list loads again, as after a row's delete.
                  const res = await deleteShift(viewing);
                  if (!res.listUpdated) await resource.refresh();
                }
              : undefined
          }
          deleteWarning={DELETE_WARNING}
        />
      )}
      <ShiftFormDrawer
        open={open}
        shift={editing}
        meta={meta}
        onClose={() => setOpen(false)}
        save={saveShift}
        onSaved={() => setOpen(false)}
      />
    </>
  );
}
