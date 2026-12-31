import { MapPin } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';

import { TwoLineCell } from '../../../components/AppointmentListParts';
import { DoctorQualificationTable } from '../../../components/DoctorQualificationBadge';
import { PatientContactCell, PatientNameCell } from '../../../components/PatientListParts';
import { type Column, DataView, type Facet } from '../../../components/ui/DataView';
import { StatusDot } from '../../../components/ui/primitives';
import { activeStatus } from '../../../components/ui/ProfileDrawer';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { usePagedResource } from '../../../hooks/usePagedResource';
import { titleCase } from '../../../lib/format';
import { doctorTitle, isActiveStatus, locationCount, locationStats } from '../lib/locationStats';
import type { DoctorSummaryWithLocations } from '../types/locations';
import { DoctorLocationsSection } from './DoctorLocationsSection';
import { DoctorLocationsCard, LocationCountBadge, specializationOf } from './LocationListParts';

const COUNT_LABELS: Record<string, string> = {
  none: 'No location yet',
  one: 'One location',
  several: 'Several locations',
};

const FACETS: Facet<DoctorSummaryWithLocations>[] = [
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    quick: true,
    value: specializationOf,
  },
  {
    id: 'locations',
    label: 'Practice locations',
    allLabel: 'Any location count',
    quick: true,
    value: (d) => ['none', 'one'][locationCount(d)] ?? 'several',
    optionLabel: (v) => COUNT_LABELS[v] ?? v,
    order: ['none', 'one', 'several'],
  },
  {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    quick: true,
    value: (d) => (isActiveStatus(d.status) ? 'ACTIVE' : 'INACTIVE'),
    optionLabel: titleCase,
    order: ['ACTIVE', 'INACTIVE'],
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    value: (d) => d.hospital_name ?? 'Unknown hospital',
  },
];

const COLUMN_GROUPS = [
  {
    id: 'doctor',
    label: 'Doctor details',
    description: 'Who the doctor is and how to reach them.',
  },
  { id: 'work', label: 'Locations & status', description: 'Where the doctor practises.' },
];

const LOCATIONS_VIEW = { view: 'locations' };

/** Every doctor with the number of practice locations; a row opens their details. */
export function DoctorLocationsTable() {
  const navigate = useNavigate();
  const { canUpdate, canManage } = usePermission();
  const isManageable = canUpdate('LOCATIONS', ['DOCTORS']) || canManage('LOCATIONS', ['DOCTORS']);
  const actionLabel = isManageable ? 'Manage Locations' : 'View Locations';

  const resource = usePagedResource<DoctorSummaryWithLocations>(
    'doctors',
    'doctors',
    LOCATIONS_VIEW,
  );
  const stats = useMemo(() => locationStats(resource.server), [resource.server]);

  const openLocations = (d: DoctorSummaryWithLocations) => {
    // The row goes along, so the doctor's page need not load the doctor again.
    void navigate(`/locations/${d.id}`, { state: { doctor: d } });
  };

  const columns: Column<DoctorSummaryWithLocations>[] = [
    {
      id: 'name',
      header: 'Doctor',
      group: 'doctor',
      hideable: false,
      sort: (d) => d.name.toLowerCase(),
      exportAs: [
        { header: 'Doctor Name', value: (d) => doctorTitle(d.name) },
        { header: 'Doctor Code', value: (d) => d.doctor_code },
      ],
      cell: (d, openView) => (
        <PatientNameCell
          name={doctorTitle(d.name)}
          code={d.doctor_code}
          codeLabel="doctor code"
          avatarSrc={d.profile_image_url}
          onOpen={openView ?? (() => openLocations(d))}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'doctor',
      sort: (d) => [d.phone, d.email].find(Boolean) ?? '',
      exportAs: [
        { header: 'Phone Number', value: (d) => d.phone },
        { header: 'Email', value: (d) => d.email },
      ],
      cell: (d) => <PatientContactCell phone={d.phone} email={d.email} />,
    },
    {
      id: 'specialization',
      header: 'Specialization',
      group: 'doctor',
      sort: (d) => specializationOf(d).toLowerCase(),
      exportAs: [
        { header: 'Specialization', value: specializationOf },
        { header: 'Qualification', value: (d) => d.qualification },
      ],
      cell: (d) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>{specializationOf(d)}</div>
          <div className="ui-cell-sub">
            {d.qualification?.trim() ? (
              <DoctorQualificationTable qualification={d.qualification} maxVisible={2} />
            ) : (
              'No qualification'
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'hospital',
      header: 'Hospital & branch',
      group: 'work',
      hideBelow: 'lg',
      sort: (d) => (d.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (d) => d.hospital_name },
        { header: 'Branch', value: (d) => d.branch_name },
      ],
      cell: (d) => (
        <TwoLineCell
          main={d.hospital_name ?? 'Unknown'}
          sub={d.branch_name ?? 'No specific branch'}
        />
      ),
    },
    {
      id: 'locations',
      header: 'Registered locations',
      group: 'work',
      sort: locationCount,
      exportAs: [{ header: 'Registered Locations', value: locationCount }],
      // The drawer lists the locations themselves.
      viewAs: () => [],
      cell: (d) => <LocationCountBadge doctor={d} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'work',
      sort: (d) => (isActiveStatus(d.status) ? 0 : 1),
      exportAs: [
        { header: 'Status', value: (d) => (isActiveStatus(d.status) ? 'Active' : 'Inactive') },
      ],
      cell: (d) => <StatusDot active={isActiveStatus(d.status)} />,
    },
  ];

  return (
    <DataView
      moduleSlug="LOCATIONS"
      fallbackSlugs={['DOCTORS']}
      layout="workspace"
      accent="teal"
      columnGroups={COLUMN_GROUPS}
      summary={
        // Nothing to count when the list itself failed to load; the table shows the error.
        resource.error && !resource.syncedAt ? null : (
          <StatStrip label="Location summary" items={stats} loading={!resource.syncedAt} />
        )
      }
      title="Location Management"
      subtitle="Clinical practice locations and consultation chambers of registered doctors."
      icon={MapPin}
      noun="doctor"
      nounPlural="doctors"
      resource={resource}
      searchPlaceholder="Search doctor, code, contact…"
      facets={FACETS}
      columns={columns}
      nameOf={(d) => doctorTitle(d.name)}
      viewProfile={(d) => ({
        name: doctorTitle(d.name),
        sub: d.doctor_code,
        avatarSrc: d.profile_image_url,
        status: activeStatus(isActiveStatus(d.status)),
      })}
      viewExtra={(d) => <DoctorLocationsSection key={d.id} doctorId={d.id} />}
      view="drawer"
      rowOpensView
      viewOpenLabel={actionLabel}
      onRowClick={openLocations}
      minTableWidth={680}
      enableDesktopCardView
      desktopViewModePlacement="header"
      renderMobileCard={(d, h) => (
        <DoctorLocationsCard
          key={d.id}
          doctor={d}
          actionLabel={actionLabel}
          onView={h.onView}
          onOpen={() => openLocations(d)}
        />
      )}
      rowActions={(d) => (
        <button
          type="button"
          className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-semibold whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-50"
          onClick={(e) => {
            e.stopPropagation();
            openLocations(d);
          }}
          aria-label={`${actionLabel} of ${doctorTitle(d.name)}`}
        >
          <MapPin size={12} aria-hidden="true" />
          <span className="hidden sm:inline">{actionLabel}</span>
          <span className="sm:hidden">{isManageable ? 'Manage' : 'View'}</span>
        </button>
      )}
    />
  );
}
