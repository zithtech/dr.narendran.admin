import { App } from 'antd';
import {
  Ban,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Clock,
  History,
  ListChecks,
  MapPin,
  Pencil,
  Power,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';

import { CopyableCode } from '../../components/ui/CopyableCode';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/primitives';
import { type AttentionItem, SectionDrawer } from '../../components/ui/SectionDrawer';
import { formatDate, timeAgo } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';
import { plural } from '../networkStats';
import {
  type AssignmentRecord,
  describeAssignment,
  minutesLabel,
  type PersonWithShift,
  type Shift,
  shiftWindow,
  SHORT_TYPE_LABEL,
  titleCase,
  WEEKDAYS,
} from './shiftTypes';
import { ResolutionChip } from './shiftUi';

/** A colour swatch before a shift's name. */
const Swatch = ({ color }: { color: string | null | undefined }) =>
  color ? (
    <span
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ background: color }}
      aria-hidden="true"
    />
  ) : null;

/** One shift of the Shifts tab: details, timing, who can work it, then its record. */
export function ShiftDrawer({
  shift: s,
  onClose,
  onEdit,
  onAssign,
  onToggle,
  onDelete,
  deleteWarning,
}: {
  shift: Shift;
  onClose: () => void;
  onEdit?: (() => void) | undefined;
  onAssign?: (() => void) | undefined;
  onToggle?: ((active: boolean) => Promise<void>) | undefined;
  onDelete?: (() => Promise<unknown>) | undefined;
  deleteWarning: string;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toggling, setToggling] = useState(false);
  const inUse = s.active_assignments ?? 0;
  const roles = s.applicable_roles?.length ? s.applicable_roles : null;
  const overnight = s.crosses_midnight ?? s.end_time.slice(0, 5) <= s.start_time.slice(0, 5);

  const toggle = async (active: boolean) => {
    if (!onToggle) return;
    setToggling(true);
    try {
      await onToggle(active);
    } finally {
      setToggling(false);
    }
  };

  const attention: AttentionItem[] = [];
  if (!s.is_active)
    attention.push({
      label: 'Shift is inactive',
      action: onToggle && {
        label: 'Activate',
        onClick: () => {
          void toggle(true);
        },
      },
    });
  if (s.is_active && inUse === 0)
    attention.push({
      label: 'Nobody works this shift yet',
      action: onAssign && { label: 'Assign shift', onClick: onAssign },
    });
  if (!s.description)
    attention.push({
      label: 'No description',
      action: onEdit && { label: 'Add description', onClick: onEdit },
    });

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Shift"
        name={s.name}
        status={{ label: s.is_active ? 'Active' : 'Inactive', active: s.is_active }}
        facts={[
          <CopyableCode key="code" code={s.code} label="shift code" />,
          titleCase(s.shift_type),
          shiftWindow(s),
        ]}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                <Pencil size={15} aria-hidden="true" />
                Edit shift
              </button>
            )}
            {onAssign && s.is_active && (
              <button type="button" className="sd-btn" onClick={onAssign}>
                <CalendarPlus size={15} aria-hidden="true" />
                Assign shift
              </button>
            )}
            {onToggle && (
              <button
                type="button"
                className={s.is_active ? 'sd-btn is-danger' : 'sd-btn'}
                disabled={toggling}
                onClick={() => {
                  void toggle(!s.is_active);
                }}
              >
                <Power size={15} aria-hidden="true" />
                {s.is_active ? 'Deactivate' : 'Activate'}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="sd-btn is-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Delete
              </button>
            )}
          </>
        }
        summary={{
          title: s.name,
          lines: [`${s.code} · ${s.is_active ? 'Active' : 'Inactive'}`, shiftWindow(s)],
        }}
        attention={attention}
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Shift details',
            icon: Clock,
            rows: [
              { label: 'Category', value: titleCase(s.shift_type) },
              { label: 'Description', value: s.description, empty: 'No description' },
              {
                label: 'Colour',
                value: (
                  <span className="inline-flex items-center gap-1.5">
                    <Swatch color={s.color_code} />
                    <span className="font-mono text-xs">{s.color_code}</span>
                  </span>
                ),
              },
            ],
          },
          {
            id: 'timing',
            nav: 'Timing',
            title: 'Timing',
            icon: CalendarClock,
            rows: [
              {
                label: 'Hours',
                value: shiftWindow(s),
                sub: overnight ? 'Ends the next day' : undefined,
              },
              { label: 'Working time', value: minutesLabel(s.working_minutes) },
              {
                label: 'Break',
                value: s.break_minutes ? `${s.break_minutes}m` : 'No break',
              },
              { label: 'Grace period', value: `${s.grace_period_minutes}m` },
            ],
          },
          {
            id: 'use',
            nav: 'Who & where',
            title: 'Who & where',
            icon: MapPin,
            count: inUse,
            rows: [
              {
                label: 'Roles',
                value: roles ? (
                  <span className="flex flex-wrap justify-end gap-1">
                    {roles.map((r) => (
                      <Badge key={r}>{r}</Badge>
                    ))}
                  </span>
                ) : (
                  'All roles'
                ),
              },
              { label: 'Branch', value: s.branch_name ?? 'All branches' },
              { label: 'Department', value: s.department ?? 'All departments' },
              { label: 'In use', value: plural(inUse, 'active assignment') },
            ],
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Status & changes',
            icon: History,
            rows: [
              { label: 'Status', value: s.is_active ? 'Active' : 'Inactive' },
              { label: 'Created on', value: s.created_at && formatDate(s.created_at) },
              {
                label: 'Last changed',
                value: s.updated_at && formatDate(s.updated_at),
                sub: s.updated_at && timeAgo(s.updated_at),
              },
            ],
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete shift?"
        message={
          <>
            <strong>{s.name}</strong> will be deleted. {deleteWarning}
          </>
        }
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('Shift deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete shift.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}

/** One person of the Assignments tab: who they are, then their shift on the chosen date. */
export function PersonShiftDrawer({
  person: p,
  date,
  onClose,
  onAssign,
}: {
  person: PersonWithShift;
  /** The chosen date, YYYY-MM-DD; today when empty. */
  date: string;
  onClose: () => void;
  onAssign?: (() => void) | undefined;
}) {
  const r = p.today;
  const day = date ? formatDate(date) : 'today';
  const where = [p.department, p.branch_name].filter(Boolean).join(' · ');
  const attention: AttentionItem[] = [];
  if (p.active && (r.status === 'UNASSIGNED' || (r.status === 'ASSIGNED' && !r.shift)))
    attention.push({
      label: `No shift on ${day}`,
      action: onAssign && { label: 'Assign shift', onClick: onAssign },
    });
  if (r.conflict)
    attention.push({
      label: 'Two assignments overlap on this date',
      action: onAssign && { label: 'Reassign', onClick: onAssign },
    });
  if (!p.email) attention.push({ label: 'No email' });

  return (
    <SectionDrawer
      onClose={onClose}
      label="Person"
      name={p.name}
      status={{ label: p.active ? 'Active' : 'Inactive', active: p.active }}
      facts={[p.role ?? titleCase(p.user_type), ...(where ? [where] : [])]}
      actions={
        onAssign && p.active ? (
          <button type="button" className="sd-btn is-primary" onClick={onAssign}>
            <CalendarPlus size={15} aria-hidden="true" />
            Assign shift
          </button>
        ) : undefined
      }
      summary={{
        title: p.name,
        lines: [p.role ?? titleCase(p.user_type), `Shift on ${day}`],
      }}
      attention={attention}
      sections={[
        {
          id: 'shift',
          nav: 'Shift',
          title: `Shift on ${day}`,
          icon: CalendarDays,
          rows: [
            { label: 'Shift', value: <ResolutionChip r={r} /> },
            { label: 'Code', value: r.shift?.code },
            { label: 'Working time', value: r.shift && minutesLabel(r.shift.working_minutes) },
            { label: 'Comes from', value: r.source ? SHORT_TYPE_LABEL[r.source] : undefined },
            { label: 'Conflict', value: r.conflict ? 'Two assignments overlap' : 'None' },
          ],
        },
        {
          id: 'person',
          nav: 'Person',
          title: 'Person details',
          icon: UserRound,
          rows: [
            { label: 'Role', value: p.role },
            { label: 'Member type', value: titleCase(p.user_type) },
            { label: 'Department', value: p.department },
            { label: 'Branch', value: p.branch_name },
            {
              label: 'Email',
              value: p.email,
              empty: 'No email',
              action: p.email
                ? { label: 'Send', href: `mailto:${p.email}`, name: `Email ${p.name}` }
                : undefined,
            },
            { label: 'Status', value: p.active ? 'Active' : 'Inactive' },
          ],
        },
      ]}
    />
  );
}

const periodOf = (a: AssignmentRecord) =>
  a.specific_date
    ? formatDate(a.specific_date)
    : `${formatDate(a.effective_from)} → ${a.effective_to ? formatDate(a.effective_to) : 'ongoing'}`;

/** One assignment of the History tab: what it is, who it is for, then its record. */
export function AssignmentDrawer({
  assignment: a,
  onClose,
  onSetEnd,
  onCancel,
}: {
  assignment: AssignmentRecord;
  onClose: () => void;
  onSetEnd?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
}) {
  const active = a.status === 'ACTIVE';
  const type = SHORT_TYPE_LABEL[a.assignment_type] ?? a.assignment_type;
  const who = [a.user_role, a.branch_name].filter(Boolean).join(' · ');
  const steps = a.assignment_type === 'ROTATIONAL' ? a.rotation_steps : [];
  const attention: AttentionItem[] = [];
  if (active && !a.is_week_off && !a.shift_id && steps.length === 0)
    attention.push({ label: 'No shift on this assignment' });
  if (!active && !a.cancel_reason) attention.push({ label: 'Cancelled without a reason' });

  return (
    <SectionDrawer
      onClose={onClose}
      label="Shift assignment"
      name={a.user_name}
      status={{ label: active ? 'Active' : 'Cancelled', active }}
      facts={[...(who ? [who] : []), type, periodOf(a)]}
      actions={
        <>
          {onSetEnd && (
            <button type="button" className="sd-btn is-primary" onClick={onSetEnd}>
              <CalendarClock size={15} aria-hidden="true" />
              Set end date
            </button>
          )}
          {onCancel && (
            <button type="button" className="sd-btn is-danger" onClick={onCancel}>
              <Ban size={15} aria-hidden="true" />
              Cancel assignment
            </button>
          )}
        </>
      }
      summary={{
        title: a.user_name,
        lines: [who || type, `${type} · ${periodOf(a)}`].filter(
          (l, i, all) => all.indexOf(l) === i,
        ),
      }}
      attention={attention}
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Assignment',
          icon: CalendarDays,
          rows: [
            {
              label: 'Assignment',
              value: (
                <span className="inline-flex items-center gap-1.5">
                  {!a.is_week_off && <Swatch color={a.color_code} />}
                  {describeAssignment(a)}
                </span>
              ),
            },
            {
              label: 'Shift',
              value: a.is_week_off
                ? 'Weekly off'
                : (a.shift_name ?? (steps.length ? 'Changes with the rotation' : null)),
              sub: a.is_week_off ? undefined : a.shift_code,
              empty: 'No shift',
            },
            { label: 'Type', value: type },
            ...(a.assignment_type === 'WEEKLY' && a.day_of_week !== null
              ? [{ label: 'Day', value: WEEKDAYS[a.day_of_week] }]
              : []),
            { label: 'Period', value: periodOf(a) },
            { label: 'Notes', value: a.notes, empty: 'No notes' },
          ],
        },
        ...(steps.length
          ? [
              {
                id: 'rotation',
                nav: 'Rotation',
                title: `Rotation (${steps.length})`,
                icon: ListChecks,
                count: steps.length,
                rows: steps.map((step, i) => ({
                  label: `Step ${i + 1}`,
                  value: step.shift_name ?? 'Off',
                  sub: plural(step.days, 'day'),
                })),
              },
            ]
          : []),
        {
          id: 'person',
          nav: 'Person',
          title: 'Person',
          icon: UserRound,
          rows: [
            { label: 'Name', value: a.user_name },
            { label: 'Role', value: a.user_role },
            { label: 'Branch', value: a.branch_name },
          ],
        },
        {
          id: 'record',
          nav: 'Record',
          title: 'Status & changes',
          icon: History,
          rows: [
            { label: 'Status', value: active ? 'Active' : 'Cancelled' },
            { label: 'Approval', value: titleCase(a.approval_status) },
            {
              label: 'Assigned by',
              value: a.assigned_by_name ?? 'Unknown',
              sub: `${formatDate(a.created_at)} · ${timeAgo(a.created_at)}`,
            },
            ...(a.cancelled_at
              ? [
                  {
                    label: 'Cancelled by',
                    value: a.cancelled_by_name ?? 'Unknown',
                    sub: `${formatDate(a.cancelled_at)} · ${timeAgo(a.cancelled_at)}`,
                  },
                  { label: 'Reason', value: a.cancel_reason, empty: 'No reason given' },
                ]
              : []),
          ],
        },
      ]}
    />
  );
}
