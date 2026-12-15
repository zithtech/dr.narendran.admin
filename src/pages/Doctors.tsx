import { App } from 'antd';
import {
  Building2,
  CalendarClock,
  Clock,
  Eye,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Settings,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import DoctorAvailabilityModal from '../components/DoctorAvailabilityModal';
import DoctorDrawer from '../components/DoctorDrawer';
import DoctorModal, { type Doctor } from '../components/DoctorModal';
import DoctorSettingsDrawer from '../components/DoctorSettingsDrawer';
import { DoctorQualificationTable } from '../components/DoctorQualificationBadge';
import { type Column, DataView, type Facet, PrimaryCell } from '../components/ui/DataView';
import { Drawer } from '../components/ui/Drawer';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { headerButtonClass } from '../components/ui/PageHeader';
import { ActivityCell, Badge, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import { useResource } from '../hooks/useResource';
import { timeAgo } from '../lib/format';
import { ErrorBoundary } from '../shared/components/ErrorBoundary';
import api from '../utils/api';
import { resolveImageUrl } from '../utils/doctorAvatar';

const FACETS: Facet<Doctor>[] = [
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    value: (d) => d.specialization?.trim() || 'General',
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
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
  statusFacet<Doctor>(),
  addedFacet<Doctor>(),
];

export default function Doctors() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const resource = useResource<Doctor>('doctors', 'doctors');
  const onboardingStatus = useOnboardingEmailStatus('doctors', resource.syncedAt);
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
      id: 'doctor_code',
      header: 'Doctor Code',
      sort: (d) => (d.doctor_code || '').toLowerCase(),
      cell: (d) => (
        <span
          className="font-mono text-xs font-bold text-blue-700 bg-blue-50/80 px-2.5 py-1 rounded-md border border-blue-200/70 inline-block cursor-pointer hover:bg-blue-100 transition-colors"
          onClick={() => openDetails(d)}
          title={`View details for ${d.doctor_code || d.name}`}
        >
          {d.doctor_code || '—'}
        </span>
      ),
    },
    {
      id: 'name',
      header: 'Doctor Name',
      sort: (d) => d.name.toLowerCase(),
      cell: (d) => (
        <PrimaryCell
          name={d.name}
          sub={
            <DoctorQualificationTable
              qualification={d.qualification}
              maxVisible={2}
              contact={d.email || d.phone}
            />
          }
          avatarSrc={d.profile_image_url || (d as any).profileImageUrl}
          onOpen={() => openDetails(d)}
        />
      ),
    },
    {
      id: 'specialization',
      header: 'Specialization',
      sort: (d) => (d.specialization ?? '').toLowerCase(),
      cell: (d) => <Badge tone="green">{d.specialization || 'General'}</Badge>,
    },
    {
      id: 'hospital',
      header: 'Hospital & branch',
      sort: (d) => (d.hospital_name ?? '').toLowerCase(),
      cell: (d) => (
        <div className="max-w-[9rem] xl:max-w-[14rem] min-w-0">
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
      id: 'email',
      header: 'Email',
      sort: (d) => (d.email || '').toLowerCase(),
      cell: (d) =>
        d.email ? (
          <span className="text-xs text-slate-700 font-medium truncate block max-w-[170px]" title={d.email}>
            {d.email}
          </span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'phone',
      header: 'Phone Number',
      hideBelow: 'xl',
      sort: (d) => (d.phone || '').toLowerCase(),
      cell: (d) =>
        d.phone ? (
          <span className="text-xs text-slate-700 font-medium font-mono">
            {d.phone}
          </span>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'experience',
      header: 'Experience',
      hideBelow: 'xl',
      sort: (d) => d.years_of_experience ?? -1,
      cell: (d) =>
        d.years_of_experience !== undefined && d.years_of_experience !== null ? (
          `${d.years_of_experience} ${d.years_of_experience === 1 ? 'year' : 'years'}`
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'hospital',
      header: 'Hospital',
      sort: (d) => (d.hospital_name || '').toLowerCase(),
      cell: (d) => (
        <span className="text-xs font-medium text-slate-800">
          {d.hospital_name || '—'}
        </span>
      ),
    },
    {
      id: 'branch',
      header: 'Branch',
      sort: (d) => (d.branch_name || '').toLowerCase(),
      cell: (d) => (
        <span className="text-xs text-slate-600">
          {d.branch_name || 'No specific branch'}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      hideBelow: 'lg',
      sort: (d) => d.status,
      cell: (d) => <StatusDot active={d.status === 'ACTIVE'} />,
    },
    ...onboardingEmailColumns<Doctor>(onboardingStatus, {
      canSend: canUpdate('DOCTORS'),
      nameOf: (d) => d.name,
    }),
    {
      id: 'activity',
      header: 'Last activity',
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
        title="Doctors"
        subtitle="Doctors, specializations and weekly schedules."
        icon={Stethoscope}
        noun="doctor"
        nounPlural="doctors"
        resource={resource}
        searchPlaceholder="Search name, Code, specialization, hospital…"
        searchFields={(d) => [
          d.doctor_code,
          d.name,
          d.specialization,
          d.hospital_name,
          d.branch_name,
          d.email,
          d.phone,
          d.medical_registration_number,
          d.podcast_url,
          d.address_line_1,
          d.city,
          d.state,
          d.pincode,
          d.clinic_address,
        ]}
        facets={FACETS}
        dateOf={(d) => d.created_at}
        columns={columns}
        createLabel="New doctor"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(d) => api.delete(`doctors/${d.id}`)}
        nameOf={(d) => d.name}
        onRowClick={openDetails}
        activeId={viewingId}
        minTableWidth={800}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(d, helpers) => {
          const initials = d.name
            ? d.name
              .replace(/^Dr\.\s*/i, '')
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()
            : 'DR';
          const isActive = d.status === 'ACTIVE';
          const avatarUrl = resolveImageUrl(
            d.profile_image_url || (d as { profileImageUrl?: string }).profileImageUrl,
          );
          const experienceLabel =
            d.years_of_experience !== undefined && d.years_of_experience !== null
              ? `${d.years_of_experience} ${d.years_of_experience === 1 ? 'year' : 'years'}`
              : '—';

          return (
            <div
              key={d.id}
              data-testid={`doctor-card-${d.id}`}
              className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-2xs space-y-3 cursor-pointer hover:border-slate-300 transition-colors flex flex-col justify-between w-full min-w-0"
              onClick={() => openDetails(d)}
            >
              <div className="space-y-3 min-w-0">
                {/* Header: Avatar, Name, Registration/ID, Specialization & Status */}
                <div className="flex items-start justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-full bg-linear-to-br from-indigo-500 to-purple-600 text-white font-bold text-xs grid place-items-center shrink-0 overflow-hidden border border-slate-200">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={d.name}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        initials
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4
                        className="text-sm font-bold text-slate-900 truncate"
                        title={d.name}
                      >
                        {d.name}
                      </h4>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-blue-700 bg-blue-50/80 px-2 py-0.5 rounded border border-blue-200/70">
                          {d.doctor_code || '—'}
                        </span>
                        <span className="text-[10.5px] font-mono font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/80">
                          {d.medical_registration_number
                            ? `Reg: ${d.medical_registration_number}`
                            : `#${d.id.slice(0, 8).toUpperCase()}`}
                        </span>
                        <Badge tone="green">{d.specialization || 'General'}</Badge>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0">
                    <StatusDot active={isActive} />
                  </span>
                </div>

                {/* Qualification & App Login State */}
                <div className="flex items-center justify-between gap-2 flex-wrap min-w-0">
                  <div className="min-w-0">
                    <DoctorQualificationTable qualification={d.qualification} maxVisible={2} />
                  </div>
                  <Badge tone={d.user_account_id ? 'blue' : 'neutral'}>
                    {d.user_account_id ? 'Account linked' : 'No account'}
                  </Badge>
                </div>

                {/* Hospital, Branch & Experience */}
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50/70 p-2 rounded-lg border border-slate-100">
                  <div className="min-w-0">
                    <span className="text-slate-400 block text-[10px]">Hospital & branch</span>
                    <div className="flex items-center gap-1 font-medium text-slate-800 truncate">
                      <Building2 size={11} className="text-slate-400 shrink-0" />
                      <span className="truncate" title={d.hospital_name || 'Unknown'}>
                        {d.hospital_name || 'Unknown'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-slate-400 truncate">
                      <MapPin size={10} className="text-slate-400 shrink-0" />
                      <span className="truncate" title={d.branch_name || 'No specific branch'}>
                        {d.branch_name || 'No specific branch'}
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 block text-[10px]">Experience</span>
                    <span className="font-medium text-slate-800 block truncate">
                      {experienceLabel}
                    </span>
                  </div>
                </div>

                {/* Contact Details */}
                <div className="flex flex-col gap-1 text-[11px] text-slate-600 min-w-0">
                  {d.phone && (
                    <div className="flex items-center gap-1.5">
                      <Phone size={11} className="text-slate-400 shrink-0" />
                      <span>{d.phone}</span>
                    </div>
                  )}
                  {d.email && (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail size={11} className="text-slate-400 shrink-0" />
                      <span className="truncate" title={d.email}>
                        {d.email}
                      </span>
                    </div>
                  )}
                  {!d.phone && !d.email && (
                    <span className="text-slate-400 text-[10.5px]">No contact info</span>
                  )}
                </div>
              </div>

              {/* Footer: Activity & Row Actions */}
              <div
                className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-[10.5px] text-slate-500 min-w-0 truncate">
                  {d.updated_at && d.updated_at !== d.created_at
                    ? `Updated ${timeAgo(d.updated_at)}`
                    : `Added ${timeAgo(d.created_at)}`}
                </div>

                <div
                  className="ui-row-actions flex items-center gap-1.5 ml-auto"
                  role="group"
                  aria-label={`Actions for ${d.name}`}
                >
                  <button
                    type="button"
                    className="ui-tap p-1.5 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-200 transition-colors cursor-pointer"
                    onClick={() => openAvailability(d)}
                    title="Weekly Schedule"
                    aria-label={`Weekly Schedule for ${d.name}`}
                  >
                    <CalendarClock size={13} />
                  </button>
                  {canView('AVAILABILITY') && (
                    <button
                      type="button"
                      className="ui-tap p-1.5 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 border border-slate-200 transition-colors cursor-pointer"
                      onClick={() => void navigate(`/availability?doctorId=${d.id}`)}
                      title="Availability & Slots"
                      aria-label={`Slots for ${d.name}`}
                    >
                      <Clock size={13} />
                    </button>
                  )}
                  {helpers.isUpdateAllowed && (
                    <button
                      type="button"
                      className="ui-tap p-1.5 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 border border-slate-200 transition-colors cursor-pointer"
                      onClick={() => openEditor(d)}
                      title="Edit doctor"
                      aria-label={`Edit ${d.name}`}
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {helpers.isDeleteAllowed && helpers.onDelete && (
                    <button
                      type="button"
                      className="ui-tap p-1.5 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition-colors cursor-pointer"
                      onClick={helpers.onDelete}
                      title="Delete doctor"
                      aria-label={`Delete ${d.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="ui-tap p-1.5 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                    onClick={() => openDetails(d)}
                    title="View details"
                    aria-label={`View ${d.name}`}
                  >
                    <Eye size={13} />
                  </button>
                </div>
              </div>
            </div>
          );
        }}
        extraActions={
          <div className="flex items-center gap-2">
            <SendAllPendingEmailsButton onFinished={onboardingStatus.refresh} />
            {isDoctorManageable ? (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 h-8 sm:h-7.5 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                onClick={() => setIsSettingsOpen(true)}
                title="Configure Doctor Code generation"
                aria-label="Doctor Settings"
              >
                <Settings size={13.5} className="text-slate-500" />
                <span>Doctor Settings</span>
              </button>
            ) : null}
            {canView('AVAILABILITY') ? (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => void navigate('/availability')}
                title="Manage Doctor Availability & Appointment Slots"
              >
                <CalendarClock size={13} className="shrink-0 text-slate-500" aria-hidden="true" />
                <span className="hidden sm:inline">Availability &amp; Slots</span>
                <span className="sm:hidden">Availability</span>
              </button>
            ) : null}
          </div>
        }
        keepDefaultActions
        rowActions={(d) => (
          <div className="inline-flex items-center gap-1.5">
            {canOpenSchedule && (
              <button
                type="button"
                className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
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
                className="ui-tap p-1.5 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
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
        onSave={() => {
          setIsDoctorModalOpen(false);
          setPreselectedUserAccountId('');
          void message.success(editingDoctor ? 'Doctor updated' : 'Doctor created');
          void resource.refresh();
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
