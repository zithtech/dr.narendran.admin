import { App } from 'antd';
import { Building2, Eye, GraduationCap, Mail, Pencil, Phone, Settings, Trash2, UserCheck } from 'lucide-react';
import { useState } from 'react';

import AllianceDoctorDrawer from '../components/AllianceDoctorDrawer';
import AllianceDoctorModal from '../components/AllianceDoctorModal';
import AllianceSettingsDrawer from '../components/AllianceSettingsDrawer';
import { type Column, DataView, type Facet, PrimaryCell } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { Badge, cx, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import type { AllianceDoctor } from '../types/allianceDoctor';
import api from '../utils/api';

const FACETS: Facet<AllianceDoctor>[] = [
  {
    id: 'category',
    label: 'Categories',
    allLabel: 'All categories',
    value: (d) => d.category?.trim() || null,
  },
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    value: (d) => d.specialization?.trim() || null,
  },
  statusFacet<AllianceDoctor>(),
  addedFacet<AllianceDoctor>(),
];

export default function AllianceDoctorsPage() {
  const resource = useResource<AllianceDoctor>('alliances/doctors', 'alliance doctors');
  const { message, modal } = App.useApp();
  const { canCreate, canUpdate, canDelete, canManage } = usePermission();

  const isCreatable = canCreate('ALLIANCE_DOCTORS', ['DOCTORS', 'HOSPITALS']);
  const isUpdatable = canUpdate('ALLIANCE_DOCTORS', ['DOCTORS', 'HOSPITALS']);
  const isDeletable = canDelete('ALLIANCE_DOCTORS', ['DOCTORS', 'HOSPITALS']);
  const isManageable = canManage('ALLIANCE_DOCTORS', ['DOCTORS', 'HOSPITALS']);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<AllianceDoctor | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [selectedDoctor, setSelectedDoctor] = useState<AllianceDoctor | null>(null);

  // Live lookup from resource.items so drawer reflects updates or deletes
  const viewingDoctor = viewingId
    ? resource.items.find((d) => String(d.id) === String(viewingId)) ?? selectedDoctor
    : null;

  const openDetails = (d: AllianceDoctor) => {
    setSelectedDoctor(d);
    setViewingId(d.id);
  };

  const openEditor = (d: AllianceDoctor | null) => {
    if (d ? !isUpdatable : !isCreatable) return;
    setEditingDoctor(d);
    setIsModalOpen(true);
  };

  const performDelete = async (d: AllianceDoctor) => {
    const res = await api.delete(`alliances/doctors/${d.id}`);
    if (viewingId === d.id) {
      setViewingId(null);
      setSelectedDoctor(null);
    }
    return res;
  };

  const handleDelete = (d: AllianceDoctor): Promise<void> => {
    return new Promise((resolve) => {
      modal.confirm({
        title: `Delete Alliance Doctor ${d.name}?`,
        content: `Are you sure you want to remove Dr. ${d.name} from alliances? This action cannot be undone.`,
        okText: 'Delete',
        okType: 'danger',
        onOk: async () => {
          try {
            await performDelete(d);
            void message.success('Alliance doctor deleted successfully');
            void resource.refresh();
            resolve();
          } catch (err: any) {
            void message.error(
              err.response?.data?.error || 'Failed to delete alliance doctor',
            );
            resolve();
          }
        },
        onCancel: () => resolve(),
      });
    });
  };

  const columns: Column<AllianceDoctor>[] = [
    {
      id: 'name',
      header: 'Doctor Name',
      sort: (d) => d.name.toLowerCase(),
      cell: (d) => (
        <PrimaryCell
          name={d.name}
          sub={d.qualification || undefined}
          onOpen={() => openDetails(d)}
        />
      ),
    },
    {
      id: 'category',
      header: 'Category',
      hideBelow: 'lg',
      sort: (d) => (d.category ?? '').toLowerCase(),
      cell: (d) =>
        d.category ? (
          <Badge tone="neutral">{d.category}</Badge>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'specialization',
      header: 'Specialization',
      sort: (d) => (d.specialization ?? '').toLowerCase(),
      cell: (d) =>
        d.specialization ? (
          <Badge tone="green">{d.specialization}</Badge>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'qualification',
      header: 'Qualification',
      hideBelow: 'xl',
      sort: (d) => (d.qualification ?? '').toLowerCase(),
      cell: (d) =>
        d.qualification ? (
          <span style={{ fontWeight: 500, color: 'var(--ui-text)' }}>{d.qualification}</span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'hospital_clinic_name',
      header: 'Hospital / Clinic Name',
      sort: (d) => (d.hospital_clinic_name ?? '').toLowerCase(),
      cell: (d) =>
        d.hospital_clinic_name ? (
          <span style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {d.hospital_clinic_name}
          </span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'contact_number',
      header: 'Contact Number',
      hideBelow: 'lg',
      sort: (d) => d.mobile_number ?? '',
      cell: (d) =>
        d.mobile_number ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-700">
            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-mono">{d.mobile_number}</span>
          </div>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'email',
      header: 'Email',
      hideBelow: 'xl',
      sort: (d) => (d.email ?? '').toLowerCase(),
      cell: (d) =>
        d.email ? (
          <div className="flex items-center gap-1.5 text-xs text-slate-700">
            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate max-w-[180px]">{d.email}</span>
          </div>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      sort: (d) => d.status,
      cell: (d) => <StatusDot active={d.status === 'ACTIVE'} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ALLIANCE_DOCTORS"
        fallbackSlugs={['DOCTORS', 'HOSPITALS']}
        title="Alliances – Doctor Management"
        subtitle="Manage partner and alliance doctors, specialist referrals & affiliations."
        icon={UserCheck}
        noun="alliance doctor"
        nounPlural="alliance doctors"
        resource={resource}
        searchPlaceholder="Search doctor name, category, specialization, hospital…"
        searchFields={(d) => [
          d.name,
          d.category,
          d.specialization,
          d.qualification,
          d.hospital_clinic_name,
          d.mobile_number,
          d.alternate_mobile_number,
          d.email,
          d.city,
          d.district,
          d.state,
          d.registration_number,
        ]}
        facets={FACETS}
        dateOf={(d) => d.created_at}
        columns={columns}
        createLabel="Add Alliance Doctor"
        onCreate={() => openEditor(null)}
        afterCreateAction={
          isManageable ? (
            <button
              type="button"
              className="ui-tap inline-flex shrink-0 items-center justify-center h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:bg-blue-50/50 shadow-2xs transition-colors cursor-pointer"
              onClick={() => setIsSettingsOpen(true)}
              title="Alliances Settings (Categories & Specializations)"
              aria-label="Settings"
            >
              <Settings size={14} />
            </button>
          ) : undefined
        }
        onEdit={openEditor}
        onDelete={performDelete}
        nameOf={(d) => d.name}
        onRowClick={openDetails}
        activeId={viewingId}
        minTableWidth={980}
        enableDesktopCardView
        desktopViewModePlacement="header"
        keepDefaultActions={true}
        renderMobileCard={(d, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => {
          const initials = d.name
            .split(' ')
            .filter(Boolean)
            .map((part) => part[0])
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'AD';
          const categoryLabel = d.category?.trim() ? d.category : null;
          const specializationLabel = d.specialization?.trim() ? d.specialization : null;
          const qualificationLabel = d.qualification?.trim() ? d.qualification : null;
          const hospitalLabel = d.hospital_clinic_name?.trim() ? d.hospital_clinic_name : null;

          return (
            <div
              key={d.id}
              data-testid={`alliance-doctor-card-${d.id}`}
              className={cx(
                'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs',
                isSel ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
              )}
            >
              {/* Card Header: Checkbox + Avatar + Doctor Name & Qualification + Status */}
              <div className="flex items-start justify-between gap-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5 shrink-0"
                      checked={isSel}
                      onChange={toggleRow}
                      aria-label={`Select ${d.name}`}
                    />
                  )}
                  <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center font-semibold text-xs shrink-0 shadow-2xs">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => openDetails(d)}
                      className="font-semibold text-slate-900 text-sm tracking-tight text-left leading-snug break-words min-w-0 block hover:text-blue-600 cursor-pointer"
                    >
                      {d.name}
                    </button>
                    {qualificationLabel && (
                      <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500 mt-0.5 break-words">
                        <GraduationCap size={11} className="text-slate-400 shrink-0" />
                        <span>{qualificationLabel}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0">
                  <StatusDot active={d.status === 'ACTIVE'} />
                </div>
              </div>

              {/* Category & Specialization Badges */}
              {(categoryLabel ?? specializationLabel) && (
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  {categoryLabel && <Badge tone="neutral">{categoryLabel}</Badge>}
                  {specializationLabel && <Badge tone="green">{specializationLabel}</Badge>}
                </div>
              )}

              {/* Hospital / Clinic, Contact Number, Email */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100 text-slate-600 min-w-0">
                {hospitalLabel && (
                  <div className="flex items-start gap-1.5 min-w-0">
                    <Building2 size={12} className="text-slate-400 shrink-0 mt-0.5" />
                    <span className="text-slate-700 font-medium break-words min-w-0 flex-1">
                      {hospitalLabel}
                    </span>
                  </div>
                )}
                {d.mobile_number ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Phone size={12} className="text-slate-400 shrink-0" />
                    <a
                      href={`tel:${d.mobile_number}`}
                      className="text-slate-700 hover:text-blue-600 font-mono font-medium truncate"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {d.mobile_number}
                    </a>
                  </div>
                ) : (
                  <div className="text-slate-400 italic text-[11px] flex items-center gap-1.5">
                    <Phone size={12} className="text-slate-300 shrink-0" />
                    <span>No contact number</span>
                  </div>
                )}
                {d.email ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Mail size={12} className="text-slate-400 shrink-0" />
                    <a
                      href={`mailto:${d.email}`}
                      className="text-slate-700 hover:text-blue-600 font-medium break-all min-w-0"
                      title={d.email}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {d.email}
                    </a>
                  </div>
                ) : null}
              </div>

              {/* Card Footer: Aligned View, Edit, Delete Actions */}
              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-end gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDetails(d);
                  }}
                  title="View Doctor Details"
                  aria-label={`View details for ${d.name}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer border border-transparent hover:border-blue-200"
                >
                  <Eye size={13} />
                </button>
                {isUpdateAllowed && onEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit();
                    }}
                    title="Edit Alliance Doctor"
                    aria-label={`Edit ${d.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer border border-transparent hover:border-blue-200"
                  >
                    <Pencil size={13} />
                  </button>
                )}
                {isDeleteAllowed && onDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete();
                    }}
                    title="Delete Alliance Doctor"
                    aria-label={`Delete ${d.name}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer border border-transparent hover:border-rose-200"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        }}
        rowActions={(d) => (
          <button
            type="button"
            className="p-1.5 min-w-[28px] min-h-[28px] sm:min-w-[24px] sm:min-h-[24px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              openDetails(d);
            }}
            title="View Doctor Details"
            aria-label={`View details for ${d.name}`}
          >
            <Eye size={13} />
          </button>
        )}
      />

      <AllianceDoctorModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        doctor={editingDoctor}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(
            editingDoctor ? 'Alliance doctor updated successfully' : 'Alliance doctor created successfully',
          );
          void resource.refresh();
        }}
      />

      <AllianceDoctorDrawer
        doctor={viewingDoctor}
        onClose={() => {
          setViewingId(null);
          setSelectedDoctor(null);
        }}
        onEdit={openEditor}
        onDelete={handleDelete}
        isEditable={isUpdatable}
        isDeletable={isDeletable}
      />

      <AllianceSettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onUpdated={() => {
          void resource.refresh();
        }}
      />
    </>
  );
}
