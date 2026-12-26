import { ChevronRight, Eye, History } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';

import {
  PatientAgeGenderCell,
  PatientBloodCell,
  PatientCard,
  PatientContactCell,
  PatientNameCell,
} from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { genderFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { patientTimelinesApi } from '../features/timelines/services/patientTimelinesApi';
import type { AdminPatientListItem } from '../features/timelines/types/patientTimelines';
import { useCountedServerResource } from '../hooks/useCountedServerResource';
import type { ServerListQuery, ServerPage } from '../hooks/useServerResource';
import {
  formatDate,
  formatExportDate,
  formatPatientAge,
  formatPatientDisplayName,
  tenure,
  timeAgo,
} from '../lib/format';
import { loadTimelineCounts, timelineFacetCounts, timelineStats } from './timelineStats';

const FACETS: Facet<AdminPatientListItem>[] = [
  { ...genderFacet<AdminPatientListItem>(), quick: true },
  { ...statusFacet<AdminPatientListItem>(), quick: true },
];

const COLUMN_GROUPS = [
  {
    id: 'patient',
    label: 'Patient details',
    description: 'Who the patient is and how to reach them.',
  },
  {
    id: 'care',
    label: 'Hospital & status',
    description: 'Where and when they were registered.',
  },
];

const codeOf = (p: AdminPatientListItem): string | null =>
  [p.patient_code, p.patient_id].find(Boolean) ?? null;

const isActive = (p: AdminPatientListItem): boolean => p.status.toUpperCase() === 'ACTIVE';

/** timeAgo turns into the plain date after a week, which the cell already shows. */
const registeredAgo = (createdAt: string): string => {
  const ago = timeAgo(createdAt);
  return ago === formatDate(createdAt) ? `${tenure(createdAt, 'Less than a month')} ago` : ago;
};

async function fetchPatientPage(q: ServerListQuery): Promise<ServerPage<AdminPatientListItem>> {
  const res = await patientTimelinesApi.getPatients({
    page: q.page,
    limit: q.perPage,
    ...(q.search ? { search: q.search } : {}),
    ...(q.filters.gender ? { gender: q.filters.gender } : {}),
    ...(q.filters.status ? { status: q.filters.status } : {}),
    ...(q.from ? { registeredFrom: q.from } : {}),
    ...(q.to ? { registeredTo: q.to } : {}),
  });
  const total = res.pagination.totalCount;
  return { items: res.data, total, overall: total };
}

export default function PatientTimelinesPage() {
  const navigate = useNavigate();
  const { canView } = usePermission();
  const canReadTimelines = canView('PATIENT_TIMELINES', ['PATIENTS']);
  const { resource, counts } = useCountedServerResource(
    fetchPatientPage,
    'registered patients',
    loadTimelineCounts,
    timelineFacetCounts,
  );
  const stats = useMemo(() => timelineStats(counts), [counts]);

  const openTimeline = (p: AdminPatientListItem) => {
    void navigate(`/patient-timelines/${p.id}`);
  };

  // The API returns the newest patients first and cannot sort, so no column offers sorting.
  const columns: Column<AdminPatientListItem>[] = [
    {
      id: 'name',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      exportAs: [
        { header: 'Patient Name', value: (p) => p.name },
        { header: 'Patient Code', value: codeOf },
      ],
      cell: (p) => (
        <PatientNameCell
          name={p.name}
          code={codeOf(p)}
          avatarSrc={p.profile_image_url}
          onOpen={() => openTimeline(p)}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'patient',
      exportAs: [
        { header: 'Mobile Number', value: (p) => p.phone },
        { header: 'Email', value: (p) => p.email },
      ],
      cell: (p) => <PatientContactCell phone={p.phone} email={p.email} />,
    },
    {
      id: 'profile',
      header: 'Age & gender',
      group: 'patient',
      exportAs: [
        { header: 'Age', value: (p) => formatPatientAge(p.date_of_birth) },
        { header: 'DOB', value: (p) => formatExportDate(p.date_of_birth) },
        { header: 'Gender', value: (p) => p.gender },
      ],
      cell: (p) => <PatientAgeGenderCell dateOfBirth={p.date_of_birth} gender={p.gender} />,
    },
    {
      id: 'blood',
      header: 'Blood',
      group: 'patient',
      hideBelow: 'xl',
      exportAs: [{ header: 'Blood Group', value: (p) => p.blood_group }],
      cell: (p) => <PatientBloodCell bloodGroup={p.blood_group} />,
    },
    {
      id: 'hospital',
      header: 'Hospital & branch',
      group: 'care',
      hideBelow: 'lg',
      exportAs: [
        { header: 'Hospital', value: (p) => p.hospital_name },
        { header: 'Branch', value: (p) => p.branch_name },
      ],
      cell: (p) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {p.hospital_name ?? 'Unknown'}
          </div>
          <div className="ui-cell-sub">{p.branch_name ?? 'No specific branch'}</div>
        </div>
      ),
    },
    {
      id: 'registered',
      header: 'Registered',
      group: 'care',
      exportAs: [{ header: 'Registered Date', value: (p) => formatExportDate(p.created_at) }],
      cell: (p) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>{formatDate(p.created_at)}</div>
          <div className="ui-cell-sub">{registeredAgo(p.created_at)}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'care',
      cell: (p) => <StatusDot active={isActive(p)} />,
    },
  ];

  return (
    <DataView
      moduleSlug="PATIENT_TIMELINES"
      fallbackSlugs={['PATIENTS']}
      layout="workspace"
      accent="teal"
      columnGroups={COLUMN_GROUPS}
      summary={
        // Nothing to count when the list itself failed to load; the table shows the error.
        resource.error && !resource.syncedAt ? null : (
          <StatStrip label="Patient timeline summary" items={stats} loading={!counts} />
        )
      }
      title="Patient Timelines"
      subtitle="Complete medical history, consultations, prescriptions, and lab investigations of registered patients."
      icon={History}
      noun="patient"
      nounPlural="patients"
      resource={resource}
      searchPlaceholder="Search name, code, phone…"
      searchFields={(p) => [p.name, p.patient_code, p.phone, p.email]}
      facets={FACETS}
      dateOf={(p) => p.created_at}
      dateLabel="Registered"
      columns={columns}
      nameOf={(p) => formatPatientDisplayName(p.name, codeOf(p))}
      viewProfile={(p) => ({
        name: p.name,
        sub: codeOf(p),
        avatarSrc: p.profile_image_url,
        status: activeStatus(isActive(p)),
      })}
      view="own"
      viewOpenLabel="Open timeline"
      onRowClick={openTimeline}
      minTableWidth={720}
      enableDesktopCardView
      desktopViewModePlacement="header"
      renderMobileCard={(p, h) => (
        <PatientCard
          key={p.id}
          patient={{ ...p, status: p.status.toUpperCase() }}
          code={codeOf(p)}
          avatarSrc={p.profile_image_url}
          detail={{
            label: 'Hospital & branch',
            value: p.hospital_name ?? 'Unknown',
            sub: p.branch_name ?? 'No specific branch',
          }}
          link={{
            label: 'View Timeline',
            title: 'View clinical timeline',
            icon: History,
            onClick: () => openTimeline(p),
          }}
          onOpen={() => openTimeline(p)}
          onView={h.onView}
        />
      )}
      {...(canReadTimelines
        ? {
            rowActions: (p: AdminPatientListItem) => (
              <button
                type="button"
                className="ui-tap inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-semibold whitespace-nowrap text-blue-700 transition-colors hover:bg-blue-50"
                onClick={(e) => {
                  e.stopPropagation();
                  openTimeline(p);
                }}
                title="View clinical timeline"
                aria-label={`View timeline for ${p.name}`}
              >
                <Eye size={13} aria-hidden="true" />
                <span className="hidden sm:inline">View Timeline</span>
                <span className="sm:hidden">View</span>
                <ChevronRight size={13} aria-hidden="true" />
              </button>
            ),
          }
        : {})}
    />
  );
}
