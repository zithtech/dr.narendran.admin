import { App } from 'antd';
import {
  Activity,
  AlertCircle,
  Briefcase,
  Building,
  Building2,
  Cake,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Clock3,
  Droplet,
  FileText,
  GitBranch,
  Hash,
  HeartHandshake,
  HeartPulse,
  Hospital,
  House,
  IdCard,
  Loader2,
  type LucideIcon,
  Mail,
  Map as MapIcon,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Ruler,
  Stethoscope,
  Trash2,
  User,
  UserCheck,
  UserRound,
  Users,
  VenusAndMars,
  Weight,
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
import { DoctorProfileStyles } from '../../components/profile/DoctorProfileStyles';
import { EditableProfileCard } from '../../components/profile/EditableProfileCard';
import { ProfilePageStyles } from '../../components/profile/ProfilePageStyles';
import { WorkspaceHeader } from '../../components/ui/DataViewWorkspace';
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

/** Every Patient Portal module: the HMS header, its figures, then a scroll area. */
function ProfileFrame({
  actions,
  summary,
  children,
}: {
  actions?: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ui-page ui-page--workspace ui-theme-teal flex h-full min-h-0 flex-col">
      <WorkspaceHeader
        title="My Profile"
        subtitle="Your personal details, contact information, and appointment summary."
        icon={User}
        count={null}
        syncedLabel=""
        actions={actions}
      />
      {summary}
      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/50">
        <div className="doctor-profile-container" style={{ width: '100%' }}>
          {children}
        </div>
        <ProfilePageStyles />
      </div>
    </div>
  );
}

interface Tone {
  background: string;
  color: string;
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
          if (pendingMutationsRef.current === 0 && settledVersion === profileVersionRef.current) {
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
      <ProfileFrame>
        <div className="doctor-profile-loading" role="status">
          <Activity size={32} className="animate-spin text-blue-600" />
          <span style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>
            Loading your profile…
          </span>
        </div>
      </ProfileFrame>
    );
  }

  if (error || !account) {
    return (
      <ProfileFrame>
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
      </ProfileFrame>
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

  const actions: { label: string; icon: LucideIcon; path: string }[] = [];
  if (canViewAppointments) {
    actions.push({ label: 'My Appointments', icon: CalendarDays, path: '/patient/appointments' });
  }
  if (canViewAppointments || canView('DOCTORS')) {
    actions.push({ label: 'Book Appointment', icon: CalendarPlus, path: '/patient/doctors' });
  }

  const stats: {
    id: string;
    label: string;
    value: number | null;
    note: string;
    icon: LucideIcon;
    tint: string;
    ink: string;
  }[] = [
    {
      id: 'total',
      label: 'Total Appointments',
      value: all.length,
      note: 'Upcoming and past together',
      icon: CalendarCheck,
      tint: '#ecfeff',
      ink: '#0e7490',
    },
    {
      id: 'upcoming',
      label: 'Upcoming Scheduled',
      value: upcoming.length,
      note: upcoming[0] ? `Next: ${upcoming[0].date}, ${upcoming[0].time}` : 'Nothing booked yet',
      icon: Clock3,
      tint: '#eff6ff',
      ink: '#1d4ed8',
    },
    {
      id: 'completed',
      label: 'Completed Consultations',
      value: completed.length,
      note: 'Visits you attended',
      icon: CheckCircle2,
      tint: '#f0fdf4',
      ink: '#15803d',
    },
    {
      id: 'cancelled',
      label: 'Cancelled / No-show',
      value: cancelled.length,
      note: 'Visits that did not happen',
      icon: XCircle,
      tint: '#fff1f2',
      ink: '#be123c',
    },
    {
      id: 'doctors',
      label: 'Doctors Consulted',
      value: new Set(completed.map((a) => a.doctorId)).size,
      note: 'Across completed visits',
      icon: Stethoscope,
      tint: '#f0fdfa',
      ink: '#0f766e',
    },
    {
      id: 'prescriptions',
      label: 'Prescriptions',
      value: prescriptionCount,
      note: canViewPrescriptions ? 'Issued for you' : 'Not available',
      icon: FileText,
      tint: '#fffbeb',
      ink: '#b45309',
    },
  ];

  const health = profile
    ? [
        { label: 'Patient ID', value: profile.patient_code, icon: IdCard },
        {
          label: 'Age',
          value: profile.date_of_birth && formatPatientAge(profile.date_of_birth),
          icon: Cake,
        },
        { label: 'Blood Group', value: profile.blood_group, icon: Droplet },
        {
          label: 'Height',
          value: profile.height_cm && `${Number(profile.height_cm)} cm`,
          icon: Ruler,
        },
        {
          label: 'Weight',
          value: profile.weight_kg && `${Number(profile.weight_kg)} kg`,
          icon: Weight,
        },
      ]
    : [];

  const photoFallback = (
    <div
      aria-hidden="true"
      className="dpd-photo"
      style={{
        display: 'grid',
        placeItems: 'center',
        fontSize: 30,
        fontWeight: 700,
        background: avatarTone.bg,
        color: avatarTone.fg,
      }}
    >
      {initials(name)}
    </div>
  );

  return (
    <div className="dpd ppd">
      {/* ── Hero band: photo, name, status, contact and quick links ── */}
      <section className="dpd-hero" aria-label="Patient">
        <input
          type="file"
          ref={fileInputRef}
          onChange={onPhotoSelected}
          accept={PHOTO_TYPES.join(',')}
          style={{ display: 'none' }}
          aria-label="Upload Profile Photo File"
        />
        <div className="dpd-photo-wrap">
          <div className="dpd-photo-ring">
            <ProfilePhoto
              src={profile?.profile_image_url}
              alt={name}
              className="dpd-photo"
              fallback={photoFallback}
            />
          </div>
          {profile && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={photoBusy}
                className="dpd-photo-btn"
                title={profile.profile_image_url ? 'Change Photo' : 'Upload Photo'}
                aria-label="Change Profile Photo"
              >
                {photoBusy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
              </button>
              {profile.profile_image_url && (
                <button
                  type="button"
                  onClick={() =>
                    void changePhoto(() => patientPortalApi.removePhoto(), 'Profile photo removed.')
                  }
                  disabled={photoBusy}
                  className="dpd-photo-remove"
                  title="Remove photo"
                  aria-label="Remove Profile Photo"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </>
          )}
        </div>

        <div className="dpd-identity">
          <h1 className="dpd-eyebrow">My Profile</h1>
          {profile && (
            <span className="dpd-verified">
              <HeartPulse size={14} />
              <span>Registered Patient</span>
            </span>
          )}

          {nameDraft !== null ? (
            <div className="doctor-inline-editor dpd-name-editor">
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
            <div className="dpd-name-row">
              <h2 className="dpd-name">{name}</h2>
              {profile && (
                <button
                  type="button"
                  onClick={() => {
                    setNameError('');
                    setNameDraft(profile.name);
                  }}
                  className="dpd-icon-btn"
                  aria-label="Edit Name"
                >
                  <Pencil size={14} />
                </button>
              )}
            </div>
          )}

          <p className="dpd-specialization">
            Your personal details, contact information, and appointment summary.
          </p>

          {profile && (
            <div className="dpd-pills">
              <span className={`dpd-pill dpd-pill-status ${isActive ? '' : 'is-inactive'}`}>
                <span className="dpd-pill-dot" />
                <span>{isActive ? 'Active Patient' : titleCase(profile.status)}</span>
              </span>
              <span className="dpd-pill dpd-pill-linked">
                <UserCheck size={13} />
                <span>Account Linked</span>
              </span>
            </div>
          )}
        </div>

        <div className="dpd-contact">
          <div className="dpd-contact-row">
            <span className="dpd-contact-icon">
              <Mail size={18} />
            </span>
            <div className="dpd-contact-body">
              <div className="dpd-contact-label">Email</div>
              {email ? (
                <span className="dpd-contact-value">{email}</span>
              ) : (
                <span className="dpd-contact-value dpd-contact-empty">Not recorded</span>
              )}
            </div>
          </div>
          <div className="dpd-contact-row">
            <span className="dpd-contact-icon">
              <Phone size={18} />
            </span>
            <div className="dpd-contact-body">
              <div className="dpd-contact-label">Phone</div>
              {phone ? (
                <span className="dpd-contact-value">{phone}</span>
              ) : (
                <span className="dpd-contact-value dpd-contact-empty">Not recorded</span>
              )}
            </div>
          </div>
          <p className="ppd-contact-note">
            To change your email or phone, please contact the hospital.
          </p>
        </div>

        {actions.length > 0 && (
          <div className="dpd-hero-actions">
            {actions.map((a, i) => (
              <button
                key={a.path}
                type="button"
                onClick={() => {
                  void navigate(a.path);
                }}
                className={`dpd-btn ${i === 0 ? 'dpd-btn-light' : 'dpd-btn-ghost'}`}
              >
                <a.icon size={15} aria-hidden="true" />
                <span>{a.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ── Health Information strip ── */}
      {profile && (
        <section className="dpd-creds ppd-health" aria-label="Health Information">
          {health.map(({ label, value, icon: Icon }) => (
            <div key={label} className="dpd-cred">
              <span className="dpd-cred-icon">
                <Icon size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="dpd-cred-label">{label}</div>
                <div className="dpd-cred-value">
                  {value || <span className="dpd-cred-muted">Not recorded</span>}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* ── Appointment summary beside the upcoming appointments ── */}
      {(canViewAppointments || !profile) && (
        <div className="dpd-body">
          {canViewAppointments && (
            <section className="dpd-section" aria-label="Appointment Summary">
              <h2 className="dpd-h2">Appointment Summary</h2>
              <p className="dpd-lead">Your visits at a glance</p>
              {appointmentsError ? (
                <div className="ppd-error" role="alert">
                  {appointmentsError}
                </div>
              ) : (
                <ul className="dpd-stats ppd-stats" aria-busy={!appointments}>
                  {stats.map(({ id, label, value, note, icon: Icon, tint, ink }) => (
                    <li key={id} className="dpd-stat">
                      <span className="dpd-stat-icon" style={{ background: tint, color: ink }}>
                        <Icon size={17} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="dpd-stat-value tabular-nums">
                          {!appointments ? '…' : (value ?? '—')}
                        </div>
                        <div className="dpd-stat-label">{label}</div>
                        <div className="ppd-stat-note" title={note}>
                          {note}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="dpd-section" aria-label="Upcoming Appointments">
            {!profile && (
              <div className="ppd-notice" role="status">
                <AlertCircle size={18} />
                <div>
                  <div className="ppd-notice-title">No patient record linked yet</div>
                  <div className="dpd-lead">
                    Please ask the hospital to link this login to your patient record. Your personal
                    details will then appear here.
                  </div>
                </div>
              </div>
            )}

            {canViewAppointments && (
              <>
                <div className="dpd-section-head">
                  <div>
                    <h2 className="dpd-h2">Upcoming Appointments</h2>
                    <p className="dpd-lead">Your next consultations</p>
                  </div>
                </div>
                {upcoming.length > 0 && (
                  <ul className="ppd-upcoming">
                    {upcoming.slice(0, 5).map((a) => (
                      <li key={a.id} className="ppd-appt">
                        <span className="ppd-appt-icon">
                          <Stethoscope size={16} />
                        </span>
                        <div className="ppd-appt-body">
                          <div className="ppd-appt-doctor">
                            {a.doctor?.fullName || a.doctorName || 'Doctor'}
                          </div>
                          <div className="ppd-appt-place">{a.clinicName || a.purpose}</div>
                        </div>
                        <span className="ppd-appt-when">
                          <Clock size={12} />
                          <span>
                            {a.date}, {a.time}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {appointments && upcoming.length === 0 && (
                  <div className="dpd-empty ppd-empty">
                    <Calendar size={26} style={{ color: '#94a3b8' }} />
                    <span style={{ fontWeight: 600, color: '#334155' }}>
                      No upcoming appointments
                    </span>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* ── Personal details, address, emergency contact, hospital ── */}
      {profile && (
        <div className="ppd-details">
          <EditableProfileCard
            title="Personal Details"
            subtitle="Basic information on your patient record"
            icon={User}
            tone={{ background: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
            fields={[
              {
                key: 'date_of_birth',
                label: 'Date of Birth',
                icon: Cake,
                type: 'date',
                max: new Date().toLocaleDateString('en-CA'),
                display: showDate(profile.date_of_birth),
              },
              {
                key: 'gender',
                label: 'Gender',
                icon: VenusAndMars,
                options: GENDER_OPTIONS,
                display: titleCase(profile.gender),
              },
              {
                key: 'marital_status',
                label: 'Marital Status',
                icon: HeartHandshake,
                options: MARITAL_OPTIONS,
                display: titleCase(profile.marital_status),
              },
              { key: 'occupation', label: 'Occupation', maxLength: 150, icon: Briefcase },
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
            tone={{ background: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
            fields={[
              { key: 'address_line_1', label: 'Address Line 1', maxLength: 255, icon: House },
              { key: 'address_line_2', label: 'Address Line 2', maxLength: 255, icon: Building },
              { key: 'city', label: 'City', maxLength: 100, icon: MapPin },
              { key: 'state', label: 'State', maxLength: 100, icon: MapIcon },
              { key: 'pincode', label: 'Pincode', maxLength: 10, icon: Hash },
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
            tone={{ background: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
            fields={[
              { key: 'name', label: 'Contact Name', maxLength: 100, icon: UserRound },
              { key: 'relation', label: 'Relationship', maxLength: 50, icon: Users },
              { key: 'phone', label: 'Contact Phone', type: 'tel', maxLength: 20, icon: Phone },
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
              icon={Hospital}
              title="Hospital & Branch"
              subtitle="Where you are registered"
              tone={{ background: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
            />
            <div className="doctor-grid-2col">
              {[
                { label: 'Hospital', value: profile.hospital_name, icon: Building2 },
                { label: 'Branch', value: profile.branch_name, icon: GitBranch },
                {
                  label: 'Registered On',
                  value: formatDate(profile.created_at),
                  icon: CalendarCheck,
                },
              ].map((field) => (
                <div key={field.label} className="doctor-info-field">
                  <span className="doctor-info-icon" aria-hidden="true">
                    <field.icon size={14} />
                  </span>
                  <div className="doctor-info-label">{field.label}</div>
                  <div className="doctor-info-value">{field.value || <NotRecorded />}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ProfilePageStyles />
      <DoctorProfileStyles />
    </div>
  );
}
