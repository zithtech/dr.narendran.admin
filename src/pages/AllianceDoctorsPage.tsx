import { App } from 'antd';
import { Eye, Settings, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';

import AllianceDoctorDrawer from '../components/AllianceDoctorDrawer';
import AllianceDoctorModal from '../components/AllianceDoctorModal';
import AllianceSettingsDrawer from '../components/AllianceSettingsDrawer';
import { TwoLineCell } from '../components/AppointmentListParts';
import {
  ChangeCell,
  lastChangeOf,
  NetworkCard,
  NetworkNameCell,
} from '../components/NetworkListParts';
import { PatientContactCell } from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { headerButtonClass } from '../components/ui/PageHeader';
import { StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { addressLines } from '../lib/address';
import { formatExportDate } from '../lib/format';
import { useIsBelow } from '../shared/layout/breakpoints';
import type { AllianceDoctor } from '../types/allianceDoctor';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { allianceStats } from './networkStats';

const FACETS: Facet<AllianceDoctor>[] = [
  {
    id: 'category',
    label: 'Categories',
    allLabel: 'All categories',
    quick: true,
    value: (d) => d.category?.trim(),
  },
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    quick: true,
    value: (d) => d.specialization?.trim(),
  },
  { ...statusFacet<AllianceDoctor>(), quick: true },
  addedFacet<AllianceDoctor>(),
];

const COLUMN_GROUPS = [
  {
    id: 'details',
    label: 'Doctor details',
    description: 'Who the doctor is and how to reach them.',
  },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether they are active, and recent changes.',
  },
];

const placeOf = (d: AllianceDoctor) =>
  addressLines({ city: d.city, district: d.district, state: d.state }).full;

export default function AllianceDoctorsPage() {
  const resource = useResource<AllianceDoctor>('alliances/doctors', 'alliance doctors');
  const stats = useMemo(
    () => allianceStats(resource.items, new Date(resource.syncedAt ?? 0)),
    [resource.items, resource.syncedAt],
  );
  const isPhone = useIsBelow('md');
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
    ? (resource.items.find((d) => String(d.id) === String(viewingId)) ?? selectedDoctor)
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
          } catch (err: unknown) {
            void message.error(getErrorMessage(err, 'Failed to delete alliance doctor'));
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
      header: 'Doctor',
      group: 'details',
      hideable: false,
      sort: (d) => d.name.toLowerCase(),
      exportAs: [
        { header: 'Doctor Name', value: (d) => d.name },
        { header: 'Qualification', value: (d) => d.qualification },
      ],
      cell: (d) => (
        <NetworkNameCell
          name={d.name}
          sub={[d.qualification?.trim()].find(Boolean) ?? 'No qualification'}
          onOpen={() => openDetails(d)}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'details',
      sort: (d) => [d.mobile_number, d.email].find(Boolean) ?? '',
      exportAs: [
        { header: 'Phone Number', value: (d) => d.mobile_number },
        { header: 'Email', value: (d) => d.email },
      ],
      cell: (d) => <PatientContactCell phone={d.mobile_number} email={d.email} />,
    },
    {
      id: 'specialization',
      header: 'Specialization & category',
      group: 'details',
      sort: (d) => (d.specialization ?? '').toLowerCase(),
      exportAs: [
        { header: 'Specialization', value: (d) => d.specialization },
        { header: 'Category', value: (d) => d.category },
      ],
      cell: (d) => (
        <TwoLineCell
          main={[d.specialization?.trim()].find(Boolean) ?? 'Not specified'}
          sub={[d.category?.trim()].find(Boolean) ?? 'No category'}
        />
      ),
    },
    {
      id: 'hospital_clinic_name',
      header: 'Hospital / clinic',
      group: 'details',
      sort: (d) => (d.hospital_clinic_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital / Clinic Name', value: (d) => d.hospital_clinic_name },
        { header: 'City', value: placeOf },
      ],
      cell: (d) => (
        <TwoLineCell
          main={[d.hospital_clinic_name?.trim()].find(Boolean) ?? 'Not added'}
          sub={placeOf(d)}
        />
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (d) => d.status,
      exportValue: (d) => (d.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (d) => <StatusDot active={d.status === 'ACTIVE'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (d) => new Date(lastChangeOf(d)).getTime(),
      exportValue: (d) =>
        `Doctor ${lastChangeOf(d) === d.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(d), true)}`,
      cell: (d) => <ChangeCell record={d} noun="Doctor" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ALLIANCE_DOCTORS"
        fallbackSlugs={['DOCTORS', 'HOSPITALS']}
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Alliance summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Alliances – Doctor Management"
        subtitle="Manage partner and alliance doctors, specialist referrals & affiliations."
        icon={UserCheck}
        noun="alliance doctor"
        nounPlural="alliance doctors"
        resource={resource}
        searchPlaceholder="Search name, hospital, city…"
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
        createLabel={isPhone ? 'Add Doctor' : 'Add Alliance Doctor'}
        onCreate={() => openEditor(null)}
        afterCreateAction={
          isManageable ? (
            <button
              type="button"
              className={headerButtonClass.icon}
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
        view="own"
        onRowClick={openDetails}
        activeId={viewingId}
        minTableWidth={980}
        enableDesktopCardView
        desktopViewModePlacement="header"
        keepDefaultActions
        renderMobileCard={(d, helpers) => (
          <NetworkCard
            key={d.id}
            testId={`alliance-doctor-card-${d.id}`}
            record={d}
            noun="Doctor"
            sub={[d.qualification?.trim()].find(Boolean) ?? 'No qualification'}
            details={[
              {
                label: 'Specialization',
                value: [d.specialization?.trim()].find(Boolean) ?? 'Not specified',
                sub: [d.category?.trim()].find(Boolean) ?? 'No category',
              },
              {
                label: 'Hospital / clinic',
                value: [d.hospital_clinic_name?.trim()].find(Boolean) ?? 'Not added',
              },
            ]}
            phone={d.mobile_number}
            email={d.email}
            helpers={helpers}
            onOpen={() => openDetails(d)}
            onView={() => openDetails(d)}
          />
        )}
        rowActions={(d) => (
          <button
            type="button"
            className="ui-tap inline-flex cursor-pointer items-center justify-center rounded-md p-1.5 text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600"
            onClick={(e) => {
              e.stopPropagation();
              openDetails(d);
            }}
            title="View Doctor Details"
            aria-label={`View details for ${d.name}`}
          >
            <Eye size={14} aria-hidden="true" />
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
            editingDoctor
              ? 'Alliance doctor updated successfully'
              : 'Alliance doctor created successfully',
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
        onDelete={(d) => {
          void handleDelete(d);
        }}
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
