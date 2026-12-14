import { App } from 'antd';
import { AlertCircle, Loader2, Trash2, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import StaffDrawer from '../components/StaffDrawer';
import {
  shiftLabel,
  STAFF_COLUMN_GROUPS,
  type StaffActions,
  StaffCard,
  staffColumns,
  StaffMenu,
} from '../components/StaffListParts';
import StaffModal from '../components/StaffModal';
import { DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { Modal } from '../components/ui/Modal';
import { Alert } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { filled } from '../lib/format';
import { formatWorkDays, type StaffMember, type StaffStatus } from '../types/staff';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { staffStats } from './adminStats';
import type { PersonWithShift, Resolution } from './shifts/shiftTypes';

function getStaffInitials(name: string): string {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return (parts[0]?.substring(0, 2) || 'ST').toUpperCase();
  return ((parts[0]?.[0] || '') + (parts[parts.length - 1]?.[0] || '')).toUpperCase();
}

const FACETS: Facet<StaffMember>[] = [
  { id: 'role', label: 'Role', allLabel: 'All roles', quick: true, value: (s) => s.role },
  {
    id: 'hospital',
    label: 'Hospital',
    allLabel: 'All hospitals',
    value: (s) => filled(s.hospitalName) ?? 'No hospital',
  },
  {
    id: 'branch',
    label: 'Branch',
    allLabel: 'All branches',
    value: (s) => filled(s.branchName) ?? 'No specific branch',
  },
  { ...statusFacet<StaffMember>(), quick: true },
  addedFacet<StaffMember>(),
];

export default function StaffManagement() {
  const { message } = App.useApp();
  const { canUpdate, canDelete, canView } = usePermission();
  const resource = useResource<StaffMember>('staff', 'staff');
  // Shifts are assigned only in Shift Management; this page just shows today's.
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
        setResolvedShifts(
          new Map(users.flatMap((u) => (u.staff_id ? [[u.staff_id, u.today] as const] : []))),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canSeeShifts, resource.syncedAt]);
  const todayShiftOf = canSeeShifts ? (s: StaffMember) => resolvedShifts.get(s.id) : undefined;

  const facets = useMemo<Facet<StaffMember>[]>(() => {
    if (!canSeeShifts) return FACETS;
    const [role, ...rest] = FACETS as [Facet<StaffMember>, ...Facet<StaffMember>[]];
    return [
      role,
      {
        id: 'shift',
        label: "Today's shift",
        allLabel: 'All shifts',
        quick: true,
        value: (s) => shiftLabel(resolvedShifts.get(s.id)),
      },
      ...rest,
    ];
  }, [canSeeShifts, resolvedShifts]);
  const stats = useMemo(
    () =>
      staffStats(
        resource.items,
        new Date(resource.syncedAt ?? 0),
        // Until the shifts arrive (or when they may not be seen) the card shows the inactive count.
        canSeeShifts && resolvedShifts.size > 0 ? resolvedShifts : undefined,
      ),
    [resource.items, resource.syncedAt, canSeeShifts, resolvedShifts],
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [viewingStaffId, setViewingStaffId] = useState<string | null>(null);
  const [staffToDelete, setStaffToDelete] = useState<StaffMember | null>(null);
  const [isDeletingStaff, setIsDeletingStaff] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Derive currently viewed staff from live items
  const viewingStaff = viewingStaffId
    ? (resource.items.find((s) => s.id === viewingStaffId) ?? null)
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

  const canEditStaff = canUpdate('STAFF');
  const actions: StaffActions = {
    onView: openDetails,
    onEdit: canEditStaff ? openEdit : undefined,
    onToggleStatus: canEditStaff
      ? (s) => {
          void handleToggleStatus(s);
        }
      : undefined,
    onDelete: canDelete('STAFF') ? handleOpenDeleteModal : undefined,
  };

  return (
    <>
      <DataView
        moduleSlug="STAFF"
        layout="workspace"
        accent="teal"
        columnGroups={STAFF_COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Staff summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Staff Management"
        subtitle="Manage hospital staff, work days, branch assignments, and verification documents."
        icon={Users}
        noun="staff member"
        nounPlural="staff members"
        resource={resource}
        searchPlaceholder="Search name, phone, role, code…"
        searchFields={(s) => [
          s.name,
          s.phone,
          s.email,
          s.staffCode,
          s.role,
          s.hospitalName,
          s.branchName,
          shiftLabel(resolvedShifts.get(s.id)),
          s.address,
          s.address_line_1,
          s.city,
          s.state,
          s.pincode,
          formatWorkDays(s.workDays ?? s.work_days),
        ]}
        facets={facets}
        dateOf={(s) => s.created_at}
        dateLabel="Registered"
        columns={staffColumns(openDetails, todayShiftOf)}
        createLabel="Add Staff Member"
        onCreate={() => {
          setEditingStaff(null);
          setIsModalOpen(true);
        }}
        onDelete={(s) => api.delete(`staff/${s.id}`)}
        nameOf={(s) => `${s.name} (${s.staffCode})`}
        onRowClick={openDetails}
        activeId={viewingStaffId}
        minTableWidth={920}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(s, h) => (
          <StaffCard
            key={s.id}
            staff={s}
            todayShift={todayShiftOf?.(s)}
            showShift={canSeeShifts}
            actions={actions}
            isActive={viewingStaffId === s.id}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
          />
        )}
        rowActions={(s) => <StaffMenu staff={s} actions={actions} />}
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
        todayShift={viewingStaff ? resolvedShifts.get(viewingStaff.id) : undefined}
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
              <div
                style={{
                  fontSize: 15.5,
                  fontWeight: 700,
                  color: '#0f172a',
                  letterSpacing: '-0.01em',
                }}
              >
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
            Are you sure you want to delete{' '}
            <strong style={{ color: '#0f172a' }}>{staffToDelete?.name}</strong>? All profile
            details, work days, and uploaded documents will be permanently removed.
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
      `}</style>
    </>
  );
}
