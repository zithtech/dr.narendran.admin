import { App } from 'antd';
import {
  AlertCircle,
  Ban,
  CalendarPlus,
  Clock,
  Loader2,
  Phone,
  Stethoscope,
  Sun,
  Sunset,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useNow } from '../hooks/useNow';
import type { AppointmentSlot, DateSlotSummary } from '../types/appointment';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { toMobileInput, validateMobile } from '../utils/mobileInput';
import { istDateKey, isPastSlot, PAST_SLOT_MESSAGE } from '../utils/slotTime';
import type { Doctor } from './DoctorModal';
import type { Patient } from './PatientModal';
import { formatPatientDisplayName } from '../lib/format';
import { Field, Modal } from './ui/Modal';
import { Alert, Badge, cx } from './ui/primitives';
import { SearchableSelect, type SearchableSelectOption } from './ui/SearchableSelect';

interface ScheduleAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  preselectedDoctorId?: string | undefined;
  preselectedPatientId?: string | undefined;
  zIndex?: number | undefined;
}

export function validateAppointmentPatientName(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) {
    return 'Patient full name is required.';
  }
  if (trimmed.length < 2) {
    return 'Patient name must be at least 2 characters.';
  }
  if (trimmed.length > 100) {
    return 'Patient name cannot exceed 100 characters.';
  }
  if (/[0-9]/.test(val)) {
    return 'Numbers are not allowed in patient name.';
  }
  if (/[^a-zA-Z\s._-]/.test(val)) {
    return 'Patient name can only contain letters, spaces, hyphens, and periods.';
  }
  return undefined;
}

export function validateAppointmentPatientPhone(val: string, isRequired = true): string | undefined {
  if (!val.trim()) {
    return isRequired ? 'Patient phone number is required.' : undefined;
  }
  return validateMobile(val);
}

export function validateAppointmentPurpose(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) {
    return 'Please specify the purpose of the appointment.';
  }
  if (trimmed.length > 255) {
    return 'Purpose cannot exceed 255 characters.';
  }
  return undefined;
}

export function validateAppointmentNote(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 500) {
    return 'Note must be under 500 characters.';
  }
  return undefined;
}

const COMMON_PURPOSES = [
  'General Consultation',
  'Follow-up Visit',
  'Routine Health Checkup',
  'Second Opinion',
  'Review Lab Reports',
  'Medication Review',
];

export default function ScheduleAppointmentModal({
  isOpen,
  onClose,
  onSuccess,
  preselectedDoctorId,
  preselectedPatientId,
  zIndex,
}: ScheduleAppointmentModalProps) {
  const { message } = App.useApp();
  const now = useNow(isOpen);
  const todayStr = istDateKey(new Date(now));

  // Mode: existing vs new patient
  const [patientMode, setPatientMode] = useState<'existing' | 'new'>('existing');

  // Existing Patient state
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // New Patient state
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');

  // Doctor state
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  // Set once the active doctor list has loaded (see fetchDoctors), so an
  // inactive preselection is never used, even for one slot request.
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  /** Why the preselected doctor was replaced. Separate from `error`, which slot loading clears. */
  const [doctorNotice, setDoctorNotice] = useState('');

  // Schedule date & slots
  const [appointmentDate, setAppointmentDate] = useState(todayStr);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slots, setSlots] = useState<AppointmentSlot[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [dateBlockedReason, setDateBlockedReason] = useState<string>('');

  // Purpose & Notes
  const [purpose, setPurpose] = useState('General Consultation');
  const [patientNote, setPatientNote] = useState('');

  // Form handling
  const [submitting, setSubmitting] = useState(false);
  // Set synchronously, so a second submit (double click, Enter + click) that
  // arrives before `submitting` re-renders the button disabled is ignored.
  const submitLockRef = useRef(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  // Fetch doctors and patients on modal open
  const fetchDoctors = useCallback(async () => {
    setDoctorsLoading(true);
    try {
      const res = await api.get<Doctor[]>('doctors', { params: { status: 'ACTIVE' } });
      const rawList = Array.isArray(res.data) ? res.data : (res.data as any).data || [];
      const docList = rawList.filter(
        (d: any) => (!d.status || String(d.status).toUpperCase() === 'ACTIVE') && d.is_active !== false
      );
      setDoctors(docList);
      // Decide the selection once per load. This callback must not depend on
      // selectedDoctorId: the opening effect depends on it, so changing the
      // selection here re-ran that effect, which refetched, cleared the form and
      // put the inactive preselection back, over and over.
      if (preselectedDoctorId) {
        const isPreselectedActive = docList.some((d: Doctor) => d.id === preselectedDoctorId);
        if (isPreselectedActive) {
          setSelectedDoctorId(preselectedDoctorId);
        } else {
          setSelectedDoctorId(docList[0]?.id || '');
          setDoctorNotice('The preselected doctor is inactive and cannot be assigned to new appointments.');
        }
      } else {
        // Keep the current choice if it is still an active doctor.
        const activeIds: string[] = (docList as Doctor[]).map((d) => d.id);
        setSelectedDoctorId((prev) => (prev && activeIds.includes(prev) ? prev : (activeIds[0] ?? '')));
      }
    } catch (err: unknown) {
      console.error('Failed to load doctors:', err);
    } finally {
      setDoctorsLoading(false);
    }
  }, [preselectedDoctorId]);

  const fetchPatients = useCallback(async () => {
    setPatientsLoading(true);
    try {
      const res = await api.get<Patient[]>('patients');
      const patList = Array.isArray(res.data) ? res.data : (res.data as any).data || [];
      setPatients(patList);
      if (preselectedPatientId) {
        const found = patList.find((p: Patient) => p.id === preselectedPatientId);
        if (found) setSelectedPatient(found);
      }
    } catch (err: unknown) {
      console.error('Failed to load patients:', err);
    } finally {
      setPatientsLoading(false);
    }
  }, [preselectedPatientId]);

  // Fetch slots for selected doctor and date
  const fetchSlots = useCallback(async (docId: string, date: string) => {
    if (!docId || !date) {
      setSlots([]);
      setDateBlockedReason('');
      return;
    }
    setSlotsLoading(true);
    setError('');
    setDateBlockedReason('');
    try {
      const response = await api.get<{
        status: string;
        data: { summaries: DateSlotSummary[] };
      }>('appointments/slots', {
        params: {
          doctorId: docId,
          startDate: date,
          days: 1,
          locationId: 'all',
        },
      });

      const summaries = response.data?.data?.summaries || [];
      const daySummary = summaries[0];
      const daySlots = daySummary?.slots || [];
      setSlots(daySlots);
      setSelectedSlotId('');

      if (daySummary?.blockedReason) {
        setDateBlockedReason(daySummary.blockedReason);
      } else if (daySummary && daySummary.isDoctorAvailable === false && daySlots.length === 0) {
        setDateBlockedReason('Doctor is unavailable on this date.');
      } else {
        setDateBlockedReason('');
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to fetch doctor availability slots.'));
      setSlots([]);
      setDateBlockedReason('');
    } finally {
      setSlotsLoading(false);
    }
  }, []);

  // Initialize data when the modal opens or its preselection changes. Runs once
  // per opening: fetchDoctors/fetchPatients only change with the preselected ids.
  useEffect(() => {
    if (isOpen) {
      void fetchDoctors();
      void fetchPatients();
      setAppointmentDate(istDateKey());
      setError('');
      setDoctorNotice('');
      setErrors({});
      setDateBlockedReason('');
      setPurpose('General Consultation');
      setPatientNote('');
      setSelectedSlotId('');
      // The doctor is chosen by fetchDoctors once the active list is known; a
      // preselected doctor is not applied before it is confirmed active.
      if (preselectedDoctorId) {
        setSelectedDoctorId('');
      }
      if (!preselectedPatientId) {
        setSelectedPatient(null);
      }
      setNewPatientName('');
      setNewPatientPhone('');
    }
  }, [isOpen, fetchDoctors, fetchPatients, preselectedDoctorId, preselectedPatientId]);

  // Fetch slots when doctor or date changes
  useEffect(() => {
    if (isOpen && selectedDoctorId && appointmentDate) {
      void fetchSlots(selectedDoctorId, appointmentDate);
    }
  }, [isOpen, selectedDoctorId, appointmentDate, fetchSlots]);

  // Map patient list to SearchableSelect options with rich search terms
  const patientOptions = useMemo<SearchableSelectOption[]>(() => {
    return patients.map((pat) => ({
      value: pat.id,
      label: formatPatientDisplayName(pat.name, pat.patient_id),
      sublabel: [pat.patient_id, pat.phone, pat.email].filter(Boolean).join(' · ') || undefined,
      badge: pat.blood_group || pat.branch_name || undefined,
      badgeTone: pat.blood_group ? ('red' as const) : ('neutral' as const),
      extraSearchTerms: [
        pat.patient_id,
        pat.phone,
        pat.email,
        pat.blood_group,
        pat.branch_name,
        pat.gender,
        pat.hospital_name,
      ].filter(Boolean) as string[],
    }));
  }, [patients]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || null,
    [doctors, selectedDoctorId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setError('');

    const validationErrors: Record<string, string | undefined> = {};

    if (patientMode === 'existing') {
      if (!selectedPatient) {
        validationErrors.selectedPatient = 'Please search and select an existing patient.';
      }
    } else {
      validationErrors.newPatientName = validateAppointmentPatientName(newPatientName);
      validationErrors.newPatientPhone = validateAppointmentPatientPhone(newPatientPhone, true);
    }

    const chosenDoctor = doctors.find((d) => d.id === selectedDoctorId);
    if (!selectedDoctorId) {
      validationErrors.selectedDoctorId = 'Please select a doctor.';
    } else if (
      !chosenDoctor ||
      (chosenDoctor.status && String(chosenDoctor.status).toUpperCase() !== 'ACTIVE') ||
      chosenDoctor.is_active === false
    ) {
      validationErrors.selectedDoctorId = 'Selected doctor is inactive and cannot be assigned to new appointments.';
    }

    if (dateBlockedReason) {
      setError(`Cannot schedule appointment: Doctor has blocked this date (${dateBlockedReason}).`);
      return;
    }

    const chosenSlot = slots.find((s) => s.id === selectedSlotId);
    if (!selectedSlotId) {
      validationErrors.selectedSlotId = 'Please select an available time slot for the appointment.';
    } else if (chosenSlot && isPastSlot(chosenSlot, Date.now())) {
      // The slot was free when picked but ended while the form was open.
      validationErrors.selectedSlotId = PAST_SLOT_MESSAGE;
      setSelectedSlotId('');
    }

    validationErrors.purpose = validateAppointmentPurpose(purpose);
    validationErrors.patientNote = validateAppointmentNote(patientNote);

    setErrors(validationErrors);

    const firstMsg =
      validationErrors.selectedPatient ||
      validationErrors.newPatientName ||
      validationErrors.newPatientPhone ||
      validationErrors.selectedDoctorId ||
      validationErrors.selectedSlotId ||
      validationErrors.purpose ||
      validationErrors.patientNote;

    if (firstMsg) {
      setError(firstMsg);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const payload: Record<string, any> = {
        doctorId: selectedDoctorId,
        slotId: selectedSlotId,
        purpose: purpose.trim(),
        patientNote: patientNote.trim() || undefined,
      };

      if (patientMode === 'existing' && selectedPatient) {
        payload['patientId'] = selectedPatient.id;
        payload['patientName'] = selectedPatient.name;
        payload['patientPhone'] = selectedPatient.phone || undefined;
      } else {
        payload['patientName'] = newPatientName.trim();
        payload['patientPhone'] = newPatientPhone.trim();
      }

      await api.post('appointments', payload);
      message?.success?.('Appointment scheduled successfully!');
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(
        getErrorMessage(
          err,
          'Failed to schedule appointment. The slot may have already been booked by another user (Double booking prevented).'
        )
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  // Group slots by session
  const morningSlots = slots.filter((s) => s.session === 'morning');
  const afternoonSlots = slots.filter((s) => s.session === 'afternoon');
  const eveningSlots = slots.filter((s) => s.session === 'evening');

  const renderSlotButton = (slot: AppointmentSlot) => {
    const isBooked = slot.isBooked;
    const isPast = isPastSlot(slot, now);
    const unavailable = isBooked || isPast;
    const isSelected = selectedSlotId === slot.id && !unavailable;

    const timeLabel = slot.start_time
      ? new Date(`2000-01-01T${slot.start_time}`).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      : slot.slotTime
        ? new Date(slot.slotTime).toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
        : slot.id;

    return (
      <button
        key={slot.id}
        type="button"
        disabled={unavailable || submitting}
        onClick={() => {
          if (!unavailable) {
            setSelectedSlotId(slot.id);
            setError('');
          }
        }}
        title={isBooked ? 'Slot already booked (Double booking prevented)' : isPast ? 'This time has already passed' : `Book for ${timeLabel}`}
        style={{
          padding: '8px 10px',
          borderRadius: 8,
          fontSize: 12.5,
          fontWeight: isSelected ? 700 : 500,
          border: isSelected
            ? '1.5px solid var(--color-blue-600)'
            : unavailable
              ? '1px dashed #cbd5e1'
              : '1px solid #e2e8f0',
          background: isSelected
            ? 'var(--color-blue-50)'
            : unavailable
              ? '#f1f5f9'
              : '#ffffff',
          color: isSelected
            ? 'var(--color-blue-700)'
            : unavailable
              ? '#94a3b8'
              : '#1e293b',
          boxShadow: isSelected ? '0 2px 6px color-mix(in srgb, var(--color-blue-600) 18%, transparent)' : 'none',
          cursor: unavailable ? 'not-allowed' : 'pointer',
          opacity: unavailable ? 0.6 : 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 2,
          transition: 'all 0.15s ease',
        }}
      >
        <span>{timeLabel}</span>
        {isBooked ? (
          <span style={{ fontSize: 9.5, textTransform: 'uppercase', color: '#ef4444', fontWeight: 600 }}>
            Booked
          </span>
        ) : isPast ? (
          <span style={{ fontSize: 9.5, textTransform: 'uppercase', color: '#64748b', fontWeight: 600 }}>
            Passed
          </span>
        ) : (
          <span style={{ fontSize: 9.5, color: '#10b981', fontWeight: 500 }}>
            Available
          </span>
        )}
      </button>
    );
  };

  return (
    <Modal
      open={isOpen}
      onClose={submitting ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="schedule-appointment-drawer-modal"
      zIndex={zIndex ?? 1100}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
              color: 'var(--color-blue-600)',
              border: '1px solid var(--color-blue-200)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 16%, transparent)',
            }}
          >
            <CalendarPlus size={18} />
          </div>
          <div>
            <div style={{ fontSize: 16.5, fontWeight: 700, color: 'var(--ui-text, #0f172a)', letterSpacing: '-0.01em' }}>
              Schedule New Appointment
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
              Book an appointment for an existing patient or register a new patient booking
            </div>
          </div>
        </div>
      }
      description=""
    >
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        <style>{`
          .schedule-appointment-drawer-modal {
            width: min(740px, 100vw) !important;
            max-width: 740px !important;
            background: #ffffff;
            box-shadow: -12px 0 36px rgba(15, 23, 42, 0.14) !important;
          }
          .schedule-appointment-drawer-modal .ui-modal-head {
            padding: 18px 26px;
            background: linear-gradient(180deg, #faf5ff 0%, #ffffff 100%);
            border-bottom: 1px solid #f1f5f9;
          }
          .schedule-appointment-drawer-modal .ui-modal-head h2 {
            font-size: 16.5px;
            margin: 0;
          }
          .schedule-appointment-drawer-modal .ui-modal-body {
            padding: 20px 24px;
            background: #f8fafc;
            display: flex;
            flex-direction: column;
            gap: 14px;
            max-height: none !important;
            flex: 1;
            overflow-y: auto;
          }
          .sched-section-card {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 18px 20px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
            display: flex;
            flex-direction: column;
            gap: 14px;
            transition: border-color 0.15s ease;
          }
          .sched-section-card:hover {
            border-color: #cbd5e1;
          }
          .sched-section-header {
            display: flex;
            align-items: center;
            gap: 8px;
            padding-bottom: 8px;
            border-bottom: 1px solid #f1f5f9;
          }
          .sched-section-badge {
            width: 26px;
            height: 26px;
            border-radius: 7px;
            background: var(--color-blue-50);
            color: var(--color-blue-600);
            border: 1px solid var(--color-blue-100);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }
          .sched-section-badge svg {
            display: block;
            margin: auto;
          }
          .sched-section-tag {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.06em;
            color: #475569;
            text-transform: uppercase;
          }
          .schedule-appointment-drawer-modal .ui-input {
            height: 38px;
            border-radius: 8px;
            border: 1px solid #e2e8f0;
            font-size: 13px;
            transition: all 0.15s ease;
          }
          .schedule-appointment-drawer-modal .ui-input:focus {
            border-color: var(--color-blue-600) !important;
            box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
            outline: none;
          }
          .sched-submit-btn {
            background: linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%) !important;
            box-shadow: 0 2px 8px color-mix(in srgb, var(--color-blue-600) 28%, transparent) !important;
            border: none !important;
            color: #ffffff !important;
          }
          .sched-submit-btn:hover:not(:disabled) {
            background: linear-gradient(135deg, var(--color-blue-700) 0%, var(--color-blue-800) 100%) !important;
            box-shadow: 0 4px 12px color-mix(in srgb, var(--color-blue-600) 36%, transparent) !important;
          }
          @media (max-width: 640px) {
            .schedule-appointment-drawer-modal {
              width: 100vw !important;
              max-width: 100vw !important;
              border-radius: 0 !important;
            }
            .schedule-appointment-drawer-modal .ui-modal-head {
              padding: 14px 16px !important;
            }
            .schedule-appointment-drawer-modal .ui-modal-body {
              padding: 14px 16px !important;
              gap: 12px !important;
            }
            .sched-section-card {
              padding: 14px 14px !important;
              gap: 12px !important;
            }
            .schedule-appointment-drawer-modal .ui-modal-foot {
              padding: 12px 16px !important;
            }
          }
          @media (max-width: 520px) {
            .sched-field-grid {
              grid-template-columns: 1fr !important;
            }
          }
          @media (max-width: 480px) {
            .schedule-appointment-drawer-modal .ui-modal-foot {
              flex-direction: column-reverse !important;
              gap: 8px !important;
            }
            .schedule-appointment-drawer-modal .ui-modal-foot button {
              width: 100% !important;
              justify-content: center !important;
            }
          }
          @media (max-width: 360px) {
            .sched-slots-grid {
              grid-template-columns: repeat(auto-fill, minmax(95px, 1fr)) !important;
            }
          }
        `}</style>
        <div className="ui-modal-body">
          {doctorNotice && <Alert>{doctorNotice}</Alert>}
          {error && <Alert>{error}</Alert>}

          {/* Section 1: Patient Selection */}
          <div className="sched-section-card">
            <div className="sched-section-header">
              <div className="sched-section-badge">
                <User size={13} />
              </div>
              <div className="sched-section-tag">
                Patient Selection
              </div>
            </div>

            {/* Patient Mode Tabs: Existing vs New Patient */}
            <div
              style={{
                display: 'flex',
                background: '#f1f5f9',
                padding: 3,
                borderRadius: 8,
                border: '1px solid #e2e8f0',
              }}
            >
              <button
                type="button"
                className={cx('ui-btn', patientMode === 'existing' && 'is-active')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  borderRadius: 6,
                  height: 34,
                  fontSize: 12.5,
                  fontWeight: 600,
                  boxShadow: patientMode === 'existing' ? '0 1px 3px color-mix(in srgb, var(--color-blue-600) 20%, transparent)' : 'none',
                  background: patientMode === 'existing' ? 'var(--color-blue-600)' : 'transparent',
                  color: patientMode === 'existing' ? '#ffffff' : '#475569',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onClick={() => {
                  setPatientMode('existing');
                  setError('');
                  setErrors({});
                }}
              >
                <UserCheck size={15} />
                <span>Existing Patient</span>
              </button>

              <button
                type="button"
                className={cx('ui-btn', patientMode === 'new' && 'is-active')}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  borderRadius: 6,
                  height: 34,
                  fontSize: 12.5,
                  fontWeight: 600,
                  boxShadow: patientMode === 'new' ? '0 1px 3px color-mix(in srgb, var(--color-blue-600) 20%, transparent)' : 'none',
                  background: patientMode === 'new' ? 'var(--color-blue-600)' : 'transparent',
                  color: patientMode === 'new' ? '#ffffff' : '#475569',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onClick={() => {
                  setPatientMode('new');
                  setError('');
                  setErrors({});
                }}
              >
                <UserPlus size={15} />
                <span>New Patient</span>
              </button>
            </div>

            {patientMode === 'existing' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Field label="Select Patient" required hint="Search registered patients by name, phone, or email">
                  <SearchableSelect
                    id="schedule-patient-select"
                    value={selectedPatient?.id || ''}
                    onChange={(patId) => {
                      const found = patients.find((p) => p.id === patId);
                      setSelectedPatient(found || null);
                      setError('');
                    }}
                    disabled={patientsLoading || submitting}
                    required
                    clearable={true}
                    onClear={() => setSelectedPatient(null)}
                    searchable={true}
                    placeholder={patientsLoading ? 'Loading patients...' : 'Search or choose patient...'}
                    searchPlaceholder="Search by name, phone number, email, branch..."
                    options={patientOptions}
                    emptyText='No matching patients found. Switch to "New Patient" above to register.'
                    renderOption={(opt) => {
                      const pat = patients.find((p) => p.id === opt.value);
                      const initials = (opt.label || 'P')
                        .split(' ')
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() || '')
                        .join('');

                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '2px 0' }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: '50%',
                              background: 'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
                              border: '1px solid var(--color-blue-200)',
                              color: 'var(--color-blue-600)',
                              display: 'grid',
                              placeItems: 'center',
                              fontWeight: 700,
                              fontSize: 12,
                              flexShrink: 0,
                            }}
                          >
                            {initials || 'P'}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontWeight: 600, color: '#0f172a', fontSize: 13 }}>
                                {opt.label}
                              </span>
                              {pat?.gender && (
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    color: '#64748b',
                                    background: '#f1f5f9',
                                    border: '1px solid #e2e8f0',
                                    padding: '0 5px',
                                    borderRadius: 4,
                                    textTransform: 'capitalize',
                                  }}
                                >
                                  {pat.gender.toLowerCase()}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, fontSize: 11.5, color: '#64748b' }}>
                              {pat?.phone && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3.5, color: 'var(--color-blue-600)', fontWeight: 500 }}>
                                  <Phone size={11} />
                                  <span>{pat.phone}</span>
                                </span>
                              )}
                              {pat?.email && (
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
                                  {pat.email}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            {pat?.blood_group && (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: '#b91c1c',
                                  background: '#fef2f2',
                                  border: '1px solid #fee2e2',
                                  padding: '1px 6px',
                                  borderRadius: 5,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                }}
                              >
                                <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#ef4444' }} />
                                {pat.blood_group}
                              </span>
                            )}
                            {pat?.branch_name && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  color: '#475569',
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  padding: '1px 6px',
                                  borderRadius: 5,
                                }}
                              >
                                {pat.branch_name}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }}
                    renderSelected={(opt) => {
                      if (!opt) return null;
                      const pat = patients.find((p) => p.id === opt.value);
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                          <div
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: '50%',
                              background: 'var(--color-blue-600)',
                              color: '#ffffff',
                              display: 'grid',
                              placeItems: 'center',
                              fontWeight: 700,
                              fontSize: 10.5,
                              flexShrink: 0,
                            }}
                          >
                            {opt.label.charAt(0).toUpperCase()}
                          </div>
                          <span style={{ fontWeight: 600, color: '#0f172a', fontSize: 13 }}>
                            {opt.label}
                          </span>
                          {pat?.phone && (
                            <span style={{ fontSize: 12, color: '#64748b' }}>
                              ({pat.phone})
                            </span>
                          )}
                          {pat?.blood_group && (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                color: '#b91c1c',
                                background: '#fef2f2',
                                border: '1px solid #fee2e2',
                                padding: '0 5px',
                                borderRadius: 4,
                              }}
                            >
                              {pat.blood_group}
                            </span>
                          )}
                        </div>
                      );
                    }}
                  />
                </Field>

                {selectedPatient && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 8,
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
                          color: '#ffffff',
                          display: 'grid',
                          placeItems: 'center',
                          fontWeight: 700,
                          fontSize: 13,
                          boxShadow: '0 2px 4px color-mix(in srgb, var(--color-blue-600) 20%, transparent)',
                          flexShrink: 0,
                        }}
                      >
                        {selectedPatient.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>
                          {selectedPatient.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>
                          {[selectedPatient.phone, selectedPatient.email, selectedPatient.blood_group]
                            .filter(Boolean)
                            .join(' · ') || 'No contact details'}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {selectedPatient.branch_name && (
                        <Badge tone="violet">{selectedPatient.branch_name}</Badge>
                      )}
                      <button
                        type="button"
                        className="ui-btn ui-btn-subtle"
                        style={{ fontSize: 11.5, height: 28, padding: '0 10px', borderRadius: 6 }}
                        onClick={() => setSelectedPatient(null)}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="sched-field-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 12,
                }}
              >
                <Field label="Patient Full Name" required>
                  <input
                    type="text"
                    className="ui-input"
                    placeholder="Enter full name"
                    value={newPatientName}
                    style={{
                      borderColor: errors.newPatientName ? '#ef4444' : undefined,
                      boxShadow: errors.newPatientName ? '0 0 0 2px rgba(239, 68, 68, 0.15)' : undefined,
                    }}
                    onChange={(e) => {
                      const sanitized = e.target.value.replace(/[^a-zA-Z\s._-]/g, '').slice(0, 100);
                      setNewPatientName(sanitized);
                      setErrors((prev) => ({ ...prev, newPatientName: validateAppointmentPatientName(sanitized) }));
                    }}
                    required
                  />
                  {errors.newPatientName && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, color: '#dc2626', fontSize: 11 }}>
                      <AlertCircle size={12} style={{ flexShrink: 0 }} />
                      <span>{errors.newPatientName}</span>
                    </div>
                  )}
                </Field>
                <Field label="Patient Phone Number" required>
                  <input
                    type="tel"
                    className="ui-input"
                    inputMode="numeric"
                    placeholder="Enter contact number"
                    value={newPatientPhone}
                    style={{
                      borderColor: errors.newPatientPhone ? '#ef4444' : undefined,
                      boxShadow: errors.newPatientPhone ? '0 0 0 2px rgba(239, 68, 68, 0.15)' : undefined,
                    }}
                    onChange={(e) => {
                      const sanitized = toMobileInput(e.target.value);
                      setNewPatientPhone(sanitized);
                      setErrors((prev) => ({ ...prev, newPatientPhone: validateAppointmentPatientPhone(sanitized, true) }));
                    }}
                    required
                  />
                  {errors.newPatientPhone && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, color: '#dc2626', fontSize: 11 }}>
                      <AlertCircle size={12} style={{ flexShrink: 0 }} />
                      <span>{errors.newPatientPhone}</span>
                    </div>
                  )}
                </Field>
              </div>
            )}
          </div>

          {/* Section 2: Doctor & Consultation Date */}
          <div className="sched-section-card">
            <div className="sched-section-header">
              <div className="sched-section-badge">
                <Stethoscope size={13} />
              </div>
              <div className="sched-section-tag">
                Doctor & Date Selection
              </div>
            </div>

            <div
              className="sched-field-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 14,
              }}
            >
              <Field label="Select Doctor" required hint="Choose the consulting physician">
                <SearchableSelect
                  value={selectedDoctorId}
                  onChange={(val) => {
                    setSelectedDoctorId(val);
                    setSelectedSlotId('');
                  }}
                  disabled={doctorsLoading || submitting}
                  required
                  searchable={true}
                  placeholder="Select a doctor..."
                  searchPlaceholder="Search doctor or specialty..."
                  options={doctors
                    .filter((doc) => (!doc.status || String(doc.status).toUpperCase() === 'ACTIVE') && doc.is_active !== false)
                    .map((doc) => ({
                      value: doc.id,
                      label: doc.name.startsWith('Dr.') ? doc.name : `Dr. ${doc.name}`,
                      sublabel: doc.specialization || 'General',
                      badge: doc.branch_name || doc.hospital_name || undefined,
                      badgeTone: 'violet' as const,
                    }))}
                />
              </Field>

              <Field label="Appointment Date" required hint="Select target date">
                <input
                  type="date"
                  className="ui-input"
                  min={todayStr}
                  value={appointmentDate}
                  onChange={(e) => {
                    setAppointmentDate(e.target.value);
                    setSelectedSlotId('');
                  }}
                  disabled={submitting}
                  required
                />
              </Field>
            </div>

            {selectedDoctor && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 14px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Stethoscope size={15} style={{ color: 'var(--color-blue-600)' }} />
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>
                    {selectedDoctor.name.startsWith('Dr.') ? selectedDoctor.name : `Dr. ${selectedDoctor.name}`}
                  </span>
                  <span style={{ color: '#64748b' }}>· {selectedDoctor.specialization || 'General'}</span>
                </div>
                <div>
                  <Badge tone="blue">
                    {selectedDoctor.branch_name || selectedDoctor.hospital_name || 'Main Clinic'}
                  </Badge>
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Consultation Slots */}
          <div className="sched-section-card">
            <div className="sched-section-header">
              <div className="sched-section-badge">
                <Clock size={13} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span className="sched-section-tag">
                  Consultation Slots
                </span>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  Double-booking strictly prohibited
                </span>
              </div>
            </div>

            {slotsLoading ? (
              <div
                style={{
                  padding: 24,
                  textAlign: 'center',
                  color: '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <Loader2 size={16} className="is-spinning" style={{ color: 'var(--color-blue-600)' }} />
                <span>Checking doctor availability...</span>
              </div>
            ) : dateBlockedReason ? (
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: '#fff1f2',
                  border: '1.5px solid #fecdd3',
                  color: '#9f1239',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                }}
              >
                <Ban size={20} className="shrink-0 text-rose-600 mt-0.5" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#9f1239' }}>
                    Doctor Blocked Date ({dateBlockedReason})
                  </div>
                  <div style={{ fontSize: 12, color: '#be123c', marginTop: 2, lineHeight: 1.4 }}>
                    Appointment booking is not available on blocked dates. Please select an alternate date for consultation.
                  </div>
                </div>
              </div>
            ) : slots.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  textAlign: 'center',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  color: '#64748b',
                  fontSize: 12.5,
                }}
              >
                No consultation slots available for this doctor on {appointmentDate}. Doctor may be off duty or date is blocked.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {slots.every((s) => isPastSlot(s, now)) && (
                  <Alert>All slots for this date have passed. Please choose another date.</Alert>
                )}
                {morningSlots.length > 0 && (
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: '#475569',
                        marginBottom: 7,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      <Sun size={13} style={{ color: '#d97706' }} />
                      <span>Morning Slots</span>
                    </div>
                    <div
                      className="sched-slots-grid"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                        gap: 7,
                      }}
                    >
                      {morningSlots.map(renderSlotButton)}
                    </div>
                  </div>
                )}

                {afternoonSlots.length > 0 && (
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: '#475569',
                        marginBottom: 7,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      <Clock size={13} style={{ color: 'var(--color-blue-600)' }} />
                      <span>Afternoon Slots</span>
                    </div>
                    <div
                      className="sched-slots-grid"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                        gap: 7,
                      }}
                    >
                      {afternoonSlots.map(renderSlotButton)}
                    </div>
                  </div>
                )}

                {eveningSlots.length > 0 && (
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: '#475569',
                        marginBottom: 7,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      <Sunset size={13} style={{ color: 'var(--color-blue-700)' }} />
                      <span>Evening Slots</span>
                    </div>
                    <div
                      className="sched-slots-grid"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                        gap: 7,
                      }}
                    >
                      {eveningSlots.map(renderSlotButton)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 4: Purpose & Notes */}
          <div className="sched-section-card">
            <div className="sched-section-header">
              <div className="sched-section-badge">
                <CalendarPlus size={13} />
              </div>
              <div className="sched-section-tag">
                Purpose & Notes
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="Purpose of Visit" required hint="Select common reason or type custom">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  {COMMON_PURPOSES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="ui-btn"
                      style={{
                        fontSize: 11.5,
                        height: 28,
                        padding: '0 10px',
                        borderRadius: 6,
                        fontWeight: purpose === p ? 600 : 500,
                        background: purpose === p ? 'var(--color-blue-50)' : '#f8fafc',
                        border: purpose === p ? '1.5px solid var(--color-blue-600)' : '1px solid #e2e8f0',
                        color: purpose === p ? 'var(--color-blue-700)' : '#475569',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      onClick={() => setPurpose(p)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. Consultation, Blood sugar follow-up, etc."
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  required
                />
              </Field>

              <Field label="Clinical / Administrative Notes" hint="Optional notes for the doctor or records">
                <textarea
                  className="ui-input"
                  rows={2}
                  placeholder="e.g. Patient complains of headache, referred by Branch A..."
                  value={patientNote}
                  onChange={(e) => setPatientNote(e.target.value)}
                  style={{ minHeight: 56, lineHeight: 1.4, padding: '8px 12px' }}
                />
              </Field>
            </div>
          </div>
        </div>

        {/* Docked Action Footer */}
        <div
          className="ui-modal-foot"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            padding: '14px 24px',
            borderTop: '1px solid #e2e8f0',
            background: '#ffffff',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            onClick={onClose}
            disabled={submitting}
            style={{ height: 36, padding: '0 14px', borderRadius: 8, fontSize: 12.5 }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="ui-btn ui-btn-primary sched-submit-btn"
            disabled={submitting || !selectedSlotId}
            style={{
              height: 36,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '0 18px',
              fontWeight: 600,
              fontSize: 12.5,
              borderRadius: 8,
            }}
          >
            {submitting ? 'Scheduling...' : 'Schedule Appointment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
