import { App } from 'antd';
import { BedDouble, HeartPulse, History, Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  PatientAgeGenderCell,
  PatientBloodCell,
  PatientCard,
  PatientContactCell,
  PatientNameCell,
} from '../components/PatientListParts';
import { type Patient } from '../components/PatientModal';
import PatientSettingsDrawer from '../components/PatientSettingsDrawer';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, bloodFacet, genderFacet, statusFacet } from '../components/ui/facets';
import { headerButtonClass } from '../components/ui/PageHeader';
import { ActivityCell, StatusDot } from '../components/ui/primitives';
import { activeStatus } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import BedBookingModal from '../features/wards/components/BedBookingModal';
import { RowAction } from '../features/wards/components/WardUi';
import { useResource } from '../hooks/useResource';
import { ageFrom, formatPatientDisplayName, timeAgo } from '../lib/format';
import api from '../utils/api';
import { patientStats } from './patientStats';

function patientCode(p: Patient): string | null {
  return [p.patient_code, p.patient_id].find(Boolean) ?? null;
}

const FACETS: Facet<Patient>[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
    value: (p) => p.hospital_name || 'Unknown hospital',
  },
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    value: (p) => p.branch_name || 'No specific branch',
    inPanel: false,
  },
  { ...genderFacet<Patient>(), quick: true },
  bloodFacet<Patient>(),
  { ...statusFacet<Patient>(), quick: true },
  addedFacet<Patient>(),
];

const COLUMN_GROUPS = [
  { id: 'patient', label: 'Patient details', description: 'Who the patient is and how to reach them.' },
  { id: 'care', label: 'Hospital & status', description: 'Where they are registered and recent changes.' },
  { id: 'email', label: 'Onboarding email', description: 'Whether the welcome email went out.' },
];

export default function Patients() {
  const navigate = useNavigate();
  const { canCreate, canUpdate, canManage } = usePermission();
  const isPatientManageable = canManage('PATIENTS');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { message } = App.useApp();
  // Bed Booking from the Patients module: the Admission wizard, with this patient chosen.
  const [bookingFor, setBookingFor] = useState<Patient | null>(null);
  const mayBookBed = canCreate('BED_BOOKINGS');
  const resource = useResource<Patient>('patients', 'patients');
  const onboardingStatus = useOnboardingEmailStatus('patients', resource.syncedAt);
  const { statusOf } = onboardingStatus;
  const stats = useMemo(
    () =>
      patientStats(
        resource.items,
        (id) => statusOf(id)?.status,
        new Date(resource.syncedAt ?? 0),
      ),
    [resource.items, resource.syncedAt, statusOf],
  );

  const openDetails = (patient: Patient) => {
    navigate(`/patients/${patient.id}`);
  };

  const openEditor = (patient: Patient | null) => {
    if (patient ? !canUpdate('PATIENTS') : !canCreate('PATIENTS')) return;
    if (patient) {
      navigate(`/patients/${patient.id}/edit`);
    } else {
      navigate('/patients/new');
    }
  };

  const columns: Column<Patient>[] = [
    {
      id: 'name',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (p) => p.name.toLowerCase(),
      exportAs: [
        { header: 'Patient Name', value: (p) => p.name },
        { header: 'Patient Code', value: patientCode },
      ],
      cell: (p) => (
        <PatientNameCell
          name={p.name}
          code={patientCode(p)}
          avatarSrc={p.profile_image_url}
          onOpen={() => openDetails(p)}
        />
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
      id: 'hospital',
      header: 'Hospital & branch',
      group: 'care',
      sort: (p) => (p.hospital_name ?? '').toLowerCase(),
      cell: (p) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {p.hospital_name || 'Unknown'}
          </div>
          <div className="ui-cell-sub">{p.branch_name || 'No specific branch'}</div>
        </div>
      ),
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
      cell: (p) => <PatientBloodCell bloodGroup={p.blood_group} />,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'care',
      sort: (p) => p.status,
      cell: (p) => <StatusDot active={p.status === 'ACTIVE'} />,
    },
    ...onboardingEmailColumns<Patient>(onboardingStatus, {
      canSend: canUpdate('PATIENTS'),
      nameOf: (p) => formatPatientDisplayName(p.name, p.patient_id),
    }).map((c) => ({ ...c, group: 'email' })),
    {
      id: 'activity',
      header: 'Last activity',
      group: 'care',
      hideBelow: 'xl',
      sort: (p) => new Date(p.updated_at || p.created_at).getTime(),
      cell: (p) =>
        p.updated_at && p.updated_at !== p.created_at ? (
          <ActivityCell label="Record updated" when={timeAgo(p.updated_at)} />
        ) : (
          <ActivityCell label="Patient registered" when={timeAgo(p.created_at)} />
        ),
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="PATIENTS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Patient summary"
              items={stats}
              loading={!resource.syncedAt || !onboardingStatus.loaded}
            />
          )
        }
        title="All Patients"
        subtitle="Patient records and hospital assignments."
        icon={HeartPulse}
        noun="patient"
        nounPlural="patients"
        resource={resource}
        searchPlaceholder="Search name, phone, email…"
        searchFields={(p) => [
          p.patient_code,
          p.patient_id,
          p.legacy_patient_code,
          p.name,
          p.email,
          p.phone,
          p.hospital_name,
          p.branch_name,
          p.address_line_1,
          p.city,
          p.state,
          p.pincode,
          p.address,
        ]}
        facets={FACETS}
        dateOf={(p) => p.created_at}
        dateLabel="Registered"
        columns={columns}
        createLabel="New patient"
        extraActions={
          <>
            <SendAllPendingEmailsButton
              onFinished={onboardingStatus.refresh}
              labelClassName="hidden xl:inline"
            />
            {isPatientManageable ? (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => setIsSettingsOpen(true)}
                title="Configure Patient Code generation"
                aria-label="Patient Settings"
              >
                <Settings size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden xl:inline">Patient Settings</span>
              </button>
            ) : null}
          </>
        }
        onCreate={() => openEditor(null)}
        onEdit={(p) => openEditor(p)}
        onDelete={(p) => api.delete(`patients/${p.id}`)}
        nameOf={(p) => formatPatientDisplayName(p.name, p.patient_id)}
        viewProfile={(p) => ({
          name: p.name,
          sub: patientCode(p),
          avatarSrc: p.profile_image_url,
          status: activeStatus(p.status === 'ACTIVE'),
        })}
        view="drawer"
        viewOpenLabel="Open full profile"
        {...(mayBookBed
          ? {
              keepDefaultActions: true,
              rowActions: (p: Patient) =>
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
        onRowClick={openDetails}
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(p, helpers) => (
          <PatientCard
            key={p.id}
            patient={p}
            code={patientCode(p)}
            avatarSrc={p.profile_image_url}
            detail={{
              label: 'Hospital & branch',
              value: p.hospital_name || 'Unknown',
              sub: p.branch_name || 'No specific branch',
            }}
            link={{
              label: 'Timeline',
              title: 'View Patient Timeline',
              icon: History,
              onClick: () => navigate(`/patient-timelines/${p.id}`),
            }}
            onOpen={() => openDetails(p)}
            onEdit={helpers.isUpdateAllowed ? () => openEditor(p) : undefined}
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
            branchId: bookingFor.branch_id,
          }}
          onClose={() => setBookingFor(null)}
          onSaved={(text) => {
            void message.success(`${text}: ${bookingFor.name}`);
            setBookingFor(null);
          }}
        />
      )}

      <PatientSettingsDrawer
        className="ui-theme-teal"
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSettingsSaved={() => void resource.refresh()}
      />
    </>
  );
}
