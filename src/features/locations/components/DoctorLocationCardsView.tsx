import { App } from 'antd';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { StatusDot } from '../../../components/ui/primitives';
import { activeStatus, addressRow } from '../../../components/ui/ProfileDrawer';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { titleCase } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { doctorTitle, isActiveStatus } from '../lib/locationStats';
import { locationsApi } from '../services/locationsApi';
import type { DoctorLocation, DoctorSummaryWithLocations } from '../types/locations';
import {
  EditDeleteButtons,
  LocationCard,
  MakePrimaryButton,
  MapLink,
  PrimaryTag,
} from './LocationListParts';
import { LocationModal } from './LocationModal';

const FACETS: Facet<DoctorLocation>[] = [
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (l) => (isActiveStatus(l.status) ? 'ACTIVE' : 'INACTIVE'),
    optionLabel: titleCase,
    order: ['ACTIVE', 'INACTIVE'],
  },
];

interface DoctorLocationCardsViewProps {
  doctorId?: string; // If in Admin mode, doctor's specific ID
  doctorProfile?: DoctorSummaryWithLocations | null;
  isDoctorRole?: boolean;
}

/** One doctor's practice locations: opened from the doctors list, or a doctor's own page. */
export function DoctorLocationCardsView({
  doctorId,
  doctorProfile,
  isDoctorRole = false,
}: DoctorLocationCardsViewProps) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete, canManage } = usePermission();
  const isManageable = canManage('LOCATIONS', ['DOCTORS']);
  const isCreatable = canCreate('LOCATIONS', ['DOCTORS']) || isManageable;
  const isUpdatable = canUpdate('LOCATIONS', ['DOCTORS']) || isManageable;
  const isDeletable = canDelete('LOCATIONS', ['DOCTORS']) || isManageable;

  const resource = useResource<DoctorLocation>(
    doctorId ? `doctors/${doctorId}/locations/all` : 'doctors/me/locations',
    'locations',
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<DoctorLocation | null>(null);
  const [locationToDelete, setLocationToDelete] = useState<DoctorLocation | null>(null);
  const [savingPrimaryId, setSavingPrimaryId] = useState<string | null>(null);

  /**
   * Saves answer with the location as the list shows it, so the list changes in the browser
   * instead of loading again: one primary location, primary first, then oldest first.
   */
  const showRows = (change: (rows: DoctorLocation[]) => DoctorLocation[]) => {
    if (!resource.updateRows) {
      void resource.refresh();
      return;
    }
    resource.updateRows((rows) =>
      change(rows).sort(
        (a, b) =>
          Number(b.is_primary) - Number(a.is_primary) ||
          String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
      ),
    );
  };
  const showSaved = (saved: DoctorLocation) => {
    if (!saved?.id) {
      void resource.refresh();
      return;
    }
    showRows((rows) => [
      ...rows
        .filter((r) => r.id !== saved.id)
        .map((r) => (saved.is_primary && r.is_primary ? { ...r, is_primary: false } : r)),
      saved,
    ]);
  };

  const openEditor = (location: DoctorLocation | null) => {
    setEditingLocation(location);
    setIsModalOpen(true);
  };

  const makePrimary = async (location: DoctorLocation) => {
    setSavingPrimaryId(location.id);
    try {
      await locationsApi.setPrimaryLocation(location.id, doctorId);
      void message.success(`"${location.location_name}" set as primary practice location`);
      showRows((rows) => rows.map((r) => ({ ...r, is_primary: r.id === location.id })));
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to update primary location'));
    } finally {
      setSavingPrimaryId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!locationToDelete) return;
    try {
      await locationsApi.deleteLocation(locationToDelete.id, doctorId);
      void message.success(`Location "${locationToDelete.location_name}" deleted successfully`);
      setLocationToDelete(null);
      if (resource.removeRow) resource.removeRow(locationToDelete.id);
      else await resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to delete location'));
    }
  };

  const actionsOf = (l: DoctorLocation) => ({
    onMakePrimary:
      isUpdatable && !l.is_primary
        ? () => {
            void makePrimary(l);
          }
        : undefined,
    onEdit: isUpdatable ? () => openEditor(l) : undefined,
    onDelete: isDeletable ? () => setLocationToDelete(l) : undefined,
    isSavingPrimary: savingPrimaryId === l.id,
  });

  const doctorName = doctorProfile?.name
    ? doctorTitle(doctorProfile.name)
    : isDoctorRole
      ? 'My Practice Locations'
      : 'Doctor Locations';

  const columns: Column<DoctorLocation>[] = [
    {
      id: 'name',
      header: 'Location / clinic',
      hideable: false,
      sort: (l) => l.location_name.toLowerCase(),
      exportAs: [
        { header: 'Location', value: (l) => l.location_name },
        { header: 'Primary', value: (l) => (l.is_primary ? 'Yes' : 'No') },
      ],
      cell: (l) => (
        <div className="flex min-h-9 min-w-0 items-center gap-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600">
            <MapPin size={14} aria-hidden="true" />
          </span>
          <span
            className="max-w-72 truncate text-sm font-semibold text-slate-900"
            title={l.location_name}
          >
            {l.location_name}
          </span>
          {l.is_primary && <PrimaryTag />}
        </div>
      ),
    },
    {
      id: 'address',
      header: 'Address',
      sort: (l) => (l.address ?? '').toLowerCase(),
      exportAs: [{ header: 'Address', value: (l) => l.address }],
      cell: (l) =>
        l.address ? (
          <div className="max-w-xs truncate 2xl:max-w-md" title={l.address}>
            {l.address}
          </div>
        ) : (
          <span className="ui-muted">No street address</span>
        ),
      viewAs: (l) => [addressRow({ address: l.address }, l.map_link)],
    },
    {
      id: 'map',
      header: 'Map link',
      exportAs: [{ header: 'Map Link', value: (l) => l.map_link }],
      cell: (l) => <MapLink location={l} />,
      // The address row links to the map.
      viewAs: () => [],
    },
    {
      id: 'status',
      header: 'Status',
      sort: (l) => (isActiveStatus(l.status) ? 0 : 1),
      exportAs: [
        { header: 'Status', value: (l) => (isActiveStatus(l.status) ? 'Active' : 'Inactive') },
      ],
      cell: (l) => <StatusDot active={isActiveStatus(l.status)} />,
    },
  ];

  return (
    <>
      <DataView
        // No moduleSlug: permissions are passed in, and column choices stay apart from the doctors list.
        layout="workspace"
        accent="teal"
        {...(isDoctorRole
          ? {}
          : {
              back: {
                label: 'All Doctors',
                onClick: () => {
                  void navigate('/locations');
                },
              },
            })}
        title={doctorName}
        titleTag={doctorProfile?.specialization}
        subtitle={
          isDoctorRole
            ? 'Your clinical practice locations, consultation chambers, and primary clinic.'
            : `Clinical practice locations and consultation chambers of ${doctorName}.`
        }
        icon={MapPin}
        noun="location"
        nounPlural="locations"
        prefsKey="DOCTOR_PRACTICE_LOCATIONS"
        resource={resource}
        searchPlaceholder="Search location, address…"
        searchFields={(l) => [l.location_name, l.address]}
        facets={FACETS}
        columns={columns}
        canCreate={isCreatable}
        createLabel="Add Location"
        onCreate={() => openEditor(null)}
        nameOf={(l) => l.location_name}
        viewProfile={(l) => ({
          name: l.location_name,
          sub: l.is_primary ? 'Primary location' : null,
          status: activeStatus(isActiveStatus(l.status)),
        })}
        minTableWidth={620}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(l, h) => (
          <LocationCard key={l.id} location={l} onView={h.onView} {...actionsOf(l)} />
        )}
        {...(isUpdatable || isDeletable
          ? {
              rowActions: (l: DoctorLocation) => (
                <>
                  <MakePrimaryButton location={l} {...actionsOf(l)} />
                  <EditDeleteButtons location={l} {...actionsOf(l)} />
                </>
              ),
            }
          : {})}
      />

      <LocationModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={showSaved}
        editingLocation={editingLocation}
        doctorId={doctorId}
        doctorName={doctorName}
        existingLocations={resource.items}
      />

      <ConfirmDialog
        open={Boolean(locationToDelete)}
        title="Delete Practice Location"
        message={
          locationToDelete ? (
            <p>
              Are you sure you want to delete practice location{' '}
              <strong>&quot;{locationToDelete.location_name}&quot;</strong>? This will remove the
              clinic from the doctor&apos;s available appointment locations.
            </p>
          ) : null
        }
        confirmLabel="Delete Location"
        onConfirm={handleConfirmDelete}
        onClose={() => setLocationToDelete(null)}
      />
    </>
  );
}
