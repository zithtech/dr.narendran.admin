import { App } from 'antd';
import { CalendarClock, Clock, Settings, Stethoscope } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import DoctorAvailabilityModal from '../components/DoctorAvailabilityModal';
import { DoctorCard, experienceLabel } from '../components/DoctorCard';
import DoctorDrawer from '../components/DoctorDrawer';
import DoctorModal, { type Doctor } from '../components/DoctorModal';
import { DoctorQualificationTable } from '../components/DoctorQualificationBadge';
import DoctorSettingsDrawer from '../components/DoctorSettingsDrawer';
import { PatientContactCell, PatientNameCell } from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { Drawer } from '../components/ui/Drawer';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { headerButtonClass } from '../components/ui/PageHeader';
import { ActivityCell, StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import type { OnboardingStatusItem } from '../features/onboarding/onboardingEmailApi';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import { deleteWithView, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { timeAgo } from '../lib/format';
import { ErrorBoundary } from '../shared/components/ErrorBoundary';
import api from '../utils/api';
import { doctorStats } from './doctorStats';

const FACETS: Facet<Doctor>[] = [
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    quick: true,
    value: (d) => d.specialization?.trim() || 'General',
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
    value: (d) => d.hospital_name || 'Unknown hospital',
  },
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    value: (d) => d.branch_name || 'No specific branch',
    inPanel: false,
  },
  {
    id: 'account',
    label: 'App login',
    allLabel: 'Any login state',
    value: (d) => (d.user_account_id ? 'linked' : 'unlinked'),
    optionLabel: (v) => (v === 'linked' ? 'Account linked' : 'No account'),
    order: ['linked', 'unlinked'],
  },
  { ...statusFacet<Doctor>(), quick: true },
  addedFacet<Doctor>(),
];

const COLUMN_GROUPS = [
  { id: 'doctor', label: 'Doctor details', description: 'Who the doctor is and how to reach them.' },
  { id: 'work', label: 'Hospital & status', description: 'Where they work and recent changes.' },
  { id: 'email', label: 'Onboarding email', description: 'Whether the welcome email went out.' },
];

/** Some records carry the photo in camelCase. */
const photoOf = (d: Doctor & { profileImageUrl?: string | null }): string | null =>
  [d.profile_image_url, d.profileImageUrl].find(Boolean) ?? null;

export default function Doctors() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const resource = usePagedResource<Doctor>('doctors', 'doctors');
  const onboardingStatus = useOnboardingEmailStatus('doctors', resource.server.refreshes);

  // An edit answers with the table's row and that row's email status: no reloads after it.
  const saveUpdate = async (id: string, body: Record<string, unknown>) => {
    const response = await saveWithView(resource, id, (view) =>
      api.put<{ list?: unknown; onboarding?: OnboardingStatusItem }>(
        `doctors/${id}`,
        body,
        view ? { params: view } : undefined,
      ),
    );
    // Without a list in the answer the table reloads, and the statuses with it.
    if (response.data.onboarding) onboardingStatus.put(response.data.onboarding);
    else if (response.data.list) onboardingStatus.refresh();
    return response;
  };

  // A delete answers with the page as it is now; the deleted row's status is just forgotten.
  const deleteDoctor = async (d: Doctor) => {
    const result = await deleteWithView(
      resource,
      (view) => api.delete(`doctors/${d.id}`, view ? { params: view } : undefined),
      { countsAsReload: false },
    );
    if (result.listUpdated) onboardingStatus.drop(d.id);
    return result;
  };
  const { counts: emailCounts } = onboardingStatus;
  const stats = useMemo(
    () =>
      doctorStats(resource.server, emailCounts, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt, emailCounts],
  );
  const { message } = App.useApp();
  const { canView, canCreate, canUpdate, canManage } = usePermission();
  const isDoctorManageable = canManage('DOCTORS');
  const canOpenSchedule = canUpdate('AVAILABILITY') || canView('AVAILABILITY');

  const [isDoctorModalOpen, setIsDoctorModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [preselectedUserAccountId, setPreselectedUserAccountId] = useState<string>('');

  const openCreateParam = searchParams.get('openCreate') === '1';
  const linkedUserIdParam = searchParams.get('linkedUserId') || '';

  useEffect(() => {
    if ((openCreateParam || linkedUserIdParam) && canCreate('DOCTORS')) {
      setEditingDoctor(null);
      setPreselectedUserAccountId(linkedUserIdParam);
      setIsDoctorModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [openCreateParam, linkedUserIdParam, canCreate, setSearchParams]);
  const [isAvailabilityModalOpen, setIsAvailabilityModalOpen] = useState(false);
  const [availabilityDoctor, setAvailabilityDoctor] = useState<Doctor | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [scheduleVersion, setScheduleVersion] = useState(0);

  // Looked up from the live list so the drawer reflects edits and closes on delete.
  const viewingDoctor = viewingId
    ? (resource.items.find((d) => String(d.id) === String(viewingId)) ?? selectedDoctor)
    : null;
  const openDetails = (doctor: Doctor) => {
    setSelectedDoctor(doctor);
    setViewingId(doctor.id);
  };

  const openEditor = (doctor: Doctor | null) => {
    if (doctor ? !canUpdate('DOCTORS') : !canCreate('DOCTORS')) return;
    // Closed first, or it would show again behind the form when that closes.
    setViewingId(null);
    setSelectedDoctor(null);
    setEditingDoctor(doctor);
    setIsDoctorModalOpen(true);
  };

  const openAvailability = (doctor: Doctor) => {
    if (!canOpenSchedule) {
      void message.warning('You do not have permission to view or manage doctor schedules.');
      return;
    }
    setAvailabilityDoctor(doctor);
    setIsAvailabilityModalOpen(true);
  };

  const columns: Column<Doctor>[] = [
    {
      id: 'name',
      header: 'Doctor',
      group: 'doctor',
      hideable: false,
      sort: (d) => d.name.toLowerCase(),
      exportAs: [
        { header: 'Doctor Name', value: (d) => d.name },
        { header: 'Doctor Code', value: (d) => d.doctor_code },
      ],
      cell: (d) => (
        <PatientNameCell
          name={d.name}
          code={d.doctor_code}
          codeLabel="doctor code"
          avatarSrc={photoOf(d)}
          onOpen={() => openDetails(d)}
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
      sort: (d) => (d.specialization ?? '').toLowerCase(),
      exportAs: [
        { header: 'Specialization', value: (d) => d.specialization || 'General' },
        { header: 'Qualification', value: (d) => d.qualification },
      ],
      cell: (d) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {d.specialization || 'General'}
          </div>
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
      sort: (d) => (d.hospital_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Hospital', value: (d) => d.hospital_name },
        { header: 'Branch', value: (d) => d.branch_name || 'No specific branch' },
      ],
      cell: (d) => (
        <div className="max-w-56 min-w-0">
          <div
            className="truncate"
            style={{ fontWeight: 500, color: 'var(--ui-text)' }}
            title={d.hospital_name || 'Unknown'}
          >
            {d.hospital_name || 'Unknown'}
          </div>
          <div className="ui-cell-sub truncate" title={d.branch_name || 'No specific branch'}>
            {d.branch_name || 'No specific branch'}
          </div>
        </div>
      ),
    },
    {
      id: 'experience',
      header: 'Experience',
      group: 'doctor',
      hideBelow: 'lg',
      sort: (d) => d.years_of_experience ?? -1,
      cell: (d) =>
        experienceLabel(d.years_of_experience) ?? <span className="ui-muted">—</span>,
    },
    {
      id: 'status',
      header: 'Status',
      group: 'work',
      sort: (d) => d.status,
      cell: (d) => <StatusDot active={d.status === 'ACTIVE'} />,
    },
    ...onboardingEmailColumns<Doctor>(onboardingStatus, {
      canSend: canUpdate('DOCTORS'),
      nameOf: (d) => d.name,
    }).map((c) => ({ ...c, group: 'email' })),
    {
      id: 'activity',
      header: 'Last activity',
      group: 'work',
      hideBelow: 'xl',
      sort: (d) => new Date(d.updated_at || d.created_at).getTime(),
      cell: (d) =>
        d.updated_at && d.updated_at !== d.created_at ? (
          <ActivityCell label="Profile updated" when={timeAgo(d.updated_at)} />
        ) : (
          <ActivityCell label="Doctor added" when={timeAgo(d.created_at)} />
        ),
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="DOCTORS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="Doctor summary"
              items={stats}
              loading={!resource.syncedAt || !onboardingStatus.loaded}
            />
          )
        }
        title="Doctors"
        subtitle="Doctors, specializations and weekly schedules."
        icon={Stethoscope}
        noun="doctor"
        nounPlural="doctors"
        resource={resource}
        searchPlaceholder="Search name, code, hospital…"
        facets={FACETS}
        dateOf={(d) => d.created_at}
        columns={columns}
        createLabel="New doctor"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteDoctor}
        nameOf={(d) => d.name}
        onRowClick={openDetails}
        activeId={viewingId}
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(d, helpers) => (
          <DoctorCard
            key={d.id}
            doctor={{ ...d, profile_image_url: photoOf(d) }}
            onOpen={() => openDetails(d)}
            onSchedule={() => openAvailability(d)}
            onSlots={
              canView('AVAILABILITY')
                ? () => void navigate(`/availability?doctorId=${d.id}`)
                : undefined
            }
            onEdit={helpers.isUpdateAllowed ? () => openEditor(d) : undefined}
            onDelete={helpers.isDeleteAllowed ? helpers.onDelete : undefined}
          />
        )}
        extraActions={
          <>
            <SendAllPendingEmailsButton
              onFinished={onboardingStatus.refresh}
              labelClassName="hidden xl:inline"
            />
            {isDoctorManageable ? (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => setIsSettingsOpen(true)}
                title="Configure Doctor Code generation"
                aria-label="Doctor Settings"
              >
                <Settings size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden xl:inline">Doctor Settings</span>
              </button>
            ) : null}
            {canView('AVAILABILITY') ? (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => void navigate('/availability')}
                title="Manage Doctor Availability & Appointment Slots"
                aria-label="Availability & Slots"
              >
                <CalendarClock size={13} className="text-slate-500" aria-hidden="true" />
                <span className="hidden xl:inline">Availability &amp; Slots</span>
              </button>
            ) : null}
          </>
        }
        keepDefaultActions
        rowActions={(d) => (
          <div className="inline-flex items-center gap-1.5">
            {canOpenSchedule && (
              <button
                type="button"
                className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  openAvailability(d);
                }}
                title="Schedule"
                aria-label={`Schedule ${d.name}`}
              >
                <CalendarClock size={13} />
              </button>
            )}
            {canView('AVAILABILITY') && (
              <button
                type="button"
                className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  void navigate(`/availability?doctorId=${d.id}`);
                }}
                title="Availability & Slots"
                aria-label={`Slots for ${d.name}`}
              >
                <Clock size={13} />
              </button>
            )}
          </div>
        )}
      />

      <DoctorModal
        isOpen={isDoctorModalOpen}
        onClose={() => {
          setIsDoctorModalOpen(false);
          setPreselectedUserAccountId('');
        }}
        doctor={editingDoctor}
        initialUserAccountId={editingDoctor ? undefined : preselectedUserAccountId || undefined}
        saveUpdate={saveUpdate}
        onSave={() => {
          setIsDoctorModalOpen(false);
          setPreselectedUserAccountId('');
          void message.success(editingDoctor ? 'Doctor updated' : 'Doctor created');
          // The edit's answer already updated the row (see saveUpdate); a new doctor has to be
          // placed in the list's order.
          if (!editingDoctor) void resource.refresh();
        }}
      />

      <DoctorAvailabilityModal
        isOpen={isAvailabilityModalOpen}
        onClose={() => {
          setIsAvailabilityModalOpen(false);
          setScheduleVersion((v) => v + 1);
        }}
        doctor={availabilityDoctor}
      />

      <ErrorBoundary
        fallback={(error, reset) => (
          <Drawer
            open={Boolean(viewingDoctor)}
            onClose={() => {
              setViewingId(null);
              setSelectedDoctor(null);
            }}
            label="Doctor Profile Error"
          >
            <div style={{ padding: 24, textAlign: 'center' }}>
              <h3 style={{ color: '#ef4444', fontWeight: 700, marginBottom: 8 }}>
                Failed to render doctor profile
              </h3>
              <p style={{ color: '#64748b', fontSize: 13, marginBottom: 16 }}>
                {error?.message || 'An unexpected error occurred while loading this doctor profile.'}
              </p>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={reset}
              >
                Try Again
              </button>
            </div>
          </Drawer>
        )}
      >
        <DoctorDrawer
          doctor={viewingDoctor}
          onClose={() => {
            setViewingId(null);
            setSelectedDoctor(null);
          }}
          onEdit={openEditor}
          onSchedule={openAvailability}
          scheduleVersion={scheduleVersion}
        />
      </ErrorBoundary>

      <DoctorSettingsDrawer
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSettingsSaved={() => void resource.refresh()}
      />
    </>
  );
}
