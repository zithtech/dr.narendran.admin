import { App } from 'antd';
import {
  Activity,
  AlertCircle,
  Award,
  Briefcase,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Clock3,
  ExternalLink,
  GitBranch,
  GraduationCap,
  Hospital,
  IdCard,
  Loader2,
  Mail,
  MapPin,
  MapPinned,
  Pencil,
  Phone,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import SearchableSelect, { type SearchableSelectOption } from '../components/ui/SearchableSelect';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../utils/doctorAvatar';
import { DoctorQualificationView } from '../components/DoctorQualificationBadge';
import { DoctorProfileStyles } from '../components/profile/DoctorProfileStyles';
import { ProfilePageStyles } from '../components/profile/ProfilePageStyles';
import api from '../utils/api';
import { handleEmailPaste, preventEmailSpaceKeyDown, stripEmailSpaces } from '../utils/emailInput';
import { findAvailabilityConflict } from '../utils/availabilityConflict';
import { getErrorMessage } from '../utils/errors';
import type { Doctor } from '../components/DoctorModal';
import { getUploadSizeError } from '../utils/uploadLimits';
import { useImageFailure } from '../hooks/useImageFailure';
import { useMediaToken } from '../hooks/useMediaToken';

interface Slot {
  id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  branch_name?: string;
  branch_id?: string;
  status?: string;
}

interface Branch {
  id: string;
  name: string;
  hospital_id?: string;
}

interface AppointmentSummary {
  total: number;
  todayCount: number;
  completed: number;
  upcoming: number;
  cancelled: number;
  patientsCount: number;
  followupCount: number;
}

const DAYS_ORDER = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

const DAY_OPTIONS: SearchableSelectOption[] = DAYS_ORDER.map((d) => ({
  value: d,
  label: d.charAt(0) + d.slice(1).toLowerCase(),
}));

const DURATION_OPTIONS: SearchableSelectOption[] = [
  { value: '15', label: '15 minutes' },
  { value: '20', label: '20 minutes' },
  { value: '30', label: '30 mins (Standard)' },
  { value: '45', label: '45 minutes' },
  { value: '60', label: '60 mins (1 hr)' },
];

export default function DoctorProfilePage() {
  const { message } = App.useApp();
  // Re-render with each new media token, so the image URLs built here carry it.
  useMediaToken();
  const navigate = useNavigate();

  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rawImage = doctor?.profile_image_url || (doctor as any)?.profileImageUrl;
  const resolvedPhoto = resolveImageUrl(rawImage);
  const { failed: photoFailed, onImageError } = useImageFailure(resolvedPhoto);

  // Availability slots
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);

  // Memoized branch options for SearchableSelect
  const branchOptions = useMemo<SearchableSelectOption[]>(() => {
    return branches.map((b) => ({
      value: b.id,
      label: b.name,
    }));
  }, [branches]);

  // Add weekly schedule slot inline form state
  const [showAddSlot, setShowAddSlot] = useState(false);
  const [newSlotDay, setNewSlotDay] = useState('MONDAY');
  const [newSlotStartTime, setNewSlotStartTime] = useState('09:00');
  const [newSlotEndTime, setNewSlotEndTime] = useState('17:00');
  const [newSlotDuration, setNewSlotDuration] = useState(30);
  const [newSlotBranchId, setNewSlotBranchId] = useState('');
  const [isSubmittingSlot, setIsSubmittingSlot] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [deletingSlotId, setDeletingSlotId] = useState<string | null>(null);

  // Appointments summary counts
  const [summary, setSummary] = useState<AppointmentSummary>({
    total: 0,
    todayCount: 0,
    completed: 0,
    upcoming: 0,
    cancelled: 0,
    patientsCount: 0,
    followupCount: 0,
  });

  // Inline editing state for individual fields: 'name' | 'email' | 'phone' | null
  const [editingField, setEditingField] = useState<'name' | 'email' | 'phone' | null>(null);
  const [tempName, setTempName] = useState('');
  const [tempEmail, setTempEmail] = useState('');
  const [tempPhone, setTempPhone] = useState('');
  const [savingField, setSavingField] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Profile image upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const fetchDoctorProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/doctors/me');
      const data = res.data;
      setDoctor(data);

      if (data?.id) {
        fetchAvailability(data.id);
        fetchAppointmentStats(data.id);
      }
    } catch (err: any) {
      console.error('Failed to load doctor profile:', err);
      setError(getErrorMessage(err, 'Failed to fetch doctor profile.'));
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailability = async (doctorId: string) => {
    setSlotsLoading(true);
    try {
      const res = await api.get(`/doctor-availability/doctor/${doctorId}`);
      const data = res.data;
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
          ? data.data
          : [];
      setSlots(list);
    } catch (err) {
      console.warn('Could not load doctor slots:', err);
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  };

  const fetchBranches = async () => {
    try {
      const res = await api.get('branches');
      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
      setBranches(list);
    } catch (err) {
      console.warn('Could not load branches:', err);
      setBranches([]);
    }
  };

  const fetchAppointmentStats = async (doctorId: string) => {
    try {
      const res = await api.get('appointments', { params: { doctorId } });
      const raw = res.data;
      const appointmentsList: any[] = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.data)
          ? raw.data
          : [];

      const todayStr = new Date().toISOString().split('T')[0];
      const patientIdSet = new Set<string>();

      let todayCount = 0;
      let completed = 0;
      let upcoming = 0;
      let cancelled = 0;
      let followupCount = 0;

      appointmentsList.forEach((a) => {
        const aptDate = (a.appointment_date || a.appointmentDate || '').split('T')[0];
        if (aptDate === todayStr) {
          todayCount++;
        }
        const status = (a.status || '').toUpperCase();
        if (status === 'COMPLETED') completed++;
        else if (status === 'CANCELLED') cancelled++;
        else if (status === 'SCHEDULED' || status === 'CONFIRMED' || status === 'PENDING') upcoming++;

        const type = (a.type || a.appointment_type || '').toUpperCase();
        if (type.includes('FOLLOW')) followupCount++;

        const pId = a.patient_id || a.patientId || a.patient?.id;
        if (pId) patientIdSet.add(pId);
      });

      setSummary({
        total: appointmentsList.length,
        todayCount,
        completed,
        upcoming,
        cancelled,
        patientsCount: patientIdSet.size,
        followupCount,
      });
    } catch (err) {
      console.warn('Could not load doctor appointments stats:', err);
    }
  };

  useEffect(() => {
    fetchDoctorProfile();
    fetchBranches();
  }, []);

  // Inline field editing triggers
  const startEditing = (field: 'name' | 'email' | 'phone') => {
    if (!doctor) return;
    setFieldErrors({});
    if (field === 'name') setTempName(doctor.name || '');
    if (field === 'email') setTempEmail(doctor.email || '');
    if (field === 'phone') setTempPhone(doctor.phone || '');
    setEditingField(field);
  };

  const cancelEditing = () => {
    setEditingField(null);
    setFieldErrors({});
  };

  const saveInlineField = async (field: 'name' | 'email' | 'phone') => {
    if (!doctor) return;

    let payload: Record<string, any> = {};
    if (field === 'name') {
      const trimmed = tempName.trim();
      if (!trimmed) {
        setFieldErrors({ name: 'Doctor name cannot be empty' });
        return;
      }
      payload = { name: trimmed, fullName: trimmed };
    } else if (field === 'email') {
      const trimmed = tempEmail.trim();
      payload = { email: trimmed || null, contactEmail: trimmed || null };
    } else if (field === 'phone') {
      const trimmed = tempPhone.trim();
      payload = { phone: trimmed || null };
    }

    setSavingField(field);
    try {
      const res = await api.put('/doctors/me', payload);
      message.success(`${field === 'name' ? 'Name' : field === 'email' ? 'Email' : 'Phone'} updated successfully!`);
      setEditingField(null);
      if (res?.data) {
        setDoctor(res.data);
      } else {
        fetchDoctorProfile();
      }
    } catch (err: any) {
      console.error(`Failed to update doctor ${field}:`, err);
      message.error(getErrorMessage(err, `Failed to update ${field}.`));
    } finally {
      setSavingField(null);
    }
  };

  // Inline Profile Photo Upload & Remove
  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      message.error('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    const sizeError = getUploadSizeError(file);
    if (sizeError) {
      message.error(sizeError);
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'doctor-profiles');

      let uploadedUrl = '';
      try {
        const res = await api.post('/upload/image', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        uploadedUrl = res.data?.data?.url || res.data?.url || '';
      } catch {
        const fallbackRes = await api.post('/doctors/upload-image', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        uploadedUrl = fallbackRes.data?.data?.url || fallbackRes.data?.url || '';
      }

      if (!uploadedUrl) {
        throw new Error('Server did not return image URL.');
      }

      await api.put('/doctors/me', { profile_image_url: uploadedUrl });
      message.success('Profile photo updated successfully!');

      fetchDoctorProfile();
    } catch (err: any) {
      console.error('Failed to upload doctor photo:', err);
      message.error(getErrorMessage(err, 'Failed to upload photo.'));
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    if (!doctor) return;
    setIsUploadingPhoto(true);
    try {
      await api.put('/doctors/me', { profile_image_url: null });
      message.success('Profile photo removed.');
      fetchDoctorProfile();
    } catch (err: any) {
      console.error('Failed to remove doctor photo:', err);
      message.error(getErrorMessage(err, 'Failed to remove photo.'));
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Add weekly schedule slot handler
  const handleAddWeeklySlot = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!doctor?.id) return;
    if (newSlotEndTime <= newSlotStartTime) {
      setSlotError('End time must be after start time.');
      return;
    }
    const branchToUse =
      newSlotBranchId ||
      doctor.branch_id ||
      (branches.length > 0 ? branches[0]?.id || '' : '');
    const conflict = findAvailabilityConflict(slots, {
      branch_id: branchToUse,
      day_of_week: newSlotDay,
      start_time: newSlotStartTime,
      end_time: newSlotEndTime,
    });
    if (conflict) {
      setSlotError(conflict);
      return;
    }
    setIsSubmittingSlot(true);
    setSlotError(null);
    try {
      await api.post('doctor-availability', {
        doctor_id: doctor.id,
        branch_id: branchToUse || undefined,
        day_of_week: newSlotDay,
        start_time: newSlotStartTime,
        end_time: newSlotEndTime,
        slot_length: newSlotDuration,
        status: 'ACTIVE',
      });
      message.success(`Weekly schedule added for ${newSlotDay}!`);
      setShowAddSlot(false);
      fetchAvailability(doctor.id);
    } catch (err: any) {
      console.error('Failed to add schedule slot:', err);
      setSlotError(getErrorMessage(err, 'Failed to add weekly schedule slot.'));
    } finally {
      setIsSubmittingSlot(false);
    }
  };

  // Delete weekly schedule slot handler
  const handleDeleteSlot = async (slotId: string, day: string) => {
    if (!doctor?.id) return;
    setDeletingSlotId(slotId);
    try {
      await api.delete(`doctor-availability/${slotId}`);
      message.success(`Removed slot on ${day}.`);
      fetchAvailability(doctor.id);
    } catch (err: any) {
      console.error('Failed to remove slot:', err);
      message.error(getErrorMessage(err, 'Failed to remove schedule slot.'));
    } finally {
      setDeletingSlotId(null);
    }
  };

  // Resolved Avatar image
  const defaultAvatar = getDoctorDefaultAvatar(doctor);
  const hasCustomPhoto = Boolean(resolvedPhoto && !photoFailed);
  const displayPhotoSrc = !resolvedPhoto || photoFailed ? defaultAvatar : resolvedPhoto;

  // Group slots by day of week
  const slotsByDay = useMemo(() => {
    const map = new Map<string, Slot[]>();
    DAYS_ORDER.forEach((day) => map.set(day, []));

    slots.forEach((s) => {
      const day = (s.day_of_week || '').toUpperCase();
      if (map.has(day)) {
        map.get(day)!.push(s);
      }
    });

    return map;
  }, [slots]);

  const isActive = Boolean(
    (!doctor?.status || String(doctor.status).toUpperCase() === 'ACTIVE') &&
    doctor?.is_active !== false,
  );

  if (loading) {
    return (
      <div className="doctor-profile-wrapper">
        <div className="doctor-profile-loading">
          <Activity size={32} className="animate-spin text-teal-700" />
          <span style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>
            Loading doctor profile & clinical workspace…
          </span>
        </div>
      </div>
    );
  }

  if (error || !doctor) {
    return (
      <div className="doctor-profile-wrapper">
        <div className="doctor-profile-error">
          <AlertCircle size={40} style={{ color: '#ef4444' }} />
          <h2 style={{ fontSize: 18, fontWeight: 750, color: '#0f172a', margin: '12px 0 6px' }}>
            Doctor Profile Not Found
          </h2>
          <p style={{ fontSize: 13.5, color: '#64748b', marginBottom: 20, maxWidth: 440 }}>
            {error || 'Could not find an active doctor record associated with your user account.'}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={fetchDoctorProfile}
              className="doctor-card-secondary-btn"
              style={{ width: 'auto', padding: '0 20px' }}
            >
              <RefreshCw size={14} />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/appointments/today')}
              className="doctor-card-secondary-btn"
              style={{ width: 'auto', padding: '0 18px' }}
            >
              <span>Today's Appointments</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const addressText =
    [doctor.address_line_1, doctor.address_line_2, doctor.city, doctor.state, doctor.pincode]
      .filter(Boolean)
      .join(', ') ||
    doctor.clinic_address ||
    'Main Health Complex, Anna Nagar, Chennai';

  const stats = [
    { label: 'Total Patients', value: summary.patientsCount, Icon: Users, tint: '#f0fdfa', ink: '#0f766e' },
    { label: 'Total Appointments', value: summary.total, Icon: CalendarCheck, tint: '#ecfeff', ink: '#0e7490' },
    { label: 'Completed Consultations', value: summary.completed, Icon: CheckCircle2, tint: '#f0fdf4', ink: '#15803d' },
    { label: 'Upcoming Scheduled', value: summary.upcoming, Icon: Clock3, tint: '#eff6ff', ink: '#1d4ed8' },
    { label: 'Cancelled / No-show', value: summary.cancelled, Icon: XCircle, tint: '#fff1f2', ink: '#be123c' },
    { label: 'Follow-up Patients', value: summary.followupCount, Icon: RotateCcw, tint: '#fffbeb', ink: '#b45309' },
  ];

  const openAddSlot = (day?: string) => {
    if (day) setNewSlotDay(day);
    setShowAddSlot(true);
    setSlotError(null);
  };

  return (
    <div className="dpd">
        {/* ── Hero band: photo, name, status, contact and quick links ── */}
        <section className="dpd-hero" aria-label="Doctor">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handlePhotoFileChange}
            accept="image/png,image/jpeg,image/webp,image/jpg"
            style={{ display: 'none' }}
            aria-label="Upload Profile Photo File"
          />
          <div className="dpd-photo-wrap">
            <div className="dpd-photo-ring">
              <img
                src={displayPhotoSrc}
                alt={doctor.name || 'Doctor'}
                className={`dpd-photo ${!hasCustomPhoto ? 'is-default' : ''}`}
                onError={onImageError}
              />
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPhoto}
              className="dpd-photo-btn"
              title={isUploadingPhoto ? 'Uploading…' : hasCustomPhoto ? 'Change Photo' : 'Upload Photo'}
              aria-label="Change Profile Photo"
            >
              {isUploadingPhoto ? <Loader2 size={17} className="animate-spin" /> : <Camera size={17} />}
            </button>
            {hasCustomPhoto && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                disabled={isUploadingPhoto}
                className="dpd-photo-remove"
                title="Remove custom photo"
                aria-label="Remove Profile Photo"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>

          <div className="dpd-identity">
            <h1 className="dpd-eyebrow">Doctor Profile</h1>
            <span className="dpd-verified">
              <ShieldCheck size={15} />
              <span>Verified Practicing Doctor</span>
            </span>

            {editingField === 'name' ? (
              <div className="doctor-inline-editor dpd-name-editor">
                <label htmlFor="inline-doc-name" className="doctor-field-micro-label">
                  Doctor Name
                </label>
                <div className="doctor-inline-input-row">
                  <input
                    id="inline-doc-name"
                    aria-label="Doctor Name"
                    type="text"
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveInlineField('name');
                      if (e.key === 'Escape') cancelEditing();
                    }}
                    className={`doctor-inline-input ${fieldErrors.name ? 'is-invalid' : ''}`}
                    placeholder="Enter full name"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => void saveInlineField('name')}
                    disabled={savingField === 'name'}
                    className="doctor-inline-save-btn"
                    title="Save name"
                    aria-label="Save Name"
                  >
                    {savingField === 'name' ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    disabled={savingField === 'name'}
                    className="doctor-inline-cancel-btn"
                    title="Cancel"
                    aria-label="Cancel Name"
                  >
                    <X size={12} />
                  </button>
                </div>
                {fieldErrors.name && <span className="doctor-inline-error">{fieldErrors.name}</span>}
              </div>
            ) : (
              <div className="dpd-name-row">
                <h2 className="dpd-name">{doctor.name}</h2>
                <button
                  type="button"
                  onClick={() => startEditing('name')}
                  className="dpd-icon-btn"
                  title="Edit doctor name"
                  aria-label="Edit Name"
                >
                  <Pencil size={15} />
                </button>
              </div>
            )}

            <p className="dpd-specialization">{doctor.specialization || 'General Practitioner'}</p>

            <div className="dpd-pills">
              <span className={`dpd-pill dpd-pill-status ${isActive ? '' : 'is-inactive'}`}>
                <span className="dpd-pill-dot" />
                <span>{isActive ? 'Active Doctor' : 'Inactive'}</span>
              </span>
              {doctor.user_account_id ? (
                <span className="dpd-pill dpd-pill-linked">
                  <UserCheck size={13} />
                  <span>Account Linked</span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="dpd-contact">
            {/* Support (Email), editable in place */}
            <div className="dpd-contact-row">
              <span className="dpd-contact-icon">
                <Mail size={19} />
              </span>
              <div className="dpd-contact-body">
                <div className="dpd-contact-label">Support (Email)</div>
                {editingField === 'email' ? (
                  <div className="doctor-inline-input-row" style={{ marginTop: 4 }}>
                    <input
                      type="email"
                      aria-label="Doctor Email"
                      value={tempEmail}
                      onPaste={(e) => handleEmailPaste(e, setTempEmail)}
                      onChange={(e) => setTempEmail(stripEmailSpaces(e.target.value))}
                      onKeyDown={(e) => {
                        preventEmailSpaceKeyDown(e);
                        if (e.key === 'Enter') void saveInlineField('email');
                        if (e.key === 'Escape') cancelEditing();
                      }}
                      className="doctor-inline-input"
                      placeholder="e.g. doctor@hospital.com"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void saveInlineField('email')}
                      disabled={savingField === 'email'}
                      className="doctor-inline-save-btn"
                      title="Save email"
                      aria-label="Save Email"
                    >
                      {savingField === 'email' ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      disabled={savingField === 'email'}
                      className="doctor-inline-cancel-btn"
                      title="Cancel"
                      aria-label="Cancel Email"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : doctor.email ? (
                  <a href={`mailto:${doctor.email}`} className="dpd-contact-value">
                    {doctor.email}
                  </a>
                ) : (
                  <span className="dpd-contact-value dpd-contact-empty">No email recorded</span>
                )}
              </div>
              {editingField !== 'email' && (
                <button
                  type="button"
                  onClick={() => startEditing('email')}
                  className="dpd-icon-btn"
                  title="Edit email address"
                  aria-label="Edit Email"
                >
                  <Pencil size={14} />
                </button>
              )}
            </div>

            {/* Call Me (Phone), editable in place */}
            <div className="dpd-contact-row">
              <span className="dpd-contact-icon">
                <Phone size={19} />
              </span>
              <div className="dpd-contact-body">
                <div className="dpd-contact-label">Call Me (Phone)</div>
                {editingField === 'phone' ? (
                  <div className="doctor-inline-input-row" style={{ marginTop: 4 }}>
                    <input
                      type="tel"
                      aria-label="Doctor Phone"
                      value={tempPhone}
                      onChange={(e) => setTempPhone(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void saveInlineField('phone');
                        if (e.key === 'Escape') cancelEditing();
                      }}
                      className="doctor-inline-input"
                      placeholder="e.g. 9876543210"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void saveInlineField('phone')}
                      disabled={savingField === 'phone'}
                      className="doctor-inline-save-btn"
                      title="Save phone"
                      aria-label="Save Phone"
                    >
                      {savingField === 'phone' ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      disabled={savingField === 'phone'}
                      className="doctor-inline-cancel-btn"
                      title="Cancel"
                      aria-label="Cancel Phone"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : doctor.phone ? (
                  <a href={`tel:${doctor.phone}`} className="dpd-contact-value">
                    {doctor.phone}
                  </a>
                ) : (
                  <span className="dpd-contact-value dpd-contact-empty">No phone recorded</span>
                )}
              </div>
              {editingField !== 'phone' && (
                <button
                  type="button"
                  onClick={() => startEditing('phone')}
                  className="dpd-icon-btn"
                  title="Edit phone number"
                  aria-label="Edit Phone"
                >
                  <Pencil size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="dpd-hero-actions">
            <button type="button" onClick={() => navigate('/appointments/today')} className="dpd-btn dpd-btn-light">
              <CalendarClock size={15} />
              <span>Today's Schedule</span>
            </button>
            <button type="button" onClick={() => navigate('/availability')} className="dpd-btn dpd-btn-ghost">
              <Clock size={15} />
              <span>Consulting Hours</span>
            </button>
          </div>
        </section>

        {/* ── Professional & Clinical Credentials strip ── */}
        <section className="dpd-creds" aria-label="Professional & Clinical Credentials">
          <div className="dpd-cred">
            <span className="dpd-cred-icon">
              <Award size={20} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="dpd-cred-label">Specialization</div>
              <div className="dpd-cred-value">{doctor.specialization || 'General Practitioner'}</div>
            </div>
          </div>
          <div className="dpd-cred">
            <span className="dpd-cred-icon">
              <GraduationCap size={20} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="dpd-cred-label">Qualification</div>
              <div className="dpd-cred-value">
                <DoctorQualificationView qualification={doctor.qualification} maxVisible={3} />
              </div>
            </div>
          </div>
          <div className="dpd-cred">
            <span className="dpd-cred-icon">
              <IdCard size={20} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="dpd-cred-label">Registration No.</div>
              <div className="dpd-cred-value">
                {doctor.medical_registration_number ? (
                  <span>{doctor.medical_registration_number}</span>
                ) : (
                  <span className="dpd-cred-muted">Not recorded</span>
                )}
              </div>
            </div>
          </div>
          <div className="dpd-cred">
            <span className="dpd-cred-icon">
              <Briefcase size={20} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="dpd-cred-label">Clinical Experience</div>
              <div className="dpd-cred-value">
                {doctor.years_of_experience !== null && doctor.years_of_experience !== undefined ? (
                  <>
                    <span>{doctor.years_of_experience} Years</span> in Practice
                  </>
                ) : (
                  <span className="dpd-cred-muted">Not specified</span>
                )}
              </div>
            </div>
          </div>
        </section>

        <div className="dpd-body">
        {/* ── Patient & Consultation Summary ── */}
        <section className="dpd-section" aria-label="Patient & Consultation Summary">
          <div className="dpd-summary">
            <div className="dpd-summary-intro">
              <h2 className="dpd-h2">Patient & Consultation Summary</h2>
              <p className="dpd-lead">Live practice metrics and workload</p>
              <div className="dpd-today">
                <div className="dpd-today-ring">
                  <div className="dpd-today-inner">{summary.todayCount}</div>
                </div>
                <div>
                  <div className="dpd-today-label">Today's Patients</div>
                  <div className="dpd-today-note">Appointments dated today</div>
                </div>
              </div>
            </div>
            <div className="dpd-stats">
              {stats.map(({ label, value, Icon, tint, ink }) => (
                <div key={label} className="dpd-stat">
                  <span className="dpd-stat-icon" style={{ background: tint, color: ink }}>
                    <Icon size={19} />
                  </span>
                  <div>
                    <div className="dpd-stat-value">{value}</div>
                    <div className="dpd-stat-label">{label}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Weekly Schedule & Availability ── */}
        <section className="dpd-section" aria-label="Weekly Schedule & Availability">
          <div className="dpd-section-head">
            <div>
              <h2 className="dpd-h2">Weekly Schedule & Availability</h2>
              <p className="dpd-lead">Regular consultation timing by day</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddSlot(!showAddSlot);
                setSlotError(null);
              }}
              className={`dpd-btn ${showAddSlot ? 'dpd-btn-outline' : 'dpd-btn-solid'}`}
              aria-label="Add Weekly Schedule"
            >
              {showAddSlot ? <X size={15} /> : <Plus size={15} />}
              <span>{showAddSlot ? 'Cancel' : 'Add Schedule'}</span>
            </button>
          </div>

          {showAddSlot && (
            <form onSubmit={handleAddWeeklySlot} className="doctor-slot-inline-form">
              <div className="doctor-slot-form-title">
                <Sparkles size={13} style={{ color: '#0f766e' }} />
                <span>New Consultation Slot</span>
              </div>

              <div className="doctor-slot-form-grid">
                <div className="doctor-form-field">
                  <label htmlFor="slot-day-select" className="doctor-field-micro-label">
                    Day of Week
                  </label>
                  <SearchableSelect
                    id="slot-day-select"
                    aria-label="Day of Week"
                    value={newSlotDay}
                    onChange={(val) => setNewSlotDay(val)}
                    options={DAY_OPTIONS}
                    searchable={false}
                    placeholder="Select Day"
                  />
                </div>

                <div className="doctor-form-field">
                  <label htmlFor="slot-start-time" className="doctor-field-micro-label">
                    Start Time
                  </label>
                  <div className="doctor-time-input-wrapper">
                    <input
                      id="slot-start-time"
                      aria-label="Start Time"
                      type="time"
                      value={newSlotStartTime}
                      onChange={(e) => setNewSlotStartTime(e.target.value)}
                      className="doctor-custom-time-input"
                      required
                    />
                  </div>
                </div>

                <div className="doctor-form-field">
                  <label htmlFor="slot-end-time" className="doctor-field-micro-label">
                    End Time
                  </label>
                  <div className="doctor-time-input-wrapper">
                    <input
                      id="slot-end-time"
                      aria-label="End Time"
                      type="time"
                      value={newSlotEndTime}
                      onChange={(e) => setNewSlotEndTime(e.target.value)}
                      className="doctor-custom-time-input"
                      required
                    />
                  </div>
                </div>

                <div className="doctor-form-field">
                  <label htmlFor="slot-duration-select" className="doctor-field-micro-label">
                    Slot Duration
                  </label>
                  <SearchableSelect
                    id="slot-duration-select"
                    aria-label="Slot Duration"
                    value={String(newSlotDuration)}
                    onChange={(val) => setNewSlotDuration(Number(val))}
                    options={DURATION_OPTIONS}
                    searchable={false}
                    placeholder="Select Duration"
                  />
                </div>

                {branches.length > 1 && (
                  <div className="doctor-form-field" style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="slot-branch-select" className="doctor-field-micro-label">
                      Consulting Branch / Clinic Location
                    </label>
                    <SearchableSelect
                      id="slot-branch-select"
                      aria-label="Branch Location"
                      value={newSlotBranchId || doctor?.branch_id || (branches[0]?.id || '')}
                      onChange={(val) => setNewSlotBranchId(val)}
                      options={branchOptions}
                      searchable={branches.length > 5}
                      placeholder="Select Branch"
                    />
                  </div>
                )}
              </div>

              {slotError && (
                <div className="doctor-inline-error" style={{ marginTop: 4 }}>
                  {slotError}
                </div>
              )}

              <div className="doctor-slot-form-actions">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddSlot(false);
                    setSlotError(null);
                  }}
                  disabled={isSubmittingSlot}
                  className="doctor-slot-cancel-btn"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSlot}
                  className="doctor-slot-save-btn"
                  aria-label="Save Schedule Slot"
                >
                  {isSubmittingSlot ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Check size={13} />
                      <span>Save Schedule Slot</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {slotsLoading ? (
            <div className="dpd-empty">
              <Activity size={18} className="animate-spin text-teal-700" />
              <span>Loading weekly consultation slots…</span>
            </div>
          ) : slots.length === 0 ? (
            <div className="dpd-empty">
              <Calendar size={28} style={{ color: '#94a3b8' }} />
              <span style={{ fontWeight: 600, color: '#334155' }}>No Regular Slots Configured</span>
              <span style={{ fontSize: 12, color: '#64748b', maxWidth: 260 }}>
                Consulting hours have not been registered for this doctor.
              </span>
              <button type="button" onClick={() => openAddSlot()} className="dpd-btn dpd-btn-outline">
                <Plus size={14} />
                <span>Add Schedule Slot</span>
              </button>
            </div>
          ) : (
            <div className="dpd-week">
              {DAYS_ORDER.map((day) => {
                const daySlots = slotsByDay.get(day) || [];
                const hasSlots = daySlots.length > 0;
                return (
                  <div key={day} className={`dpd-day ${hasSlots ? 'has-slots' : 'is-off'}`}>
                    <div className="dpd-day-head">
                      <span className="dpd-day-name">{day}</span>
                    </div>
                    {hasSlots ? (
                      daySlots.map((s) => (
                        <div
                          key={s.id}
                          className="dpd-slot"
                          title={`${s.start_time} - ${s.end_time}${s.branch_name ? ` (${s.branch_name})` : ''}`}
                        >
                          <span className="dpd-slot-time">
                            {s.start_time} - {s.end_time}
                          </span>
                          {s.branch_name && <span className="dpd-slot-branch">({s.branch_name})</span>}
                          <button
                            type="button"
                            onClick={() => void handleDeleteSlot(s.id, day)}
                            disabled={deletingSlotId === s.id}
                            className="dpd-slot-delete"
                            title="Delete this slot"
                            aria-label={`Delete ${day} slot ${s.start_time} - ${s.end_time}`}
                          >
                            {deletingSlotId === s.id ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <X size={11} />
                            )}
                          </button>
                        </div>
                      ))
                    ) : (
                      <span className="dpd-day-off">Day Off</span>
                    )}
                    <button
                      type="button"
                      onClick={() => openAddSlot(day)}
                      className="dpd-day-add"
                      aria-label={`Add slot for ${day}`}
                    >
                      + Add
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        </div>

        {/* ── Hospital & Clinic Assignment, Media & External Channels ── */}
        <div className="dpd-bottom">
          <section className="dpd-hospital" aria-label="Hospital & Clinic Assignment">
            <div className="dpd-place-head">
              <span className="dpd-place-badge">
                <Hospital size={18} />
              </span>
              <div>
                <h2 className="dpd-h3">Hospital & Clinic Assignment</h2>
                <p className="dpd-lead">Physical consultation base and branch linkage</p>
              </div>
            </div>
            <dl className="dpd-places">
              <div className="dpd-place">
                <span className="dpd-place-icon">
                  <Hospital size={16} />
                </span>
                <div className="dpd-place-body">
                  <dt className="dpd-fact-label">Affiliated Hospital / Practice</dt>
                  <dd className="dpd-place-value">
                    {doctor.hospital_name || doctor.clinic_address || 'Dr. Narendran Care Center'}
                  </dd>
                </div>
              </div>
              <div className="dpd-place">
                <span className="dpd-place-icon">
                  <GitBranch size={16} />
                </span>
                <div className="dpd-place-body">
                  <dt className="dpd-fact-label">Assigned Branch / Clinic</dt>
                  <dd className="dpd-place-value">{doctor.branch_name || 'Main Medical Campus'}</dd>
                </div>
              </div>
              <div className="dpd-place dpd-place-address">
                <span className="dpd-place-icon">
                  <MapPin size={16} />
                </span>
                <div className="dpd-place-body">
                  <dt className="dpd-fact-label">Physical Practice Address</dt>
                  <dd className="dpd-place-value">
                    <span>{addressText}</span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dpd-place-map"
                    >
                      <MapPinned size={12} />
                      <span>View on map</span>
                    </a>
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          {doctor.podcast_url ? (
            <section className="dpd-media" aria-label="Media & External Channels">
              <h2 className="dpd-h3">Media & External Channels</h2>
              <p className="dpd-lead">Clinical discussions, podcasts, and video links</p>
              <div className="dpd-fact-label" style={{ marginTop: 8 }}>
                Podcast / Video URL
              </div>
              <div className="dpd-media-row">
                <span className="dpd-media-play">
                  <Play size={15} fill="currentColor" />
                </span>
                <a
                  href={doctor.podcast_url || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dpd-media-link"
                >
                  {doctor.podcast_url}
                </a>
                <a
                  href={doctor.podcast_url || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="dpd-media-open"
                >
                  <span>Open</span>
                  <ExternalLink size={13} />
                </a>
              </div>
            </section>
          ) : null}
        </div>

      <ProfilePageStyles />
      <DoctorProfileStyles />
    </div>
  );
}
