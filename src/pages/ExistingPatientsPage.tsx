import { App, ConfigProvider } from 'antd';
import { BedDouble, CalendarDays, ClipboardList, History } from 'lucide-react';
import { useMemo, useState } from 'react';

import { type ExistingPatientListingItem, existingPatientsApi } from '../api/existingPatientsApi';
import { AddExistingPatientDrawer } from '../components/AddExistingPatientDrawer';
import { ExistingPatientDrawer } from '../components/ExistingPatientDrawer';
import {
  PatientAgeGenderCell,
  PatientBloodCell,
  PatientCard,
  PatientContactCell,
  PatientNameCell,
} from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, bloodFacet, genderFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import BedBookingModal from '../features/wards/components/BedBookingModal';
import { RowAction } from '../features/wards/components/WardUi';
import { useExistingPatients } from '../hooks/useExistingPatients';
import { ageFrom, formatDate, formatPatientDisplayName } from '../lib/format';
import { existingPatientStats } from './patientStats';

const FACETS: Facet<ExistingPatientListingItem>[] = [
  { ...genderFacet<ExistingPatientListingItem>(), quick: true },
  { ...bloodFacet<ExistingPatientListingItem>(), quick: true },
  { ...statusFacet<ExistingPatientListingItem>(), quick: true },
  addedFacet<ExistingPatientListingItem>(),
];

const COLUMN_GROUPS = [
  {
    id: 'patient',
    label: 'Patient details',
    description: 'Who the patient is and how to reach them.',
  },
  {
    id: 'visits',
    label: 'Visits & status',
    description: 'Previous visits and the state of the record.',
  },
];

/** Same teal as `.ui-theme-teal`, for the antd fields and buttons inside the drawers. */
const TEAL_THEME = {
  token: { colorPrimary: '#0f766e', colorInfo: '#0f766e', colorLink: '#0f766e' },
};

const visitCount = (p: ExistingPatientListingItem) => Number(p.total_previous_visits) || 0;
const visitLabel = (p: ExistingPatientListingItem) =>
  `${visitCount(p)} ${visitCount(p) === 1 ? 'Visit' : 'Visits'}`;

interface OpenRecord {
  id: string;
  mode: 'view' | 'edit';
  tab: 'basic' | 'visits';
}

export default function ExistingPatientsPage() {
  const { canCreate, canUpdate, canDelete } = usePermission();
  const resource = useExistingPatients();
  const [isAddOpen, setIsAddOpen] = useState(false);
  // Kept while the drawer closes; `isRecordOpen` is what shows it.
  const [record, setRecord] = useState<OpenRecord | null>(null);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const { message } = App.useApp();
  // Bed Booking, as in All Patients: the Admission wizard, with this patient chosen.
  const [bookingFor, setBookingFor] = useState<ExistingPatientListingItem | null>(null);
  const mayBookBed = canCreate('BED_BOOKINGS');

  const stats = useMemo(
    () => existingPatientStats(resource.items, new Date(resource.syncedAt ?? 0)),
    [resource.items, resource.syncedAt],
  );

  const openRecord = (
    p: ExistingPatientListingItem,
    mode: OpenRecord['mode'] = 'view',
    tab: OpenRecord['tab'] = 'basic',
  ) => {
    setRecord({ id: p.id, mode, tab });
    setIsRecordOpen(true);
  };

  const refreshList = () => {
    void resource.refresh();
  };

  const columns: Column<ExistingPatientListingItem>[] = [
    {
      id: 'name',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (p) => p.name.toLowerCase(),
      exportAs: [
        { header: 'Patient Name', value: (p) => p.name },
        { header: 'Patient Code', value: (p) => p.patient_id },
      ],
      cell: (p) => (
        <PatientNameCell name={p.name} code={p.patient_id} onOpen={() => openRecord(p)} />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'patient',
      sort: (p) => [p.phone, p.email].find(Boolean) ?? '',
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
      hideBelow: 'lg',
      sort: (p) => ageFrom(p.date_of_birth) ?? -1,
      cell: (p) => <PatientAgeGenderCell dateOfBirth={p.date_of_birth} gender={p.gender} />,
    },
    {
      id: 'blood',
      header: 'Blood',
      group: 'patient',
      hideBelow: 'lg',
      sort: (p) => p.blood_group ?? '',
      exportValue: (p) => p.blood_group,
      cell: (p) => <PatientBloodCell bloodGroup={p.blood_group} />,
    },
    {
      id: 'visits',
      header: 'Previous visits',
      group: 'visits',
      sort: visitCount,
      exportValue: visitCount,
      cell: (p) => (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-blue-700">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
          {visitLabel(p)}
        </span>
      ),
    },
    {
      id: 'last_visit_date',
      header: 'Last visit date',
      group: 'visits',
      sort: (p) => p.last_visit_date ?? '',
      cell: (p) =>
        p.last_visit_date ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-slate-700">
            <CalendarDays size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
            {formatDate(p.last_visit_date)}
          </span>
        ) : (
          <span className="ui-muted text-xs">No visits yet</span>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'visits',
      sort: (p) => p.status,
      cell: (p) => <StatusDot active={p.status === 'ACTIVE'} />,
    },
  ];

  return (
    <>
      {/* No moduleSlug: the saved column choices would be shared with All Patients. */}
      <DataView
        canCreate={canCreate('PATIENTS', ['PRESCRIPTIONS'])}
        canUpdate={canUpdate('PATIENTS', ['PRESCRIPTIONS'])}
        canDelete={canDelete('PATIENTS')}
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Existing patient summary"
              items={stats}
              loading={!resource.syncedAt}
            />
          )
        }
        title="Existing Patients"
        subtitle="Previous visits, medical history and documents of existing hospital patients."
        icon={ClipboardList}
        noun="existing patient"
        nounPlural="existing patients"
        resource={resource}
        searchPlaceholder="Search name, phone, doctor…"
        searchFields={(p) => [p.name, p.patient_id, p.phone, p.email]}
        onSearchChange={resource.setSearch}
        searchMatchIds={resource.searchMatchIds}
        facets={FACETS}
        dateOf={(p) => p.created_at}
        dateLabel="Registered"
        columns={columns}
        createLabel="Add Existing Patient"
        onCreate={() => setIsAddOpen(true)}
        onEdit={(p) => openRecord(p, 'edit')}
        onDelete={(p) => existingPatientsApi.delete(p.id)}
        nameOf={(p) => formatPatientDisplayName(p.name, p.patient_id)}
        {...(mayBookBed
          ? {
              keepDefaultActions: true,
              rowActions: (p: ExistingPatientListingItem) =>
                // Only active patients can be admitted.
                p.status === 'ACTIVE' ? (
                  <RowAction
                    label={`Book bed for ${p.name}`}
                    title="Book Bed"
                    icon={BedDouble}
                    tone="green"
                    onClick={() => setBookingFor(p)}
                  />
                ) : null,
            }
          : {})}
        onRowClick={(p) => openRecord(p)}
        activeId={isRecordOpen && record ? record.id : null}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(p, helpers) => (
          <PatientCard
            key={p.id}
            patient={p}
            code={p.patient_id}
            detail={{
              label: 'Previous visits',
              value: visitLabel(p),
              sub: p.last_visit_date ? `Last ${formatDate(p.last_visit_date)}` : 'No visits yet',
            }}
            link={{
              label: 'Visits',
              title: 'View previous visits',
              icon: History,
              onClick: () => openRecord(p, 'view', 'visits'),
            }}
            onOpen={() => openRecord(p)}
            onEdit={helpers.isUpdateAllowed ? () => openRecord(p, 'edit') : undefined}
            onDelete={helpers.isDeleteAllowed ? helpers.onDelete : undefined}
          />
        )}
      />

      {bookingFor && (
        <BedBookingModal
          booking={null}
          patient={{
            id: bookingFor.id,
            name: bookingFor.name,
            hospitalId: bookingFor.hospital_id ?? '',
            branchId: bookingFor.branch_id ?? null,
          }}
          onClose={() => setBookingFor(null)}
          onSaved={(text) => {
            void message.success(`${text}: ${bookingFor.name}`);
            setBookingFor(null);
          }}
        />
      )}

      <ConfigProvider theme={TEAL_THEME}>
        <AddExistingPatientDrawer
          open={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          onSuccess={refreshList}
        />
        <ExistingPatientDrawer
          patientId={record?.id ?? null}
          open={isRecordOpen}
          mode={record?.mode ?? 'view'}
          initialTab={record?.tab ?? 'basic'}
          onClose={() => setIsRecordOpen(false)}
          onRefreshList={refreshList}
        />
      </ConfigProvider>
    </>
  );
}
