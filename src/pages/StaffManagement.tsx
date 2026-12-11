import { App, Dropdown, type MenuProps } from 'antd';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  Clock,
  Eye,
  FileCheck,
  FileText,
  HeartPulse,
  Loader2,
  Mail,
  MapPin,
  Moon,
  MoreVertical,
  Pencil,
  Phone,
  Power,
  ShieldCheck,
  Stethoscope,
  Sun,
  Sunset,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import StaffDrawer from '../components/StaffDrawer';
import StaffModal from '../components/StaffModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { Modal } from '../components/ui/Modal';
import { Alert, cx, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { formatWorkDays, type StaffMember, type StaffStatus } from '../types/staff';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import type { PersonWithShift, Resolution } from './shifts/shiftTypes';
import { ResolutionChip } from './shifts/shiftUi';

function getStaffInitials(name: string): string {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return (parts[0]?.substring(0, 2) || 'ST').toUpperCase();
  return ((parts[0]?.[0] || '') + (parts[parts.length - 1]?.[0] || '')).toUpperCase();
}

function getRoleBadgeConfig(role: string) {
  const lower = role.toLowerCase();
  if (lower.includes('nurse')) {
    return {
      icon: HeartPulse,
      background: '#f8fafc',
      color: '#334155',
      border: '1px solid #e2e8f0',
    };
  }
  if (lower.includes('doctor') || lower.includes('surgeon') || lower.includes('physician')) {
    return {
      icon: Stethoscope,
      background: '#f8fafc',
      color: '#334155',
      border: '1px solid #e2e8f0',
    };
  }
  if (lower.includes('technician') || lower.includes('patholog') || lower.includes('lab')) {
    return {
      icon: Activity,
      background: '#f8fafc',
      color: '#334155',
      border: '1px solid #e2e8f0',
    };
  }
  if (lower.includes('pharmac')) {
    return {
      icon: ShieldCheck,
      background: '#f8fafc',
      color: '#334155',
      border: '1px solid #e2e8f0',
    };
  }
  if (lower.includes('reception') || lower.includes('admin')) {
    return {
      icon: UserCheck,
      background: '#f8fafc',
      color: '#475569',
      border: '1px solid #e2e8f0',
    };
  }
  return {
    icon: Users,
    background: '#f8fafc',
    color: '#334155',
    border: '1px solid #e2e8f0',
  };
}

function getShiftDetails(shift?: string | null) {
  switch ((shift || '').toLowerCase()) {
    case 'morning':
      return {
        icon: Sun,
        period: '08:00 AM - 04:00 PM',
        background: '#eff6ff',
        color: '#1d4ed8',
        border: '1px solid #bfdbfe',
      };
    case 'evening':
      return {
        icon: Sunset,
        period: '02:00 PM - 10:00 PM',
        background: '#eff6ff',
        color: '#1d4ed8',
        border: '1px solid #bfdbfe',
      };
    case 'night':
      return {
        icon: Moon,
        period: '10:00 PM - 06:00 AM',
        background: '#eff6ff',
        color: '#1d4ed8',
        border: '1px solid #bfdbfe',
      };
    default:
      return {
        icon: Clock,
        period: 'Custom Roster',
        background: '#eff6ff',
        color: '#1d4ed8',
        border: '1px solid #bfdbfe',
      };
  }
}

const FACETS: Facet<StaffMember>[] = [
  {
    id: 'role',
    label: 'Role',
    allLabel: 'All roles',
    value: (s) => s.role,
  },
  {
    id: 'shift',
    label: 'Shift Timing',
    allLabel: 'All shifts',
    value: (s) => s.shiftTiming || 'Morning',
  },
  {
    id: 'hospital',
    label: 'Hospital',
    allLabel: 'All hospitals',
    value: (s) => s.hospitalName || 'Main Hospital',
  },
  {
    id: 'branch',
    label: 'Branch',
    allLabel: 'All branches',
    value: (s) => s.branchName || 'Central Branch',
    inPanel: false,
  },
  statusFacet<StaffMember>(),
  addedFacet<StaffMember>(),
];

export default function StaffManagement() {
  const { message } = App.useApp();
  const { canUpdate, canDelete, canView } = usePermission();
  const resource = useResource<StaffMember>('staff', 'staff');
  // Working shifts come from Shift Management (central resolver); the profile
  // "Shift Timing" is only a stored preference.
  const canSeeShifts = canView('SHIFT_ASSIGNMENTS');
  const [resolvedShifts, setResolvedShifts] = useState<Map<string, Resolution>>(new Map());
  useEffect(() => {
    if (!canSeeShifts) return;
    let cancelled = false;
    api
      .get<{ data?: { users?: PersonWithShift[] } }>('shifts/users')
      .then((res) => {
        const users = res.data.data?.users;
        if (cancelled || !Array.isArray(users)) return;
        setResolvedShifts(new Map(users.flatMap((u) => (u.staff_id ? [[u.staff_id, u.today] as const] : []))));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canSeeShifts, resource.syncedAt]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [viewingStaffId, setViewingStaffId] = useState<string | null>(null);
  const [staffToDelete, setStaffToDelete] = useState<StaffMember | null>(null);
  const [isDeletingStaff, setIsDeletingStaff] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Derive currently viewed staff from live items
  const viewingStaff = viewingStaffId
    ? resource.items.find((s) => s.id === viewingStaffId) ?? null
    : null;

  const openDetails = (staff: StaffMember) => {
    setViewingStaffId(staff.id);
  };

  const openEdit = (staff: StaffMember) => {
    setEditingStaff(staff);
    setIsModalOpen(true);
  };

  const handleOpenDeleteModal = (staff: StaffMember) => {
    setDeleteError('');
    setStaffToDelete(staff);
  };

  const handleToggleStatus = async (staff: StaffMember) => {
    const nextStatus: StaffStatus = staff.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await api.patch(`staff/${staff.id}/status`, { status: nextStatus });
      message?.success?.(`Staff profile ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
      void resource.refresh();
    } catch (err: unknown) {
      message?.error?.(getErrorMessage(err, 'Failed to update staff status.'));
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!staffToDelete) return;
    setIsDeletingStaff(true);
    setDeleteError('');
    try {
      await api.delete(`staff/${staffToDelete.id}`);
      message?.success?.(`${staffToDelete.name} deleted successfully.`);
      if (viewingStaffId === staffToDelete.id) {
        setViewingStaffId(null);
      }
      setStaffToDelete(null);
      void resource.refresh();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to delete staff member.');
      setDeleteError(msg);
      message?.error?.(msg);
    } finally {
      setIsDeletingStaff(false);
    }
  };

  const getStaffActionMenuItems = (s: StaffMember): NonNullable<MenuProps['items']> => {
    const isActive = s.status === 'ACTIVE';
    const canEditStaff = canUpdate('STAFF');
    const canDeleteStaff = canDelete('STAFF');

    const items: NonNullable<MenuProps['items']> = [];

    if (canEditStaff) {
      items.push({
        key: 'edit',
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#1e293b' }}>
            <Pencil size={14} style={{ color: '#64748b' }} />
            <span>Edit Staff Profile</span>
          </span>
        ),
        onClick: () => openEdit(s),
      });
    }

    items.push({
      key: 'view',
      label: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#475569' }}>
          <Eye size={14} style={{ color: '#64748b' }} />
          <span>View Details & Documents</span>
        </span>
      ),
      onClick: () => openDetails(s),
    });

    if (canEditStaff) {
      items.push(
        { type: 'divider' },
        {
          key: 'status',
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: isActive ? '#dc2626' : '#16a34a' }}>
              <Power size={14} style={{ color: isActive ? '#dc2626' : '#16a34a' }} />
              <span>{isActive ? 'Deactivate Profile' : 'Activate Profile'}</span>
            </span>
          ),
          onClick: () => void handleToggleStatus(s),
        }
      );
    }

    if (canDeleteStaff) {
      items.push(
        { type: 'divider' },
        {
          key: 'delete',
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: '#dc2626' }}>
              <Trash2 size={14} style={{ color: '#dc2626' }} />
              <span>Delete Staff Member</span>
            </span>
          ),
          danger: true,
          onClick: () => handleOpenDeleteModal(s),
        }
      );
    }

    return items;
  };

  const columns: Column<StaffMember>[] = [
    {
      id: 'staff',
      header: 'Staff Member',
      width: '26%',
      sort: (s) => s.name.toLowerCase(),
      cell: (s) => {
        const initials = getStaffInitials(s.name);
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: '#f1f5f9',
                color: '#0f172a',
                border: '1px solid #e2e8f0',
                fontWeight: 650,
                fontSize: 11.5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
            <div style={{ minWidth: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="staff-name-btn"
                  onClick={() => openDetails(s)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#0f172a',
                    cursor: 'pointer',
                    textAlign: 'left',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 180,
                  }}
                >
                  {s.name}
                </button>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: '#475569',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    padding: '1px 6px',
                    borderRadius: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {s.staffCode}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, fontSize: 11.5, color: '#64748b' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Phone size={10.5} style={{ color: '#94a3b8' }} />
                  <span>{s.phone}</span>
                </span>
                {s.email && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#94a3b8' }}>
                    <span>·</span>
                    <Mail size={10.5} />
                    <span style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.email}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      id: 'role',
      header: 'Staff Role',
      width: '18%',
      sort: (s) => s.role.toLowerCase(),
      cell: (s) => {
        const config = getRoleBadgeConfig(s.role);
        const RoleIcon = config.icon;
        return (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '2.5px 8px',
              borderRadius: 6,
              fontSize: 11.5,
              fontWeight: 600,
              background: config.background,
              color: config.color,
              border: config.border,
              whiteSpace: 'nowrap',
            }}
          >
            <RoleIcon size={12} style={{ flexShrink: 0, color: '#64748b' }} />
            <span>{s.role}</span>
          </div>
        );
      },
    },
    {
      id: 'assignment',
      header: 'Hospital & Branch',
      width: '20%',
      sort: (s) => (s.hospitalName || '').toLowerCase(),
      cell: (s) => (
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#0f172a', fontSize: 12.5 }}>
            <Building2 size={13} style={{ color: '#64748b', flexShrink: 0 }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.hospitalName || 'Main Hospital System'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
            <MapPin size={11} style={{ color: '#94a3b8', flexShrink: 0 }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.branchName || 'Central Campus'}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'shift',
      header: 'Shift Timing',
      hideBelow: 'lg',
      width: '18%',
      sort: (s) => s.shiftTiming,
      cell: (s) => {
        const shiftCfg = getShiftDetails(s.shiftTiming);
        const timeText = s.customShiftDetails || shiftCfg.period;
        const resolved = resolvedShifts.get(s.id);
        if (resolved) {
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12.5 }}>
              <ResolutionChip r={resolved} />
              <span style={{ color: '#94a3b8', fontSize: 11.5 }}>Profile: {s.shiftTiming}</span>
            </div>
          );
        }
        return (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5.5, fontSize: 12.5, fontWeight: 500, color: '#334155' }}>
            <Clock size={12.5} style={{ color: '#2563eb', flexShrink: 0 }} />
            <span style={{ fontWeight: 600, color: '#0f172a' }}>{s.shiftTiming}</span>
            <span style={{ color: '#64748b' }}>({timeText})</span>
          </div>
        );
      },
    },
    {
      id: 'documents',
      header: 'Documents',
      hideBelow: 'xl',
      width: '12%',
      sort: (s) => s.documents?.length || 0,
      cell: (s) => {
        const count = s.documents?.length || 0;
        if (count === 0) {
          return (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 500,
                padding: '2.5px 7px',
                borderRadius: 5,
                background: '#f8fafc',
                color: '#94a3b8',
                border: '1px solid #e2e8f0',
                whiteSpace: 'nowrap',
              }}
            >
              <FileText size={11.5} style={{ color: '#cbd5e1' }} />
              <span>No docs</span>
            </div>
          );
        }

        return (
          <div
            onClick={(e) => {
              e.stopPropagation();
              openDetails(s);
            }}
            title="View stored documents"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 600,
              padding: '2.5px 7px',
              borderRadius: 5,
              background: '#f8fafc',
              color: '#334155',
              border: '1px solid #e2e8f0',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <FileCheck size={12} style={{ color: '#64748b' }} />
            <span>{count === 1 ? '1 doc' : `${count} docs`}</span>
          </div>
        );
      },
    },
    {
      id: 'joining',
      header: 'Joining Date',
      hideBelow: 'xl',
      width: '14%',
      sort: (s) => new Date(s.joiningDate).getTime(),
      cell: (s) => (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#475569' }}>
          <Calendar size={12} style={{ color: '#94a3b8' }} />
          <span>{s.joiningDate}</span>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      width: '12%',
      sort: (s) => s.status,
      cell: (s) => {
        const isActive = s.status === 'ACTIVE';
        return (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '2.5px 8px',
              borderRadius: 6,
              fontSize: 11.5,
              fontWeight: 600,
              background: isActive ? '#f0fdf4' : '#f8fafc',
              color: isActive ? '#166534' : '#64748b',
              border: isActive ? '1px solid #dcfce7' : '1px solid #e2e8f0',
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: isActive ? '#22c55e' : '#94a3b8',
                flexShrink: 0,
              }}
            />
            <span>{isActive ? 'Active' : 'Inactive'}</span>
          </div>
        );
      },
    },
  ];

  return (
    <div className="staff-management-view">
      <DataView
        moduleSlug="STAFF"
        title="Staff Management"
        subtitle="Manage hospital staff, shift schedules, branch assignments, and verification documents."
        icon={Users}
        noun="staff member"
        nounPlural="staff members"
        resource={resource}
        searchPlaceholder="Search staff by name, phone, role, code, branch..."
        searchFields={(s) => [
          s.name,
          s.phone,
          s.email,
          s.staffCode,
          s.role,
          s.hospitalName,
          s.branchName,
          s.shiftTiming,
          s.address,
          s.address_line_1,
          s.city,
          s.state,
          s.pincode,
          formatWorkDays(s.workDays || s.work_days),
        ]}
        facets={FACETS}
        dateOf={(s) => s.created_at}
        dateLabel="Registered"
        columns={columns}
        createLabel="Add Staff Member"
        onCreate={() => {
          setEditingStaff(null);
          setIsModalOpen(true);
        }}
        onDelete={(s) => api.delete(`staff/${s.id}`)}
        nameOf={(s) => `${s.name} (${s.staffCode})`}
        onRowClick={(s) => openDetails(s)}
        activeId={viewingStaffId}
        minTableWidth={920}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(s, { isSel, toggleRow, showCheckCol }) => {
          const isActive = (s.status || '').toUpperCase() === 'ACTIVE';
          const initials = (s.name || 'S')
            .split(' ')
            .filter(Boolean)
            .map((p) => p[0])
            .join('')
            .slice(0, 2)
            .toUpperCase();

          return (
            <div
              key={s.id}
              data-testid={`staff-card-${s.id}`}
              onClick={() => openDetails(s)}
              className={cx(
                'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs cursor-pointer group',
                isSel ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
              )}
            >
              {/* Header: Checkbox + Avatar + Name & Code + Status & Actions */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5 shrink-0"
                      checked={isSel}
                      onChange={(e) => {
                        e.stopPropagation();
                        toggleRow();
                      }}
                      aria-label={`Select ${s.name}`}
                    />
                  )}
                  <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center font-semibold text-xs shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDetails(s);
                      }}
                      className="font-semibold text-slate-900 group-hover:text-blue-600 text-sm tracking-tight text-left leading-snug break-words min-w-0 block cursor-pointer"
                    >
                      {s.name}
                    </button>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      {s.staffCode && (
                        <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80">
                          {s.staffCode}
                        </span>
                      )}
                      {s.role && (
                        <span className="text-[11px] font-medium text-slate-600">{s.role}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <StatusDot active={isActive} />
                  <Dropdown
                    menu={{ items: getStaffActionMenuItems(s) }}
                    trigger={['click']}
                    placement="bottomRight"
                  >
                    <button
                      type="button"
                      className="appt-action-btn appt-action-menu"
                      title="Actions"
                      aria-label={`Actions for ${s.name}`}
                    >
                      <MoreVertical size={15} />
                    </button>
                  </Dropdown>
                </div>
              </div>

              {/* Assignment & Shift */}
              {(s.hospitalName || s.branchName || s.shiftTiming) && (
                <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-100 space-y-1 min-w-0">
                  {(s.hospitalName || s.branchName) && (
                    <div className="flex items-center gap-1.5 text-[11.5px] text-slate-700 font-medium min-w-0">
                      <Building2 size={12} className="text-slate-400 shrink-0" />
                      <span className="truncate">
                        {[s.hospitalName, s.branchName].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                  {s.shiftTiming && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Clock size={11} className="text-slate-400 shrink-0" />
                      <span>{s.shiftTiming}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Contact */}
              <div className="flex flex-col gap-1 text-slate-600 min-w-0 pt-1 border-t border-slate-100">
                {s.phone && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Phone size={12} className="text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-700 truncate">{s.phone}</span>
                  </div>
                )}
                {s.email && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Mail size={12} className="text-slate-400 shrink-0" />
                    <span className="text-slate-600 break-all min-w-0">{s.email}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-1">
                  <Calendar size={12} className="text-slate-400 shrink-0" />
                  <span>{new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                </div>
              </div>
            </div>
          );
        }}
        rowActions={(s) => (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end' }}
          >
            <Dropdown
              menu={{ items: getStaffActionMenuItems(s) }}
              trigger={['click']}
              placement="bottomRight"
            >
              <button
                type="button"
                className="appt-action-btn appt-action-menu"
                title="Actions"
                aria-label={`Actions for ${s.name}`}
              >
                <MoreVertical size={15} />
              </button>
            </Dropdown>
          </div>
        )}
      />

      {/* Add / Edit Staff Modal */}
      <StaffModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingStaff(null);
        }}
        staff={editingStaff}
        onSave={() => void resource.refresh()}
      />

      {/* Staff Details & Document Drawer */}
      <StaffDrawer
        staff={viewingStaff}
        onClose={() => setViewingStaffId(null)}
        onEdit={(s) => openEdit(s)}
        onStatusChange={() => void resource.refresh()}
        onRefresh={() => void resource.refresh()}
        onDelete={(s) => handleOpenDeleteModal(s)}
      />

      {/* Delete Staff Member Confirmation Modal */}
      <Modal
        open={staffToDelete !== null}
        onClose={
          isDeletingStaff
            ? () => undefined
            : () => {
              setStaffToDelete(null);
              setDeleteError('');
            }
        }
        size="sm"
        className="delete-staff-modal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: '#fef2f2',
                color: '#dc2626',
                border: '1px solid #fee2e2',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Trash2 size={17} />
            </div>
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
                Delete Staff Member
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>
                Permanently remove staff record and permissions
              </div>
            </div>
          </div>
        }
      >
        <div
          className="ui-modal-body"
          style={{
            padding: '22px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            background: '#ffffff',
          }}
        >
          {deleteError && <Alert>{deleteError}</Alert>}

          {staffToDelete && (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  background: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #e2e8f0',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 14,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {getStaffInitials(staffToDelete.name)}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: '#0f172a',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {staffToDelete.name}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 2,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontWeight: 600, color: '#475569' }}>{staffToDelete.role}</span>
                  <span>•</span>
                  <span>{staffToDelete.branchName || 'Central Branch'}</span>
                  <span>•</span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: staffToDelete.status === 'ACTIVE' ? '#ecfdf5' : '#f1f5f9',
                      color: staffToDelete.status === 'ACTIVE' ? '#047857' : '#64748b',
                    }}
                  >
                    {staffToDelete.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
            Are you sure you want to delete <strong style={{ color: '#0f172a' }}>{staffToDelete?.name}</strong>? All profile details, shift timings, work days, and uploaded documents will be permanently removed.
          </div>

          <div
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fee2e2',
              fontSize: 12,
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>This action is destructive and cannot be undone.</span>
          </div>
        </div>

        <div
          className="ui-modal-foot"
          style={{
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            background: '#f8fafc',
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <button
            type="button"
            className="ui-btn ui-btn-neutral"
            onClick={() => {
              setStaffToDelete(null);
              setDeleteError('');
            }}
            disabled={isDeletingStaff}
            style={{ height: 36, padding: '0 16px', fontSize: 12.5 }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-danger"
            onClick={handleConfirmDeleteStaff}
            disabled={isDeletingStaff}
            style={{
              height: 36,
              padding: '0 16px',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            {isDeletingStaff ? (
              <>
                <Loader2 size={14} className="is-spinning" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 size={14} />
                <span>Delete Staff Member</span>
              </>
            )}
          </button>
        </div>
      </Modal>

      <style>{`
        .delete-staff-modal {
          max-width: 490px !important;
          border-radius: 14px !important;
          overflow: hidden !important;
        }
        .delete-staff-modal .ui-modal-head {
          padding: 18px 24px 16px !important;
          border-bottom: 1px solid #f1f5f9;
        }
        .delete-staff-modal .ui-modal-body {
          padding: 22px 24px !important;
          background: #ffffff;
        }
        .delete-staff-modal .ui-modal-foot {
          padding: 14px 24px !important;
          background: #f8fafc;
          border-top: 1px solid #f1f5f9;
        }
        .staff-management-view {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          width: 100%;
        }
        /* Card View: same fill rule as .ui-main > .ui-page--fill (ui.css), so the
           cards scroll inside the list panel like the Patients page. This wrapper
           sits between .ui-main and the page, so the shared rule cannot reach it. */
        @media (min-width: 1024px) {
          .staff-management-view:has([data-testid="data-view-cards"]) > .ui-page.ui-page--fill {
            flex: 1 1 0%;
            min-height: 480px;
          }
        }
        .staff-management-view .ui-table-card {
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
          background: #ffffff;
        }
        .staff-management-view .ui-table th {
          height: 38px;
          padding: 0 12px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          color: #475569;
          font-size: 11px;
          font-weight: 650;
          letter-spacing: 0.05em;
        }
        .staff-management-view .ui-table td {
          height: 52px;
          padding: 6px 12px;
          border-bottom: 1px solid #f1f5f9;
          color: #334155;
          font-size: 12.5px;
        }
        .staff-management-view .ui-table tbody tr:hover td {
          background: #fafafa;
        }
        .staff-management-view .ui-table tbody tr.is-selected td {
          background: #f1f5f9;
        }
        .staff-management-view .ui-table tbody tr.is-open td {
          background: #f1f5f9;
        }
        .staff-management-view .ui-table td.ui-col-actions {
          background: #ffffff;
          box-shadow: -8px 0 8px -8px rgba(16, 24, 40, 0.06);
        }
        .staff-management-view .ui-table tbody tr:hover td.ui-col-actions {
          background: #fafafa;
        }
        .staff-management-view .ui-table tbody tr.is-selected td.ui-col-actions,
        .staff-management-view .ui-table tbody tr.is-open td.ui-col-actions {
          background: #f1f5f9;
        }
        .staff-management-view .staff-name-btn:hover {
          color: #2563eb !important;
        }
        .staff-management-view .appt-action-btn {
          width: 28px;
          height: 28px;
          border-radius: 6px;
          border: none !important;
          background: transparent !important;
          box-shadow: none !important;
          color: #64748b;
          display: inline-grid;
          place-items: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .staff-management-view .appt-action-menu:hover,
        .staff-management-view .appt-action-menu:focus-visible {
          background: #f1f5f9 !important;
          border: none !important;
          color: #0f172a;
        }
        .staff-management-view .ui-checkbox {
          width: 17px;
          height: 17px;
          cursor: pointer;
          accent-color: #2563eb;
          border-radius: 5px;
          -webkit-border-radius: 5px;
          transition: transform 0.12s ease, filter 0.12s ease;
          vertical-align: middle;
        }
        .staff-management-view .ui-checkbox:hover {
          transform: scale(1.08);
          filter: brightness(0.95);
        }
        .staff-management-view .ui-checkbox:focus-visible {
          outline: 2px solid #2563eb;
          outline-offset: 2px;
        }
        .staff-management-view .ui-bulkbar {
          background: #0f172a;
          border: 1px solid #334155;
          border-radius: 9999px;
          padding: 6px 14px;
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.35);
        }
        .staff-management-view .ui-bulkbar .ui-btn {
          border-radius: 9999px;
        }
        .staff-management-view .ui-btn-primary.ui-btn-pill {
          background: #2563eb !important;
          box-shadow: 0 1px 3px rgba(37, 99, 235, 0.2) !important;
        }
        .staff-management-view .ui-btn-primary.ui-btn-pill:hover {
          background: #1d4ed8 !important;
          box-shadow: 0 2px 6px rgba(37, 99, 235, 0.3) !important;
        }
        .staff-management-view .ui-hub-btn {
          color: #0f172a;
        }
        .staff-management-view .ui-hub-icon {
          color: #475569;
        }
      `}</style>
    </div>
  );
}
