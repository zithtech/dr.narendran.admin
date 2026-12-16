import { App } from 'antd';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Clock3,
  FileText,
  HeartPulse,
  Loader2,
  type LucideIcon,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Stethoscope,
  Trash2,
  User,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { type ChangeEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  type PatientAppointmentItem,
  patientPortalApi,
  type PatientOwnProfile,
  type PatientOwnProfileUpdate,
  type PatientPortalProfile,
} from '../../api/patientPortalApi';
import { EditableProfileCard } from '../../components/profile/EditableProfileCard';
import { ProfilePageStyles } from '../../components/profile/ProfilePageStyles';
import { ProfilePhoto } from '../../components/ui/ProfilePhoto';
import { usePermission } from '../../context/PermissionContext';
import { formatDate, formatPatientAge, initials, titleCase, toneFor } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const UPCOMING_STATUSES = ['scheduled', 'confirmed', 'rescheduled'];
const CANCELLED_STATUSES = ['cancelled', 'no_show'];

const toOptions = (values: string[]) => [
  { value: '', label: 'Not specified' },
  ...values.map((value) => ({ value, label: titleCase(value) })),
];
const GENDER_OPTIONS = toOptions(['MALE', 'FEMALE', 'OTHER']);
const MARITAL_OPTIONS = toOptions(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED']);

const orNull = (value: string | undefined) => value?.trim() || null;

/** A date-only value read as a calendar date, so it never shifts with the time zone. */
const showDate = (value: string | null) => (value ? formatDate(`${value}T00:00:00`) : '');

function NotRecorded() {
  return (
    <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: 11.5 }}>Not recorded</span>
  );
}

interface Tone {
  background: string;
  color: string;
}

function CountRow({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  tone: Tone;
}) {
  return (
    <div className="doctor-count-row">
      <div className="doctor-count-row-left">
        <span className="doctor-count-icon-badge" style={tone}>
          <Icon size={12} />
        </span>
        <span className="doctor-count-label">{label}</span>
      </div>
      <span className="doctor-count-pill" style={tone}>
        {value}
      </span>
    </div>
  );
}

function CardSection({
  icon: Icon,
  title,
  tone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <>
      <div className="doctor-card-divider" />
      <div className="doctor-card-section">
        <div className="doctor-card-section-head">
          <span className="doctor-section-icon-badge" style={tone}>
            <Icon size={13} />
          </span>
          <span className="doctor-card-section-title">{title}</span>
        </div>
        {children}
      </div>
    </>
  );
}

function ViewHeader({
  icon: Icon,
  title,
  subtitle,
  tone,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  tone: Tone & { borderColor: string };
}) {
  return (
    <div className="doctor-view-header">
      <div className="doctor-view-badge" style={tone}>
        <Icon size={16} />
      </div>
      <div>
        <div className="doctor-view-title">{title}</div>
        <div className="doctor-view-subtitle">{subtitle}</div>
      </div>
    </div>
  );
}

/** The signed-in patient's own profile, laid out like the Doctor Profile page. */
export default function PatientProfilePage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { canView } = usePermission();
  const canViewAppointments = canView('APPOINTMENTS');
  const canViewPrescriptions = canView('PRESCRIPTIONS');

  const [account, setAccount] = useState<PatientPortalProfile | null>(null);
  const [profile, setProfile] = useState<PatientOwnProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [appointments, setAppointments] = useState<PatientAppointmentItem[] | null>(null);
  const [appointmentsError, setAppointmentsError] = useState('');
  const [prescriptionCount, setPrescriptionCount] = useState<number | null>(null);

  const [openedAt] = useState(() => Date.now());

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const profileVersionRef = useRef(0);
  const appliedVersionRef = useRef(0);
  const pendingMutationsRef = useRef(0);
  const needsRefreshRef = useRef(false);

  const loadProfile = useCallback(async () => {
    const version = ++profileVersionRef.current;
    setLoading(true);
    setError('');
    try {
      const [me, own] = await Promise.all([
        patientPortalApi.getMe(),
        patientPortalApi.getProfile(),
      ]);
      setAccount(me);
      if (
        pendingMutationsRef.current === 0 &&
        version === profileVersionRef.current &&
        version >= appliedVersionRef.current
      ) {
        appliedVersionRef.current = version;
        setProfile(own);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load your profile.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!canViewAppointments) return;
    let ignore = false;
    Promise.all([
      patientPortalApi.getMyAppointments('upcoming'),
      patientPortalApi.getMyAppointments('history'),
    ])
      .then(([upcomingList, historyList]) => {
        if (ignore) return;
        const byId = new Map([...historyList, ...upcomingList].map((a) => [a.id, a]));
        setAppointments([...byId.values()]);
      })
      .catch((err: unknown) => {
        if (!ignore) setAppointmentsError(getErrorMessage(err, 'Could not load appointments.'));
      });
    return () => {
      ignore = true;
    };
  }, [canViewAppointments]);

  useEffect(() => {
    if (!canViewPrescriptions) return;
    let ignore = false;
    patientPortalApi
      .getMyPrescriptions()
      .then((list) => {
        if (!ignore) setPrescriptionCount(list.length);
      })
      .catch(() => {
        // The count row is simply left out.
      });
    return () => {
      ignore = true;
    };
  }, [canViewPrescriptions]);

  const runProfileMutation = async (
    mutate: () => Promise<PatientOwnProfile>,
  ): Promise<PatientOwnProfile> => {
    const version = ++profileVersionRef.current;
    pendingMutationsRef.current += 1;
    try {
      const updated = await mutate();
      needsRefreshRef.current = true;
      if (version > appliedVersionRef.current) {
        appliedVersionRef.current = version;
        setProfile(updated);
      }
      return updated;
    } finally {
      pendingMutationsRef.current -= 1;
      if (pendingMutationsRef.current === 0 && needsRefreshRef.current) {
        needsRefreshRef.current = false;
        const settledVersion = profileVersionRef.current;
        try {
          const fresh = await patientPortalApi.getProfile();
          if (
            pendingMutationsRef.current === 0 &&
            settledVersion === profileVersionRef.current
          ) {
            appliedVersionRef.current = settledVersion;
            setProfile(fresh);
          }
        } catch {
          // Keep the latest applied mutation result if the follow-up refresh fails.
        }
      }
    }
  };

  const save = async (changes: PatientOwnProfileUpdate, label: string) => {
    try {
      await runProfileMutation(() => patientPortalApi.updateProfile(changes));
    } catch (err) {
      throw new Error(getErrorMessage(err, `Failed to update ${label.toLowerCase()}.`), {
        cause: err,
      });
    }
    message.success(`${label} updated successfully!`);
  };

  const saveName = async () => {
    const newName = nameDraft?.trim();
    if (!newName) {
      setNameError('Name cannot be empty');
      return;
    }
    setSavingName(true);
    setNameError('');
    try {
      await save({ name: newName }, 'Name');
      setNameDraft(null);
    } catch (err) {
      setNameError((err as Error).message);
    } finally {
      setSavingName(false);
    }
  };

  const changePhoto = async (action: () => Promise<PatientOwnProfile>, done: string) => {
    setPhotoBusy(true);
    try {
      await runProfileMutation(action);
      message.success(done);
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to update the photo.'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const onPhotoSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      message.error('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      message.error('Photo size exceeds 10MB limit.');
      return;
    }
    void changePhoto(
      () => patientPortalApi.uploadPhoto(file),
      'Profile photo updated successfully!',
    );
  };

  if (loading) {
    return (
      <div className="doctor-profile-container" style={{ width: '100%' }}>
        <div className="doctor-profile-loading" role="status">
          <Activity size={32} className="animate-spin text-blue-600" />
          <span style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>
            Loading your profile…
          </span>
        </div>
        <ProfilePageStyles />
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="doctor-profile-container" style={{ width: '100%' }}>
        <div className="doctor-profile-error" role="alert">
          <AlertCircle size={40} style={{ color: '#ef4444' }} />
          <h2 style={{ fontSize: 18, fontWeight: 750, color: '#0f172a', margin: '12px 0 6px' }}>
            Could not load your profile
          </h2>
          <p style={{ fontSize: 13.5, color: '#64748b', marginBottom: 20 }}>{error}</p>
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="doctor-card-secondary-btn"
            style={{ width: 'auto', padding: '0 20px' }}
          >
            <RefreshCw size={14} />
            <span>Retry</span>
          </button>
        </div>
        <ProfilePageStyles />
      </div>
    );
  }

  const name = profile?.name ?? account.name;
  const { email, phone } = profile ?? account;
  const isActive = profile?.status.toUpperCase() === 'ACTIVE';
  const avatarTone = toneFor(name);

  const all = appointments ?? [];
  const upcoming = all
    .filter(
      (a) => UPCOMING_STATUSES.includes(a.status) && new Date(a.scheduledEnd).getTime() >= openedAt,
    )
    .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
  const completed = all.filter((a) => a.status === 'completed');
  const cancelled = all.filter((a) => CANCELLED_STATUSES.includes(a.status));

  const pills = profile && (
    <>
      <span className="doctor-card-status-pill">
        <span className={`doctor-status-dot ${isActive ? 'is-active' : ''}`} />
        <span>{isActive ? 'Active Patient' : titleCase(profile.status)}</span>
      </span>
      <span className="doctor-card-account-pill">
        <UserCheck size={11} style={{ color: '#16a34a' }} />
        <span>Account Linked</span>
      </span>
    </>
  );

  const actions: { label: string; icon: LucideIcon; color: string; path: string }[] = [];
  if (canViewAppointments) {
    actions.push({
      label: 'My Appointments',
      icon: CalendarDays,
      color: '#2563eb',
      path: '/patient/appointments',
    });
  }
  if (canViewAppointments || canView('DOCTORS')) {
    actions.push({
      label: 'Book Appointment',
      icon: CalendarPlus,
      color: '#16a34a',
      path: '/patient/doctors',
    });
  }

  return (
    <div className="doctor-profile-container" style={{ width: '100%' }}>
      {/* ── Top Header Bar ── */}
      <div className="doctor-profile-topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="doctor-profile-title">Patient Profile</h1>
            {pills}
          </div>
          <p className="doctor-profile-subtitle">
            Your personal details, contact information, and appointment summary.
          </p>
        </div>
        <div className="doctor-topbar-actions">
          {actions.map((a) => (
            <button
              key={a.path}
              type="button"
              onClick={() => void navigate(a.path)}
              className="doctor-topbar-secondary-btn"
            >
              <a.icon size={14} style={{ color: a.color }} />
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="doctor-drawer-split">
        {/* ── Left: patient card ── */}
        <aside className="doctor-drawer-left">
          <div className="doctor-ref-card">
            <input
              type="file"
              ref={fileInputRef}
              onChange={onPhotoSelected}
              accept={PHOTO_TYPES.join(',')}
              style={{ display: 'none' }}
              aria-label="Upload Profile Photo File"
            />
            <div className="doctor-card-photo-hero">
              <ProfilePhoto
                src={profile?.profile_image_url}
                alt={name}
                className="doctor-card-photo"
                fallback={
                  <div
                    aria-hidden="true"
                    style={{
                      width: 130,
                      height: 130,
                      margin: 'auto',
                      borderRadius: '50%',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 44,
                      fontWeight: 700,
                      background: avatarTone.bg,
                      color: avatarTone.fg,
                    }}
                  >
                    {initials(name)}
                  </div>
                }
              />
              {profile && (
                <>
                  <div className="doctor-photo-actions-overlay">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={photoBusy}
                      className="doctor-photo-btn"
                      aria-label="Change Profile Photo"
                    >
                      {photoBusy ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Camera size={12} />
                      )}
                      <span>{profile.profile_image_url ? 'Change Photo' : 'Upload Photo'}</span>
                    </button>
                    {profile.profile_image_url && (
                      <button
                        type="button"
                        onClick={() =>
                          void changePhoto(
                            () => patientPortalApi.removePhoto(),
                            'Profile photo removed.',
                          )
                        }
                        disabled={photoBusy}
                        className="doctor-photo-remove-btn"
                        title="Remove photo"
                        aria-label="Remove Profile Photo"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  <div className="doctor-card-photo-badge">
                    <HeartPulse size={13} />
                    <span>Registered Patient</span>
                  </div>
                </>
              )}
            </div>

            <div className="doctor-card-body">
              <div className="doctor-card-name-block">
                {nameDraft !== null ? (
                  <div className="doctor-inline-editor">
                    <label htmlFor="inline-patient-name" className="doctor-field-micro-label">
                      Patient Name
                    </label>
                    <div className="doctor-inline-input-row">
                      <input
                        id="inline-patient-name"
                        type="text"
                        value={nameDraft}
                        maxLength={150}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !savingName) void saveName();
                          if (e.key === 'Escape') setNameDraft(null);
                        }}
                        className={`doctor-inline-input ${nameError ? 'is-invalid' : ''}`}
                        placeholder="Enter full name"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void saveName()}
                        disabled={savingName}
                        className="doctor-inline-save-btn"
                        aria-label="Save Name"
                      >
                        {savingName ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={12} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setNameDraft(null)}
                        disabled={savingName}
                        className="doctor-inline-cancel-btn"
                        aria-label="Cancel Name"
                      >
                        <X size={12} />
                      </button>
                    </div>
                    {nameError && (
                      <span className="doctor-inline-error" role="alert">
                        {nameError}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="doctor-name-display-group">
                    <h2 className="doctor-card-name">{name}</h2>
                    {profile && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameError('');
                          setNameDraft(profile.name);
                        }}
                        className="doctor-inline-edit-btn"
                        aria-label="Edit Name"
                      >
                        <Pencil size={12} />
                      </button>
                    )}
                  </div>
                )}
                <div
                  style={{
                    marginTop: 8,
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  {pills}
                </div>
              </div>

              {profile && (
                <CardSection
                  icon={HeartPulse}
                  title="Health Information"
                  tone={{ background: '#eff6ff', color: '#2563eb' }}
                >
                  <div className="doctor-card-cred-list">
                    {[
                      { label: 'Patient ID', value: profile.patient_code },
                      {
                        label: 'Age',
                        value: profile.date_of_birth && formatPatientAge(profile.date_of_birth),
                      },
                      { label: 'Blood Group', value: profile.blood_group },
                      {
                        label: 'Height',
                        value: profile.height_cm && `${Number(profile.height_cm)} cm`,
                      },
                      {
                        label: 'Weight',
                        value: profile.weight_kg && `${Number(profile.weight_kg)} kg`,
                      },
                    ].map((row) => (
                      <div key={row.label} className="doctor-card-cred-row">
                        <span className="doctor-card-cred-label">{row.label}</span>
                        <span className="doctor-card-cred-val" style={{ fontWeight: 600 }}>
                          {row.value || <NotRecorded />}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardSection>
              )}

              <CardSection
                icon={Mail}
                title="Email"
                tone={{ background: '#ecfdf5', color: '#059669' }}
              >
                <div className="doctor-card-section-text" style={{ paddingLeft: 32 }}>
                  {email || <NotRecorded />}
                </div>
              </CardSection>

              <CardSection
                icon={Phone}
                title="Phone"
                tone={{ background: '#f5f3ff', color: '#7c3aed' }}
              >
                <div className="doctor-card-section-text" style={{ paddingLeft: 32 }}>
                  {phone || <NotRecorded />}
                </div>
                <p style={{ margin: '6px 0 0', paddingLeft: 32, fontSize: 11, color: '#64748b' }}>
                  To change your email or phone, please contact the hospital.
                </p>
              </CardSection>

              {actions.length > 0 && (
                <>
                  <div className="doctor-card-divider" />
                  <div className="doctor-card-actions">
                    {actions.map((a) => (
                      <button
                        key={a.path}
                        type="button"
                        onClick={() => void navigate(a.path)}
                        className="doctor-card-secondary-btn"
                      >
                        <a.icon size={13} />
                        <span>{a.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </aside>

        {/* ── Right: summary, appointments and details ── */}
        <section className="doctor-drawer-right">
          {!profile && (
            <div className="doctor-view-card" role="status">
              <ViewHeader
                icon={AlertCircle}
                title="No patient record linked yet"
                subtitle="Please ask the hospital to link this login to your patient record. Your personal details will then appear here."
                tone={{ background: '#fffbeb', borderColor: '#fde68a', color: '#b45309' }}
              />
            </div>
          )}

          {canViewAppointments && (
            <div className="doctor-right-top-split">
              <div className="doctor-view-card doctor-counts-card">
                <ViewHeader
                  icon={Activity}
                  title="Appointment Summary"
                  subtitle="Your visits and prescriptions"
                  tone={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}
                />
                {appointmentsError ? (
                  <div className="doctor-inline-error" role="alert">
                    {appointmentsError}
                  </div>
                ) : !appointments ? (
                  <div className="doctor-schedule-empty">
                    <Activity size={18} className="animate-spin text-blue-500" />
                  </div>
                ) : (
                  <div className="doctor-counts-list">
                    <CountRow
                      icon={CalendarCheck}
                      label="Total Appointments"
                      value={all.length}
                      tone={{ background: '#e0e7ff', color: '#3730a3' }}
                    />
                    <CountRow
                      icon={Clock3}
                      label="Upcoming Scheduled"
                      value={upcoming.length}
                      tone={{ background: '#fef3c7', color: '#92400e' }}
                    />
                    <CountRow
                      icon={CheckCircle2}
                      label="Completed Consultations"
                      value={completed.length}
                      tone={{ background: '#dcfce7', color: '#15803d' }}
                    />
                    <CountRow
                      icon={XCircle}
                      label="Cancelled / No-show"
                      value={cancelled.length}
                      tone={{ background: '#fee2e2', color: '#991b1b' }}
                    />
                    <CountRow
                      icon={Stethoscope}
                      label="Doctors Consulted"
                      value={new Set(completed.map((a) => a.doctorId)).size}
                      tone={{ background: '#dbeafe', color: '#1e40af' }}
                    />
                    {prescriptionCount !== null && (
                      <CountRow
                        icon={FileText}
                        label="Prescriptions"
                        value={prescriptionCount}
                        tone={{ background: '#f3e8ff', color: '#6b21a8' }}
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="doctor-view-card doctor-schedule-card">
                <ViewHeader
                  icon={Calendar}
                  title="Upcoming Appointments"
                  subtitle="Your next consultations"
                  tone={{ background: '#f0fdf4', borderColor: '#bbf7d0', color: '#16a34a' }}
                />
                {upcoming.length > 0 && (
                  <div className="doctor-week-grid">
                    {upcoming.slice(0, 5).map((a) => (
                      <div key={a.id} className="doctor-day-row has-slots" style={{ gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {a.doctor?.fullName || a.doctorName || 'Doctor'}
                          </div>
                          <div style={{ color: '#64748b' }}>{a.clinicName || a.purpose}</div>
                        </div>
                        <span className="doctor-slot-pill" style={{ flexShrink: 0 }}>
                          <Clock size={11} style={{ color: '#16a34a' }} />
                          <span>
                            {a.date}, {a.time}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {appointments && upcoming.length === 0 && (
                  <div className="doctor-schedule-empty" style={{ minHeight: 180 }}>
                    <Calendar size={28} style={{ color: '#94a3b8' }} />
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      No upcoming appointments
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {profile && (
            <>
              <EditableProfileCard
                title="Personal Details"
                subtitle="Basic information on your patient record"
                icon={User}
                tone={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}
                fields={[
                  {
                    key: 'date_of_birth',
                    label: 'Date of Birth',
                    type: 'date',
                    max: new Date().toLocaleDateString('en-CA'),
                    display: showDate(profile.date_of_birth),
                  },
                  {
                    key: 'gender',
                    label: 'Gender',
                    options: GENDER_OPTIONS,
                    display: titleCase(profile.gender),
                  },
                  {
                    key: 'marital_status',
                    label: 'Marital Status',
                    options: MARITAL_OPTIONS,
                    display: titleCase(profile.marital_status),
                  },
                  { key: 'occupation', label: 'Occupation', maxLength: 150 },
                ]}
                values={{
                  date_of_birth: profile.date_of_birth ?? '',
                  gender: profile.gender?.toUpperCase() ?? '',
                  marital_status: profile.marital_status?.toUpperCase() ?? '',
                  occupation: profile.occupation ?? '',
                }}
                onSave={(v) =>
                  save(
                    {
                      date_of_birth: orNull(v.date_of_birth),
                      gender: orNull(v.gender),
                      marital_status: orNull(v.marital_status),
                      occupation: orNull(v.occupation),
                    },
                    'Personal details',
                  )
                }
              />

              <EditableProfileCard
                title="Residential Address"
                subtitle="Where the hospital can reach you"
                icon={MapPin}
                tone={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}
                fields={[
                  { key: 'address_line_1', label: 'Address Line 1', maxLength: 255 },
                  { key: 'address_line_2', label: 'Address Line 2', maxLength: 255 },
                  { key: 'city', label: 'City', maxLength: 100 },
                  { key: 'state', label: 'State', maxLength: 100 },
                  { key: 'pincode', label: 'Pincode', maxLength: 10 },
                ]}
                values={{
                  // Records from the mobile app only have the single combined address.
                  address_line_1: profile.address_line_1 ?? profile.address ?? '',
                  address_line_2: profile.address_line_2 ?? '',
                  city: profile.city ?? '',
                  state: profile.state ?? '',
                  pincode: profile.pincode ?? '',
                }}
                onSave={(v) =>
                  save(
                    {
                      address_line_1: orNull(v.address_line_1),
                      address_line_2: orNull(v.address_line_2),
                      city: orNull(v.city),
                      state: orNull(v.state),
                      pincode: orNull(v.pincode),
                    },
                    'Address',
                  )
                }
              />

              <EditableProfileCard
                title="Emergency Contact"
                subtitle="Who to call in an emergency"
                icon={Phone}
                tone={{ background: '#f5f3ff', borderColor: '#ddd6fe', color: '#7c3aed' }}
                fields={[
                  { key: 'name', label: 'Contact Name', maxLength: 100 },
                  { key: 'relation', label: 'Relationship', maxLength: 50 },
                  { key: 'phone', label: 'Contact Phone', type: 'tel', maxLength: 20 },
                ]}
                values={{
                  name: profile.emergency_contact?.name ?? '',
                  relation: profile.emergency_contact?.relation ?? '',
                  phone: profile.emergency_contact?.phone ?? '',
                }}
                onSave={(v) => {
                  const contact = {
                    name: v.name?.trim() ?? '',
                    relation: v.relation?.trim() ?? '',
                    phone: v.phone?.trim() ?? '',
                  };
                  const isEmpty = !contact.name && !contact.relation && !contact.phone;
                  return save({ emergency_contact: isEmpty ? null : contact }, 'Emergency contact');
                }}
              />

              <div className="doctor-view-card">
                <ViewHeader
                  icon={Building2}
                  title="Hospital & Branch"
                  subtitle="Where you are registered"
                  tone={{ background: '#fef3c7', borderColor: '#fde68a', color: '#b45309' }}
                />
                <div className="doctor-grid-2col">
                  {[
                    { label: 'Hospital', value: profile.hospital_name },
                    { label: 'Branch', value: profile.branch_name },
                    { label: 'Registered On', value: formatDate(profile.created_at) },
                  ].map((field) => (
                    <div key={field.label} className="doctor-info-field">
                      <div className="doctor-info-label">{field.label}</div>
                      <div className="doctor-info-value">{field.value || <NotRecorded />}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <ProfilePageStyles />
    </div>
  );
}
