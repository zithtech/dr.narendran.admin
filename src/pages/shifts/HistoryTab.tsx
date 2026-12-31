import { App } from 'antd';
import { Ban, CalendarClock, CalendarPlus, Eye, History } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { RecordAction, RecordCard } from '../../components/RecordCard';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { Field, Modal } from '../../components/ui/Modal';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { ActivityCell, Badge } from '../../components/ui/primitives';
import { StatStrip } from '../../components/ui/StatStrip';
import { usePagedResource } from '../../hooks/usePagedResource';
import { timeAgo } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
import { AssignmentDrawer } from './ShiftDrawers';
import { historyStats } from './shiftStats';
import {
  type AssignmentRecord,
  type AssignmentType,
  describeAssignment,
  SHORT_TYPE_LABEL,
} from './shiftTypes';

const FACETS: Facet<AssignmentRecord>[] = [
  {
    quick: true,
    id: 'type',
    label: 'Type',
    allLabel: 'All types',
    value: (a) => a.assignment_type,
    optionLabel: (v) => SHORT_TYPE_LABEL[v as AssignmentType] ?? v,
  },
  { id: 'role', label: 'Role', allLabel: 'All roles', value: (a) => a.user_role ?? 'No role' },
  {
    quick: true,
    id: 'shift',
    label: 'Shift',
    allLabel: 'All shifts',
    value: (a) => (a.is_week_off ? 'Weekly off' : (a.shift_name ?? 'Rotation')),
  },
  {
    id: 'status',
    quick: true,
    label: 'Status',
    allLabel: 'All statuses',
    value: (a) => a.status,
    optionLabel: (v) => (v === 'ACTIVE' ? 'Active' : 'Cancelled'),
    order: ['ACTIVE', 'CANCELLED'],
  },
];

const COLUMN_GROUPS = [
  { id: 'assignment', label: 'Assignment', description: 'Who works which shift, and when.' },
  { id: 'record', label: 'Record', description: 'Its state and who last changed it.' },
];

const period = (a: AssignmentRecord) =>
  a.specific_date ?? `${a.effective_from} → ${a.effective_to ?? 'ongoing'}`;

const iconBtn =
  'ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 transition-colors cursor-pointer';

export default function HistoryTab({
  tabs,
  canAssign,
  onAssign,
  canEdit,
  canCancel,
  reloadKey,
}: {
  tabs: ReactNode;
  canAssign: boolean;
  onAssign: (preset: AssignPreset | null) => void;
  /** Change the end date (SHIFT_ASSIGNMENTS update). */
  canEdit: boolean;
  /** Cancel an assignment (SHIFT_ASSIGNMENTS delete). */
  canCancel: boolean;
  reloadKey: number;
}) {
  const { message } = App.useApp();
  const resource = usePagedResource<AssignmentRecord>('shifts/assignments', 'shift assignments', {
    _: String(reloadKey),
  });
  const [cancelling, setCancelling] = useState<AssignmentRecord | null>(null);
  const [reason, setReason] = useState('');
  const [ending, setEnding] = useState<AssignmentRecord | null>(null);
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((a) => a.id === viewingId) ?? null) : null;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      void message.success(ok);
      setCancelling(null);
      setEnding(null);
      await resource.refresh();
    } catch (err) {
      void message.error(getErrorMessage(err, 'The change could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<AssignmentRecord>[] = useMemo(
    () => [
      {
        id: 'user_name',
        group: 'assignment',
        hideable: false,
        header: 'Person',
        sort: (a) => a.user_name.toLowerCase(),
        cell: (a) => (
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-slate-800">{a.user_name}</span>
            <span className="truncate text-[11.5px] text-slate-500">
              {[a.user_role, a.branch_name].filter(Boolean).join(' · ') || '—'}
            </span>
          </div>
        ),
        viewAs: (a) => [{ label: 'Branch', value: a.branch_name }],
      },
      {
        id: 'shift',
        group: 'assignment',
        header: 'Assignment',
        exportValue: (a) => describeAssignment(a),
        cell: (a) => (
          <div className="flex min-w-0 items-center gap-1.5">
            {a.color_code && !a.is_week_off && (
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ background: a.color_code }}
              />
            )}
            <span className="text-slate-800">{describeAssignment(a)}</span>
          </div>
        ),
      },
      {
        id: 'assignment_type',
        group: 'assignment',
        header: 'Type',
        hideBelow: 'md',
        sort: (a) => a.assignment_type,
        exportValue: (a) => SHORT_TYPE_LABEL[a.assignment_type],
        cell: (a) => <Badge>{SHORT_TYPE_LABEL[a.assignment_type] ?? a.assignment_type}</Badge>,
      },
      {
        id: 'period',
        group: 'assignment',
        header: 'Period',
        sort: (a) => a.effective_from,
        exportValue: period,
        cell: (a) => <span className="whitespace-nowrap">{period(a)}</span>,
      },
      {
        id: 'status',
        group: 'record',
        header: 'Status',
        sort: (a) => a.status,
        cell: (a) =>
          a.status === 'ACTIVE' ? (
            <Badge tone="green">Active</Badge>
          ) : (
            <span className="flex flex-col items-start gap-0.5">
              <Badge tone="red">Cancelled</Badge>
              {a.cancel_reason && (
                <span className="text-[11px] text-slate-500">{a.cancel_reason}</span>
              )}
            </span>
          ),
      },
      {
        id: 'activity',
        group: 'record',
        header: 'Activity',
        hideBelow: 'lg',
        sort: (a) => new Date(a.cancelled_at ?? a.created_at).getTime(),
        exportValue: (a) => `Assigned by ${a.assigned_by_name ?? 'unknown'} ${a.created_at}`,
        cell: (a) =>
          a.cancelled_at ? (
            <ActivityCell
              label={`Cancelled by ${a.cancelled_by_name ?? 'unknown'}`}
              when={timeAgo(a.cancelled_at)}
            />
          ) : (
            <ActivityCell
              label={`Assigned by ${a.assigned_by_name ?? 'unknown'}`}
              when={timeAgo(a.created_at)}
            />
          ),
      },
    ],
    [],
  );

  const canSetEnd = (a: AssignmentRecord) =>
    canEdit &&
    a.status === 'ACTIVE' &&
    !a.specific_date &&
    a.assignment_type !== 'DAILY' &&
    a.assignment_type !== 'EXCEPTION';
  const canCancelIt = (a: AssignmentRecord) => canCancel && a.status === 'ACTIVE';
  const openEnd = (a: AssignmentRecord) => {
    setEnding(a);
    setEndDate(a.effective_to ?? '');
  };
  const openCancel = (a: AssignmentRecord) => {
    setCancelling(a);
    setReason('');
  };

  /** Set end date and cancel: in the row's actions and on its card. */
  const manageActions = (a: AssignmentRecord) =>
    (canEdit || canCancel) && a.status === 'ACTIVE' ? (
      <div className="inline-flex items-center gap-1">
        {canSetEnd(a) && (
          <button
            type="button"
            className={`${iconBtn} hover:bg-blue-50 hover:text-blue-600`}
            title="Set end date"
            aria-label={`Set end date for ${a.user_name}`}
            onClick={() => openEnd(a)}
          >
            <CalendarClock size={14} />
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
            title="Cancel assignment"
            aria-label={`Cancel assignment for ${a.user_name}`}
            onClick={() => openCancel(a)}
          >
            <Ban size={14} />
          </button>
        )}
      </div>
    ) : null;

  return (
    <>
      <DataView
        moduleSlug="SHIFT_ASSIGNMENTS"
        canCreate={false}
        canUpdate={false}
        canDelete={false}
        layout="workspace"
        accent="teal"
        // Not the Assignments tab's: both belong to one module.
        prefsKey="SHIFT_ASSIGNMENT_HISTORY"
        columnGroups={COLUMN_GROUPS}
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Assignment history summary"
              items={historyStats(resource.server)}
              loading={!resource.syncedAt}
            />
          )
        }
        title="Shift Management"
        subtitle="Assignment history: every assignment, including cancelled and replaced ones."
        icon={History}
        noun="assignment"
        nounPlural="assignments"
        resource={resource}
        searchPlaceholder="Search person, shift, notes…"
        facets={FACETS}
        dateOf={(a) => a.created_at}
        columns={columns}
        onRowClick={(a) => setViewingId(a.id)}
        activeId={viewingId}
        minTableWidth={900}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(a, h) => (
          <RecordCard
            key={a.id}
            testId={`shift-assignment-card-${a.id}`}
            icon={History}
            name={a.user_name}
            sub={[a.user_role, a.branch_name].filter(Boolean).join(' · ') || undefined}
            badge={
              a.status === 'ACTIVE' ? (
                <Badge tone="green">Active</Badge>
              ) : (
                <Badge tone="red">Cancelled</Badge>
              )
            }
            details={[
              { label: 'Assignment', value: describeAssignment(a) },
              {
                label: 'Type',
                value: SHORT_TYPE_LABEL[a.assignment_type] ?? a.assignment_type,
              },
              { label: 'Period', value: period(a) },
              {
                label: a.status === 'ACTIVE' ? 'Assigned by' : 'Cancelled by',
                value:
                  (a.status === 'ACTIVE' ? a.assigned_by_name : a.cancelled_by_name) ?? 'Unknown',
                sub: a.status === 'ACTIVE' ? undefined : (a.cancel_reason ?? undefined),
              },
            ]}
            footer={
              a.cancelled_at
                ? `Cancelled ${timeAgo(a.cancelled_at)}`
                : `Assigned ${timeAgo(a.created_at)}`
            }
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            onOpen={h.onView}
            actions={
              <>
                {manageActions(a)}
                {h.onView && (
                  <RecordAction icon={Eye} label={`View ${a.user_name}`} onClick={h.onView} />
                )}
              </>
            }
          />
        )}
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
        rowActions={manageActions}
      />

      {viewing && (
        <AssignmentDrawer
          assignment={viewing}
          onClose={() => setViewingId(null)}
          onSetEnd={canSetEnd(viewing) ? () => openEnd(viewing) : undefined}
          onCancel={canCancelIt(viewing) ? () => openCancel(viewing) : undefined}
        />
      )}

      <Modal
        open={!!cancelling}
        onClose={() => !busy && setCancelling(null)}
        size="sm"
        className="ui-theme-teal"
        title="Cancel assignment"
        description={
          cancelling ? `${cancelling.user_name}: ${describeAssignment(cancelling)}` : undefined
        }
      >
        <div className="ui-modal-body flex flex-col gap-3">
          <p className="text-xs text-slate-600">
            The assignment stays in the history, marked as cancelled.
          </p>
          <Field label="Reason" hint="Optional">
            <textarea
              className="ui-textarea"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </div>
        <div className="ui-modal-foot">
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            disabled={busy}
            onClick={() => setCancelling(null)}
          >
            Keep
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-danger"
            disabled={busy}
            onClick={() => {
              if (!cancelling) return;
              void run(
                () =>
                  api.delete(`shifts/assignments/${cancelling.id}`, {
                    data: { reason: reason.trim() || null },
                  }),
                'Assignment cancelled',
              );
            }}
          >
            {busy ? 'Cancelling…' : 'Cancel assignment'}
          </button>
        </div>
      </Modal>

      <Modal
        open={!!ending}
        onClose={() => !busy && setEnding(null)}
        size="sm"
        className="ui-theme-teal"
        title="Set end date"
        description={ending ? `${ending.user_name}: ${describeAssignment(ending)}` : undefined}
      >
        <div className="ui-modal-body flex flex-col gap-3">
          <Field label="Ends on" hint="Leave empty to keep the assignment ongoing.">
            <input
              type="date"
              className="ui-input"
              min={ending?.effective_from}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
        </div>
        <div className="ui-modal-foot">
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            disabled={busy}
            onClick={() => setEnding(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={busy}
            onClick={() => {
              if (!ending) return;
              void run(
                () =>
                  api.patch(`shifts/assignments/${ending.id}`, { effectiveTo: endDate || null }),
                'End date saved',
              );
            }}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </Modal>
    </>
  );
}
