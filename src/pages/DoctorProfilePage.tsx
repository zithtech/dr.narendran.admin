import { App } from 'antd';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Clock3,
  ExternalLink,
  Flame,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import SearchableSelect, { type SearchableSelectOption } from '../components/ui/SearchableSelect';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../utils/doctorAvatar';
import { DoctorQualificationView } from '../components/DoctorQualificationBadge';
import { ProfilePageStyles } from '../components/profile/ProfilePageStyles';
import api from '../utils/api';
import { handleEmailPaste, preventEmailSpaceKeyDown, stripEmailSpaces } from '../utils/emailInput';
import { findAvailabilityConflict } from '../utils/availabilityConflict';
import { getErrorMessage } from '../utils/errors';
import type { Doctor } from '../components/DoctorModal';
import { getUploadSizeError } from '../utils/uploadLimits';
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
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [doctor?.id, doctor?.profile_image_url, (doctor as any)?.profileImageUrl]);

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
      setImgError(false);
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
  const rawImage = doctor?.profile_image_url || (doctor as any)?.profileImageUrl;
  const resolvedPhoto = resolveImageUrl(rawImage);
  const hasCustomPhoto = Boolean(resolvedPhoto && !imgError);
  const displayPhotoSrc = !resolvedPhoto || imgError ? defaultAvatar : resolvedPhoto;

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
          <Activity size={32} className="animate-spin text-blue-600" />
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

  return (
    <div className="doctor-profile-container">
      {/* ── Top Header Bar ── */}
      <div className="doctor-profile-topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="doctor-profile-title">Doctor Profile</h1>
            <span className="doctor-card-status-pill">
              <span className={`doctor-status-dot ${isActive ? 'is-active' : ''}`} />
              <span>{isActive ? 'Active Doctor' : 'Inactive'}</span>
            </span>
            {doctor.user_account_id ? (
              <span className="doctor-card-account-pill">
                <UserCheck size={11} style={{ color: '#16a34a' }} />
                <span>Account Linked</span>
              </span>
            ) : null}
          </div>
          <p className="doctor-profile-subtitle">
            Verified practitioner credentials, clinical practice records, and weekly consulting schedule.
          </p>
        </div>

        {/* Topbar Quick Navigation */}
        <div className="doctor-topbar-actions">
          <button
            type="button"
            onClick={() => navigate('/appointments/today')}
            className="doctor-topbar-secondary-btn"
          >
            <CalendarClock size={14} style={{ color: '#2563eb' }} />
            <span>Today's Schedule</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/availability')}
            className="doctor-topbar-secondary-btn"
          >
            <Clock size={14} style={{ color: '#16a34a' }} />
            <span>Consulting Hours</span>
          </button>
        </div>
      </div>

      {/* ── Two-Column Split Layout matching Doctor Drawer ── */}
      <div className="doctor-drawer-split">
        {/* ══════════════════════════════════════════════════════════════════════
            LEFT SIDE: Doctor Profile Card (Matching Doctor View Reference Layout)
            ══════════════════════════════════════════════════════════════════════ */}
        <aside className="doctor-drawer-left">
          <div className="doctor-ref-card">
            {/* Hidden File Input for Direct Inline Photo Upload */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handlePhotoFileChange}
              accept="image/png,image/jpeg,image/webp,image/jpg"
              style={{ display: 'none' }}
              aria-label="Upload Profile Photo File"
            />

            {/* Doctor Photo Header with Enhanced Upload Controls */}
            <div className="doctor-card-photo-hero">
              <img
                src={displayPhotoSrc}
                alt={doctor.name || 'Doctor'}
                className={`doctor-card-photo ${!hasCustomPhoto ? 'doctor-card-photo-default' : ''}`}
                onError={() => setImgError(true)}
              />

              {/* Inline Photo Overlay Controls */}
              <div className="doctor-photo-actions-overlay">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingPhoto}
                  className="doctor-photo-btn"
                  title="Upload / Change Photo"
                  aria-label="Change Profile Photo"
                >
                  {isUploadingPhoto ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Camera size={12} />
                  )}
                  <span>{isUploadingPhoto ? 'Uploading…' : hasCustomPhoto ? 'Change Photo' : 'Upload Photo'}</span>
                </button>

                {hasCustomPhoto && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={isUploadingPhoto}
                    className="doctor-photo-remove-btn"
                    title="Remove custom photo"
                    aria-label="Remove Profile Photo"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <div className="doctor-card-photo-badge">
                <Stethoscope size={13} />
                <span>Verified Practicing Doctor</span>
              </div>
            </div>

            {/* Doctor Details Body */}
            <div className="doctor-card-body">
              {/* Doctor Name with Inline Edit */}
              <div className="doctor-card-name-block">
                {editingField === 'name' ? (
                  <div className="doctor-inline-editor">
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
                        {savingField === 'name' ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={12} />
                        )}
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
                    {fieldErrors.name && (
                      <span className="doctor-inline-error">{fieldErrors.name}</span>
                    )}
                  </div>
                ) : (
                  <div className="doctor-name-display-group">
                    <h2 className="doctor-card-name">{doctor.name}</h2>
                    <button
                      type="button"
                      onClick={() => startEditing('name')}
                      className="doctor-inline-edit-btn"
                      title="Edit doctor name"
                      aria-label="Edit Name"
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                )}

                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="doctor-card-status-pill">
                    <span className={`doctor-status-dot ${isActive ? 'is-active' : ''}`} />
                    <span>{isActive ? 'Active Doctor' : 'Inactive'}</span>
                  </span>
                  {doctor.user_account_id ? (
                    <span className="doctor-card-account-pill">
                      <UserCheck size={11} style={{ color: '#16a34a' }} />
                      <span>Account Linked</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="doctor-card-divider" />

              {/* Section 1: Professional & Clinical Credentials */}
              <div className="doctor-card-section">
                <div className="doctor-card-section-head">
                  <span className="doctor-section-icon-badge" style={{ background: '#eff6ff', color: '#2563eb' }}>
                    <Stethoscope size={13} />
                  </span>
                  <span className="doctor-card-section-title">Professional & Clinical Credentials</span>
                </div>

                <div className="doctor-card-cred-list">
                  <div className="doctor-card-cred-row">
                    <span className="doctor-card-cred-label">Specialization</span>
                    <span className="doctor-card-cred-val" style={{ color: '#1d4ed8', fontWeight: 700 }}>
                      {doctor.specialization || 'General Practitioner'}
                    </span>
                  </div>

                  <div className="doctor-card-cred-row" style={{ alignItems: 'flex-start' }}>
                    <span className="doctor-card-cred-label" style={{ paddingTop: 3 }}>Qualification</span>
                    <DoctorQualificationView qualification={doctor.qualification} maxVisible={3} />
                  </div>

                  <div className="doctor-card-cred-row">
                    <span className="doctor-card-cred-label">Registration No.</span>
                    {doctor.medical_registration_number ? (
                      <span className="doctor-card-reg-pill">
                        {doctor.medical_registration_number}
                      </span>
                    ) : (
                      <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: 11.5 }}>Not recorded</span>
                    )}
                  </div>

                  <div className="doctor-card-cred-row">
                    <span className="doctor-card-cred-label">Clinical Experience</span>
                    <span className="doctor-card-cred-val" style={{ fontWeight: 600 }}>
                      {doctor.years_of_experience !== null && doctor.years_of_experience !== undefined ? (
                        <>
                          <span>{doctor.years_of_experience} Years</span> in Practice
                        </>
                      ) : (
                        'Not specified'
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="doctor-card-divider" />

              {/* Section 2: Support / Email with Inline Edit */}
              <div className="doctor-card-section">
                <div className="doctor-card-section-head">
                  <span className="doctor-section-icon-badge" style={{ background: '#ecfdf5', color: '#059669' }}>
                    <Mail size={13} />
                  </span>
                  <span className="doctor-card-section-title">Support (Email)</span>
                  {editingField !== 'email' && (
                    <button
                      type="button"
                      onClick={() => startEditing('email')}
                      className="doctor-inline-field-edit-btn"
                      title="Edit email address"
                      aria-label="Edit Email"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>

                {editingField === 'email' ? (
                  <div className="doctor-inline-editor" style={{ paddingLeft: 30, marginTop: 4 }}>
                    <div className="doctor-inline-input-row">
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
                        {savingField === 'email' ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={12} />
                        )}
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
                  </div>
                ) : (
                  <div className="doctor-card-section-text" style={{ paddingLeft: 30 }}>
                    {doctor.email ? (
                      <a href={`mailto:${doctor.email}`} className="doctor-card-link">
                        {doctor.email}
                      </a>
                    ) : (
                      <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                        No email recorded
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="doctor-card-divider" />

              {/* Section 3: Call Me / Phone with Inline Edit */}
              <div className="doctor-card-section">
                <div className="doctor-card-section-head">
                  <span className="doctor-section-icon-badge" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
                    <Phone size={13} />
                  </span>
                  <span className="doctor-card-section-title">Call Me (Phone)</span>
                  {editingField !== 'phone' && (
                    <button
                      type="button"
                      onClick={() => startEditing('phone')}
                      className="doctor-inline-field-edit-btn"
                      title="Edit phone number"
                      aria-label="Edit Phone"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>

                {editingField === 'phone' ? (
                  <div className="doctor-inline-editor" style={{ paddingLeft: 30, marginTop: 4 }}>
                    <div className="doctor-inline-input-row">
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
                        {savingField === 'phone' ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={12} />
                        )}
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
                  </div>
                ) : (
                  <div className="doctor-card-section-text" style={{ paddingLeft: 30 }}>
                    {doctor.phone ? (
                      <a href={`tel:${doctor.phone}`} className="doctor-card-link">
                        {doctor.phone}
                      </a>
                    ) : (
                      <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                        No phone recorded
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="doctor-card-divider" />

              {/* Navigation Action Buttons (No Edit Profile Button) */}
              <div className="doctor-card-actions">
                <button
                  type="button"
                  onClick={() => navigate('/appointments/today')}
                  className="doctor-card-secondary-btn"
                >
                  <CalendarClock size={13} />
                  <span>Today's Schedule</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/availability')}
                  className="doctor-card-secondary-btn"
                >
                  <Clock size={13} />
                  <span>Consulting Hours</span>
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* ══════════════════════════════════════════════════════════════════════
            RIGHT SIDE: Clinical Counts, Weekly Schedule & Practice Details
            ══════════════════════════════════════════════════════════════════════ */}
        <main className="doctor-drawer-right">
          {/* ══════════════════════════════════════════════════════════════════
              TOP SECTION: Patient & Appointment Counts (Left) + Weekly Schedule (Right)
              ══════════════════════════════════════════════════════════════════ */}
          <div className="doctor-right-top-split">
            {/* Left Side: Clinical Patient & Appointment Counts */}
            <div className="doctor-view-card doctor-counts-card">
              <div className="doctor-view-header">
                <div className="doctor-view-badge" style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#2563eb' }}>
                  <Activity size={16} />
                </div>
                <div>
                  <div className="doctor-view-title">Patient & Consultation Summary</div>
                  <div className="doctor-view-subtitle">Live practice metrics and workload</div>
                </div>
              </div>

              <div className="doctor-counts-list">
                <div className="doctor-count-row is-active-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#eff6ff', color: '#2563eb' }}>
                      <Users size={12} />
                    </span>
                    <span className="doctor-count-label">Total Patients</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#dbeafe', color: '#1e40af' }}>
                    {summary.patientsCount}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#ecfdf5', color: '#059669' }}>
                      <Flame size={12} />
                    </span>
                    <span className="doctor-count-label">Today's Patients</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#d1fae5', color: '#065f46' }}>
                    {summary.todayCount}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#eef2ff', color: '#4f46e5' }}>
                      <CalendarCheck size={12} />
                    </span>
                    <span className="doctor-count-label">Total Appointments</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#e0e7ff', color: '#3730a3' }}>
                    {summary.total}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#f0fdf4', color: '#16a34a' }}>
                      <CheckCircle2 size={12} />
                    </span>
                    <span className="doctor-count-label">Completed Consultations</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#dcfce7', color: '#15803d' }}>
                    {summary.completed}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#fffbeb', color: '#d97706' }}>
                      <Clock3 size={12} />
                    </span>
                    <span className="doctor-count-label">Upcoming Scheduled</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#fef3c7', color: '#92400e' }}>
                    {summary.upcoming}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#fef2f2', color: '#dc2626' }}>
                      <XCircle size={12} />
                    </span>
                    <span className="doctor-count-label">Cancelled / No-show</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#fee2e2', color: '#991b1b' }}>
                    {summary.cancelled}
                  </span>
                </div>

                <div className="doctor-count-row">
                  <div className="doctor-count-row-left">
                    <span className="doctor-count-icon-badge" style={{ background: '#faf5ff', color: '#7c3aed' }}>
                      <RotateCcw size={12} />
                    </span>
                    <span className="doctor-count-label">Follow-up Patients</span>
                  </div>
                  <span className="doctor-count-pill" style={{ background: '#f3e8ff', color: '#6b21a8' }}>
                    {summary.followupCount}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Side: Weekly Availability Schedule with Enhanced Dropdowns */}
            <div className="doctor-view-card doctor-schedule-card">
              <div className="doctor-view-header">
                <div className="doctor-view-badge" style={{ background: '#f0fdf4', borderColor: '#bbf7d0', color: '#16a34a' }}>
                  <Calendar size={16} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="doctor-view-title">Weekly Schedule & Availability</div>
                  <div className="doctor-view-subtitle">Regular consultation timing by day</div>
                </div>

                {/* Enhanced Add Schedule Button */}
                <button
                  type="button"
                  onClick={() => {
                    setShowAddSlot(!showAddSlot);
                    setSlotError(null);
                  }}
                  className="doctor-add-slot-btn"
                  aria-label="Add Weekly Schedule"
                >
                  {showAddSlot ? <X size={13} /> : <Plus size={13} />}
                  <span>{showAddSlot ? 'Cancel' : 'Add Schedule'}</span>
                </button>
              </div>

              {/* Enhanced Inline Add Schedule Form with Polished Dropdown UI */}
              {showAddSlot && (
                <form onSubmit={handleAddWeeklySlot} className="doctor-slot-inline-form">
                  <div className="doctor-slot-form-title">
                    <Sparkles size={13} style={{ color: '#16a34a' }} />
                    <span>New Consultation Slot</span>
                  </div>

                  <div className="doctor-slot-form-grid">
                    {/* Day of Week Dropdown (SearchableSelect) */}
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

                    {/* Start Time Input */}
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

                    {/* End Time Input */}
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

                    {/* Slot Duration Dropdown (SearchableSelect) */}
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

                    {/* Branch Location Dropdown (SearchableSelect) */}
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
                <div className="doctor-schedule-empty" style={{ minHeight: 180 }}>
                  <Activity size={18} className="animate-spin text-blue-500" />
                  <span>Loading weekly consultation slots…</span>
                </div>
              ) : slots.length === 0 ? (
                <div className="doctor-schedule-empty" style={{ minHeight: 180 }}>
                  <Calendar size={28} style={{ color: '#94a3b8' }} />
                  <span style={{ fontWeight: 600, color: '#475569' }}>No Regular Slots Configured</span>
                  <span style={{ fontSize: 11.5, color: '#94a3b8', textAlign: 'center', maxWidth: 220 }}>
                    Consulting hours have not been registered for this doctor.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddSlot(true);
                      setSlotError(null);
                    }}
                    className="doctor-card-secondary-btn"
                    style={{ width: 'auto', padding: '0 16px', height: 32, fontSize: 12, marginTop: 4 }}
                  >
                    <Plus size={13} />
                    <span>Add Schedule Slot</span>
                  </button>
                </div>
              ) : (
                <div className="doctor-week-grid">
                  {DAYS_ORDER.map((day) => {
                    const daySlots = slotsByDay.get(day) || [];
                    const hasSlots = daySlots.length > 0;
                    return (
                      <div
                        key={day}
                        className={`doctor-day-row ${hasSlots ? 'has-slots' : 'is-off'}`}
                      >
                        <div className="doctor-day-name">{day}</div>
                        <div className="doctor-day-slots">
                          {hasSlots ? (
                            daySlots.map((s) => (
                              <span key={s.id} className="doctor-slot-pill">
                                <Clock size={11} style={{ color: '#16a34a' }} />
                                <span>
                                  {s.start_time} - {s.end_time}
                                </span>
                                {s.branch_name && (
                                  <span className="doctor-slot-branch">({s.branch_name})</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSlot(s.id, day)}
                                  disabled={deletingSlotId === s.id}
                                  className="doctor-slot-delete-btn"
                                  title="Delete this slot"
                                  aria-label={`Delete ${day} slot ${s.start_time} - ${s.end_time}`}
                                >
                                  {deletingSlotId === s.id ? (
                                    <Loader2 size={10} className="animate-spin" />
                                  ) : (
                                    <X size={10} />
                                  )}
                                </button>
                              </span>
                            ))
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="doctor-day-off">Day Off</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewSlotDay(day);
                                  setShowAddSlot(true);
                                  setSlotError(null);
                                }}
                                className="doctor-day-add-slot-btn"
                                aria-label={`Add slot for ${day}`}
                              >
                                + Add
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              CARD 2: Hospital & Clinic Assignment
              ══════════════════════════════════════════════════════════════════ */}
          <div className="doctor-view-card">
            <div className="doctor-view-header">
              <div className="doctor-view-badge" style={{ background: '#fef3c7', borderColor: '#fde68a', color: '#b45309' }}>
                <Building2 size={16} />
              </div>
              <div>
                <div className="doctor-view-title">Hospital & Clinic Assignment</div>
                <div className="doctor-view-subtitle">Physical consultation base and branch linkage</div>
              </div>
            </div>

            <div className="doctor-grid-2col">
              <div className="doctor-info-field">
                <div className="doctor-info-label">Affiliated Hospital / Practice</div>
                <div className="doctor-info-value" style={{ fontWeight: 650, color: '#0f172a' }}>
                  {doctor.hospital_name || doctor.clinic_address || 'Dr. Narendran Care Center'}
                </div>
              </div>

              <div className="doctor-info-field">
                <div className="doctor-info-label">Assigned Branch / Clinic</div>
                <div className="doctor-info-value">
                  {doctor.branch_name || 'Main Medical Campus'}
                </div>
              </div>

              <div className="doctor-info-field" style={{ gridColumn: '1 / -1' }}>
                <div className="doctor-info-label">Physical Practice Address</div>
                <div className="doctor-info-value doctor-address-box">
                  <MapPin size={14} style={{ color: '#ef4444', flexShrink: 0, marginTop: 2 }} />
                  <span>
                    {[
                      doctor.address_line_1,
                      doctor.address_line_2,
                      doctor.city,
                      doctor.state,
                      doctor.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ') ||
                      doctor.clinic_address ||
                      'Main Health Complex, Anna Nagar, Chennai'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════════
              CARD 3: Media & External Channels
              ══════════════════════════════════════════════════════════════════ */}
          {doctor.podcast_url ? (
            <div className="doctor-view-card">
              <div className="doctor-view-header">
                <div className="doctor-view-badge" style={{ background: '#ffe4e6', borderColor: '#fecdd3', color: '#e11d48' }}>
                  <Video size={16} />
                </div>
                <div>
                  <div className="doctor-view-title">Media & External Channels</div>
                  <div className="doctor-view-subtitle">Clinical discussions, podcasts, and video links</div>
                </div>
              </div>

              <div className="doctor-grid-1col">
                <div className="doctor-info-field">
                  <div className="doctor-info-label">Podcast / Video URL</div>
                  <div className="doctor-info-value" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <a
                      href={doctor.podcast_url || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="doctor-card-link"
                      style={{ fontSize: 13 }}
                    >
                      {doctor.podcast_url}
                    </a>
                    <a
                      href={doctor.podcast_url || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="doctor-card-secondary-btn"
                      style={{ width: 'auto', padding: '0 12px', height: 28, fontSize: 11.5, flexShrink: 0 }}
                    >
                      <span>Open</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      {/* ── CSS Styles Scoped to Doctor Profile Page ── */}
      <ProfilePageStyles />
    </div>
  );
}
