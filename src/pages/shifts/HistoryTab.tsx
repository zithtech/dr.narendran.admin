import { App } from 'antd';
import { Ban, CalendarClock, CalendarPlus, History } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { Field, Modal } from '../../components/ui/Modal';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { ActivityCell, Badge } from '../../components/ui/primitives';
import { useResource } from '../../hooks/useResource';
import { timeAgo } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import type { AssignPreset } from './AssignShiftDrawer';
import { type AssignmentRecord, describeAssignment, SHORT_TYPE_LABEL } from './shiftTypes';

const FACETS: Facet<AssignmentRecord>[] = [
  { id: 'type', label: 'Type', allLabel: 'All types', value: (a) => SHORT_TYPE_LABEL[a.assignment_type] ?? a.assignment_type },
  { id: 'role', label: 'Role', allLabel: 'All roles', value: (a) => a.user_role ?? 'No role' },
  { id: 'shift', label: 'Shift', allLabel: 'All shifts', value: (a) => (a.is_week_off ? 'Weekly off' : (a.shift_name ?? 'Rotation')) },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (a) => a.status,
    optionLabel: (v) => (v === 'ACTIVE' ? 'Active' : 'Cancelled'),
    order: ['ACTIVE', 'CANCELLED'],
  },
];

const period = (a: AssignmentRecord) => a.specific_date ?? `${a.effective_from} → ${a.effective_to ?? 'ongoing'}`;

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
  const resource = useResource<AssignmentRecord>(`shifts/assignments?limit=2000&_=${reloadKey}`, 'shift assignments');
  const [cancelling, setCancelling] = useState<AssignmentRecord | null>(null);
  const [reason, setReason] = useState('');
  const [ending, setEnding] = useState<AssignmentRecord | null>(null);
  const [endDate, setEndDate] = useState('');
  const [busy, setBusy] = useState(false);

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
        header: 'Person',
        sort: (a) => a.user_name.toLowerCase(),
        cell: (a) => (
          <div className="flex flex-col min-w-0">
            <span className="font-medium text-slate-800 truncate">{a.user_name}</span>
            <span className="text-[11.5px] text-slate-500 truncate">{[a.user_role, a.branch_name].filter(Boolean).join(' · ') || '—'}</span>
          </div>
        ),
      },
      {
        id: 'shift',
        header: 'Assignment',
        exportValue: (a) => describeAssignment(a),
        cell: (a) => (
          <div className="flex items-center gap-1.5 min-w-0">
            {a.color_code && !a.is_week_off && <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: a.color_code }} />}
            <span className="text-slate-800">{describeAssignment(a)}</span>
          </div>
        ),
      },
      {
        id: 'assignment_type',
        header: 'Type',
        hideBelow: 'md',
        sort: (a) => a.assignment_type,
        exportValue: (a) => SHORT_TYPE_LABEL[a.assignment_type],
        cell: (a) => <Badge tone="blue">{SHORT_TYPE_LABEL[a.assignment_type] ?? a.assignment_type}</Badge>,
      },
      {
        id: 'period',
        header: 'Period',
        sort: (a) => a.effective_from,
        exportValue: period,
        cell: (a) => <span className="whitespace-nowrap">{period(a)}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        sort: (a) => a.status,
        cell: (a) =>
          a.status === 'ACTIVE' ? (
            <Badge tone="green">Active</Badge>
          ) : (
            <span className="flex flex-col items-start gap-0.5">
              <Badge tone="red">Cancelled</Badge>
              {a.cancel_reason && <span className="text-[11px] text-slate-500">{a.cancel_reason}</span>}
            </span>
          ),
      },
      {
        id: 'activity',
        header: 'Activity',
        hideBelow: 'lg',
        sort: (a) => new Date(a.cancelled_at ?? a.created_at).getTime(),
        exportValue: (a) => `Assigned by ${a.assigned_by_name ?? 'unknown'} ${a.created_at}`,
        cell: (a) =>
          a.cancelled_at ? (
            <ActivityCell label={`Cancelled by ${a.cancelled_by_name ?? 'unknown'}`} when={timeAgo(a.cancelled_at)} />
          ) : (
            <ActivityCell label={`Assigned by ${a.assigned_by_name ?? 'unknown'}`} when={timeAgo(a.created_at)} />
          ),
      },
    ],
    []
  );

  return (
    <>
      <DataView
        moduleSlug="SHIFT_ASSIGNMENTS"
        canCreate={false}
        canUpdate={false}
        canDelete={false}
        overline="Workforce"
        title="Shift Management"
        subtitle="Assignment history: every assignment, including cancelled and replaced ones."
        icon={History}
        noun="assignment"
        nounPlural="assignments"
        resource={resource}
        searchPlaceholder="Search person, shift, notes…"
        searchFields={(a) => [a.user_name, a.user_role, a.shift_name, a.shift_code, a.notes, a.assigned_by_name]}
        facets={FACETS}
        dateOf={(a) => a.created_at}
        columns={columns}
        minTableWidth={900}
        panelTop={tabs}
        extraActions={
          canAssign ? (
            <button type="button" className={headerButtonClass.secondary} onClick={() => onAssign(null)}>
              <CalendarPlus size={13} className="text-slate-500" aria-hidden="true" />
              <span>Assign shift</span>
            </button>
          ) : undefined
        }
        rowActions={(a) =>
          (canEdit || canCancel) && a.status === 'ACTIVE' ? (
            <div className="inline-flex items-center gap-1">
              {canEdit && !a.specific_date && a.assignment_type !== 'DAILY' && a.assignment_type !== 'EXCEPTION' && (
                <button
                  type="button"
                  className={`${iconBtn} hover:text-blue-600 hover:bg-blue-50`}
                  title="Set end date"
                  aria-label={`Set end date for ${a.user_name}`}
                  onClick={() => {
                    setEnding(a);
                    setEndDate(a.effective_to ?? '');
                  }}
                >
                  <CalendarClock size={14} />
                </button>
              )}
              {canCancel && (
                <button
                  type="button"
                  className={`${iconBtn} hover:text-rose-600 hover:bg-rose-50`}
                  title="Cancel assignment"
                  aria-label={`Cancel assignment for ${a.user_name}`}
                  onClick={() => {
                    setCancelling(a);
                    setReason('');
                  }}
                >
                  <Ban size={14} />
                </button>
              )}
            </div>
          ) : null
        }
      />

      <Modal
        open={!!cancelling}
        onClose={() => !busy && setCancelling(null)}
        size="sm"
        title="Cancel assignment"
        description={cancelling ? `${cancelling.user_name}: ${describeAssignment(cancelling)}` : undefined}
      >
        <div className="ui-modal-body flex flex-col gap-3">
          <p className="text-xs text-slate-600">The assignment stays in the history, marked as cancelled.</p>
          <Field label="Reason" hint="Optional">
            <textarea className="ui-textarea" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <div className="ui-modal-foot">
          <button type="button" className="ui-btn ui-btn-subtle" disabled={busy} onClick={() => setCancelling(null)}>
            Keep
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-danger"
            disabled={busy}
            onClick={() => {
              if (!cancelling) return;
              void run(() => api.delete(`shifts/assignments/${cancelling.id}`, { data: { reason: reason.trim() || null } }), 'Assignment cancelled');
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
        title="Set end date"
        description={ending ? `${ending.user_name}: ${describeAssignment(ending)}` : undefined}
      >
        <div className="ui-modal-body flex flex-col gap-3">
          <Field label="Ends on" hint="Leave empty to keep the assignment ongoing.">
            <input type="date" className="ui-input" min={ending?.effective_from} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <div className="ui-modal-foot">
          <button type="button" className="ui-btn ui-btn-subtle" disabled={busy} onClick={() => setEnding(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={busy}
            onClick={() => {
              if (!ending) return;
              void run(() => api.patch(`shifts/assignments/${ending.id}`, { effectiveTo: endDate || null }), 'End date saved');
            }}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </Modal>
    </>
  );
}
