import { Dropdown, type MenuProps } from 'antd';
import {
  Activity,
  Eye,
  FileCheck,
  HeartPulse,
  type LucideIcon,
  Mail,
  MoreVertical,
  Pencil,
  Phone,
  Power,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';

import { filled, formatDate, formatExportDate } from '../lib/format';
import type { StaffMember } from '../types/staff';
import { PatientContactCell, PatientNameCell } from './PatientListParts';
import { RecordAction, RecordCard, TwoLineCell } from './RecordCard';
import type { Column } from './ui/DataView';
import { StatusDot } from './ui/primitives';

/** Columns, card and menu of the Staff Management list. */

const ROLE_ICONS: [RegExp, LucideIcon][] = [
  [/nurse/, HeartPulse],
  [/doctor|surgeon|physician/, Stethoscope],
  [/technician|patholog|lab/, Activity],
  [/pharmac/, ShieldCheck],
  [/reception|admin/, UserCheck],
];
const roleIconOf = (role: string): LucideIcon =>
  ROLE_ICONS.find(([pattern]) => pattern.test(role.toLowerCase()))?.[1] ?? Users;

const SHIFT_HOURS: Record<string, string> = {
  morning: '08:00 AM - 04:00 PM',
  evening: '02:00 PM - 10:00 PM',
  night: '10:00 PM - 06:00 AM',
};
/** Staff saved without a shift work mornings, as in the details drawer. */
export const shiftOf = (s: StaffMember) => s.shiftTiming || 'Morning';
const shiftHoursOf = (s: StaffMember) =>
  filled(s.customShiftDetails) ?? SHIFT_HOURS[shiftOf(s).toLowerCase()] ?? 'Custom roster';

const documentsLabel = (s: StaffMember) => {
  const count = s.documents?.length ?? 0;
  return count === 0 ? 'No docs' : count === 1 ? '1 doc' : `${count} docs`;
};

export interface StaffActions {
  onView: (s: StaffMember) => void;
  /** Left out when the user may not edit (or delete) staff. */
  onEdit?: ((s: StaffMember) => void) | undefined;
  onToggleStatus?: ((s: StaffMember) => void) | undefined;
  onDelete?: ((s: StaffMember) => void) | undefined;
}

/** The "⋮" menu of a row or card. */
export function StaffMenu({ staff: s, actions }: { staff: StaffMember; actions: StaffActions }) {
  const { onView, onEdit, onToggleStatus, onDelete } = actions;
  const isActive = s.status === 'ACTIVE';
  const items: NonNullable<MenuProps['items']> = [
    ...(onEdit
      ? [
          {
            key: 'edit',
            icon: <Pencil size={14} />,
            label: 'Edit Staff Profile',
            onClick: () => onEdit(s),
          },
        ]
      : []),
    {
      key: 'view',
      icon: <Eye size={14} />,
      label: 'View Details & Documents',
      onClick: () => onView(s),
    },
    ...(onToggleStatus
      ? [
          { type: 'divider' as const },
          {
            key: 'status',
            icon: <Power size={14} />,
            label: isActive ? 'Deactivate Profile' : 'Activate Profile',
            danger: isActive,
            onClick: () => onToggleStatus(s),
          },
        ]
      : []),
    ...(onDelete
      ? [
          { type: 'divider' as const },
          {
            key: 'delete',
            icon: <Trash2 size={14} />,
            label: 'Delete Staff Member',
            danger: true,
            onClick: () => onDelete(s),
          },
        ]
      : []),
  ];
  return (
    // Clicks in the menu reach the row through React; they must not open the record.
    <span role="presentation" className="inline-flex" onClick={(e) => e.stopPropagation()}>
      <Dropdown menu={{ items }} trigger={['click']} placement="bottomRight">
        <button
          type="button"
          className="ui-tap inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          title="Actions"
          aria-label={`Actions for ${s.name}`}
        >
          <MoreVertical size={14} aria-hidden="true" />
        </button>
      </Dropdown>
    </span>
  );
}

export const STAFF_COLUMN_GROUPS = [
  { id: 'staff', label: 'Staff details', description: 'Who they are and how to reach them.' },
  { id: 'work', label: 'Work & shift', description: 'Role, workplace and working hours.' },
  { id: 'record', label: 'Documents & status', description: 'Files on record, and their status.' },
];

export const staffColumns = (onView: (s: StaffMember) => void): Column<StaffMember>[] => [
  {
    id: 'staff',
    header: 'Staff member',
    group: 'staff',
    hideable: false,
    sort: (s) => s.name.toLowerCase(),
    exportAs: [
      { header: 'Staff Name', value: (s) => s.name },
      { header: 'Staff Code', value: (s) => s.staffCode },
    ],
    cell: (s) => (
      <PatientNameCell
        name={s.name}
        code={s.staffCode}
        codeLabel="staff code"
        onOpen={() => onView(s)}
      />
    ),
  },
  {
    id: 'contact',
    header: 'Contact',
    group: 'staff',
    sort: (s) => [s.phone, s.email].find(Boolean) ?? '',
    exportAs: [
      { header: 'Phone Number', value: (s) => s.phone },
      { header: 'Email', value: (s) => s.email },
    ],
    cell: (s) => <PatientContactCell phone={s.phone} email={s.email} />,
  },
  {
    id: 'role',
    header: 'Staff role',
    group: 'work',
    sort: (s) => s.role.toLowerCase(),
    exportValue: (s) => s.role,
    cell: (s) => {
      const Icon = roleIconOf(s.role);
      return (
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap text-slate-900">
          <Icon size={13} className="shrink-0 text-slate-500" aria-hidden="true" />
          {s.role}
        </span>
      );
    },
  },
  {
    id: 'assignment',
    header: 'Hospital & branch',
    group: 'work',
    sort: (s) => (s.hospitalName ?? '').toLowerCase(),
    exportAs: [
      { header: 'Hospital', value: (s) => s.hospitalName },
      { header: 'Branch', value: (s) => s.branchName },
    ],
    cell: (s) => (
      <TwoLineCell
        main={s.hospitalName}
        sub={s.hospitalName && (filled(s.branchName) ?? 'No specific branch')}
        empty="No hospital"
      />
    ),
  },
  {
    id: 'status',
    header: 'Status',
    group: 'record',
    sort: (s) => s.status,
    exportValue: (s) => (s.status === 'ACTIVE' ? 'Active' : 'Inactive'),
    cell: (s) => <StatusDot active={s.status === 'ACTIVE'} />,
  },
  {
    id: 'shift',
    header: 'Shift timing',
    group: 'work',
    hideBelow: 'lg',
    sort: shiftOf,
    exportValue: (s) => `${shiftOf(s)} (${shiftHoursOf(s)})`,
    cell: (s) => <TwoLineCell main={shiftOf(s)} sub={shiftHoursOf(s)} />,
  },
  {
    id: 'documents',
    header: 'Documents',
    group: 'record',
    hideBelow: '2xl',
    sort: (s) => s.documents?.length ?? 0,
    exportValue: (s) => s.documents?.length ?? 0,
    cell: (s) =>
      s.documents?.length ? (
        <RecordAction
          icon={FileCheck}
          label={`View documents of ${s.name}`}
          text={documentsLabel(s)}
          onClick={() => onView(s)}
        />
      ) : (
        <span className="ui-muted">{documentsLabel(s)}</span>
      ),
  },
  {
    id: 'joining',
    header: 'Joined on',
    group: 'record',
    hideBelow: '2xl',
    sort: (s) => (s.joiningDate ? new Date(s.joiningDate).getTime() : 0),
    exportValue: (s) => formatExportDate(s.joiningDate),
    cell: (s) => formatDate(s.joiningDate),
  },
];

const CONTACT_LINK = 'truncate text-slate-700! hover:underline';

export function StaffCard({
  staff: s,
  actions,
  isActive,
  selection,
}: {
  staff: StaffMember;
  actions: StaffActions;
  isActive: boolean;
  selection?: { checked: boolean; onToggle: () => void } | undefined;
}) {
  return (
    <RecordCard
      testId={`staff-card-${s.id}`}
      icon={roleIconOf(s.role)}
      name={s.name}
      code={s.staffCode}
      codeLabel="staff code"
      sub={s.role}
      badge={<StatusDot active={s.status === 'ACTIVE'} />}
      details={[
        {
          label: 'Hospital & branch',
          value: filled(s.hospitalName) ?? 'No hospital',
          sub: filled(s.branchName) ?? 'No specific branch',
        },
        { label: 'Shift', value: shiftOf(s), sub: shiftHoursOf(s) },
      ]}
      footer={`Joined ${formatDate(s.joiningDate)} · ${documentsLabel(s)}`}
      selection={selection}
      isActive={isActive}
      onOpen={() => actions.onView(s)}
      actions={
        <>
          <RecordAction
            icon={Eye}
            label={`View details for ${s.name}`}
            onClick={() => actions.onView(s)}
          />
          <StaffMenu staff={s} actions={actions} />
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-1 text-[11px]">
        {s.phone && (
          <div className="flex min-w-0 items-center gap-1.5">
            <Phone size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
            <a
              href={`tel:${s.phone}`}
              className={CONTACT_LINK}
              onClick={(e) => e.stopPropagation()}
            >
              {s.phone}
            </a>
          </div>
        )}
        {s.email && (
          <div className="flex min-w-0 items-center gap-1.5">
            <Mail size={11} className="shrink-0 text-slate-400" aria-hidden="true" />
            <a
              href={`mailto:${s.email}`}
              className={CONTACT_LINK}
              title={s.email}
              onClick={(e) => e.stopPropagation()}
            >
              {s.email}
            </a>
          </div>
        )}
        {!s.phone && !s.email && <span className="text-slate-500">No contact info</span>}
      </div>
    </RecordCard>
  );
}
