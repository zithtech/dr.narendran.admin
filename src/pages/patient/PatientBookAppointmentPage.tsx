import { App } from 'antd';
import {
  ArrowLeft,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Stethoscope,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import {
  type PatientAppointmentSlot,
  type PatientDateSlotSummary,
  type PatientDoctorLocation,
  patientPortalApi,
} from '../../api/patientPortalApi';
import type { Doctor } from '../../components/DoctorModal';
import { DoctorQualificationView } from '../../components/DoctorQualificationBadge';
import DoctorSlotPicker, {
  formatSlotTimeLabel,
  getTodayIstDateKey,
} from '../../components/patient/DoctorSlotPicker';
import { CommonPageHeader } from '../../components/ui/CommonTable';
import { Field } from '../../components/ui/Modal';
import { Alert, Badge, StatusDot } from '../../components/ui/primitives';
import type { Appointment } from '../../types/appointment';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../../utils/doctorAvatar';
import { getErrorMessage } from '../../utils/errors';
import { useImageFailure } from '../../hooks/useImageFailure';
import { useMediaToken } from '../../hooks/useMediaToken';

const COMMON_PURPOSES = [
  'General Consultation',
  'Follow-up Visit',
  'Routine Health Checkup',
  'Second Opinion',
  'Review Lab Reports',
  'Medication Review',
];

export default function PatientBookAppointmentPage() {
  // Re-render with each new media token, so the image URLs built here carry it.
  useMediaToken();
  const { doctorId = '' } = useParams<{ doctorId: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const todayStr = useMemo(() => getTodayIstDateKey(), []);

  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [locations, setLocations] = useState<PatientDoctorLocation[]>([]);
  const [summaries, setSummaries] = useState<PatientDateSlotSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [error, setError] = useState('');
  const [bookingError, setBookingError] = useState('');

  const [startDate, setStartDate] = useState(todayStr);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedLocationId, setSelectedLocationId] = useState<string>('all');
  const [selectedSlot, setSelectedSlot] = useState<PatientAppointmentSlot | null>(null);

  const [purpose, setPurpose] = useState('General Consultation');
  const [patientNote, setPatientNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookedAppointment, setBookedAppointment] = useState<Appointment | null>(null);
  const rawImg = doctor ? resolveImageUrl(doctor.profile_image_url || (doctor as any).profileImageUrl) : null;
  const { failed: imgFailed, onImageError } = useImageFailure(rawImg);

  const loadSlots = useCallback(
    async (baseDate: string, locationFilter: string, keepSelectedDate = true) => {
      if (!doctorId) return;
      setSlotsLoading(true);
      setError('');
      try {
        const res = await patientPortalApi.getDoctorSlots(doctorId, {
          startDate: baseDate,
          days: 7,
          locationId: locationFilter,
        });
        setDoctor(res.doctor);
        setLocations(res.locations || []);
        setSummaries(res.summaries || []);

        const matchedDay = keepSelectedDate
          ? res.summaries.find((d) => d.date === selectedDate)
          : undefined;

        if (!matchedDay) {
          const firstAvailDay =
            res.summaries.find((d) => d.availableCount > 0) || res.summaries[0];
          if (firstAvailDay) {
            setSelectedDate(firstAvailDay.date);
          }
        }
        setSelectedSlot(null);
      } catch (err: unknown) {
        setError(getErrorMessage(err, 'Failed to fetch doctor availability slots.'));
      } finally {
        setLoading(false);
        setSlotsLoading(false);
      }
    },
    [doctorId, selectedDate],
  );

  useEffect(() => {
    setLoading(true);
    void loadSlots(todayStr, 'all', false);
  }, [doctorId]);

  const handleDatePickerChange = (newDate: string) => {
    if (!newDate) return;
    const clamped = newDate < todayStr ? todayStr : newDate;
    setSelectedDate(clamped);
    setBookingError('');
    setSelectedSlot(null);

    const isInsideWindow = summaries.some((d) => d.date === clamped);
    if (!isInsideWindow) {
      setStartDate(clamped);
      void loadSlots(clamped, selectedLocationId, true);
    }
  };

  const handleLocationChange = (locId: string) => {
    const nextLoc = locId || 'all';
    setSelectedLocationId(nextLoc);
    setSelectedSlot(null);
    setBookingError('');
    void loadSlots(startDate, nextLoc, true);
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');

    if (!doctor) {
      setBookingError('Doctor details are not loaded.');
      return;
    }
    if (!selectedSlot) {
      setBookingError('Please select an available time slot.');
      return;
    }
    if (selectedSlot.isBooked || selectedSlot.isPast) {
      setBookingError('Selected slot is no longer available. Please choose another slot.');
      return;
    }
    if (!purpose.trim()) {
      setBookingError('Please specify the purpose of the appointment.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await patientPortalApi.bookAppointment({
        doctorId: doctor.id,
        slotId: selectedSlot.id,
        purpose: purpose.trim(),
        patientNote: patientNote.trim() || undefined,
      });
      setBookedAppointment(created);
      void message.success('Appointment scheduled successfully!');
    } catch (err: unknown) {
      setBookingError(
        getErrorMessage(
          err,
          'Failed to schedule appointment. The slot may already be booked or unavailable.',
        ),
      );
      void loadSlots(startDate, selectedLocationId, true);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="ui-page">
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
          <Loader2 size={24} className="animate-spin text-blue-600" />
          <span className="text-xs">Loading doctor schedule &amp; slots...</span>
        </div>
      </div>
    );
  }

  if (error && !doctor) {
    return (
      <div className="ui-page space-y-4">
        <Alert>{error}</Alert>
        <button
          type="button"
          className="ui-btn"
          onClick={() => void navigate('/patient/doctors')}
        >
          <ArrowLeft size={14} />
          <span>Back to Doctors</span>
        </button>
      </div>
    );
  }

  if (bookedAppointment && doctor) {
    const startDt = new Date(bookedAppointment.scheduledStart);
    const formattedDate = startDt.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
    const formattedTime = startDt.toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });

    return (
      <div className="ui-page space-y-4">
        <CommonPageHeader
          title="Appointment Confirmed"
          subtitle={`Your consultation with ${doctor.name} has been scheduled.`}
          icon={CheckCircle2}
          extraActions={
            <button
              type="button"
              className="ui-btn"
              onClick={() => void navigate('/patient/doctors')}
            >
              <ArrowLeft size={14} />
              <span>Back to Doctors</span>
            </button>
          }
        />

        <div className="bg-white rounded-xl border border-slate-200/90 p-6 shadow-2xs max-w-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Appointment Confirmed!</h2>
                <Badge tone="blue">Token {bookedAppointment.tokenNumber}</Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Please arrive 10 minutes before your scheduled slot time.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
            <div>
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Doctor</div>
              <div className="font-bold text-slate-900 mt-0.5">{doctor.name}</div>
              <div className="text-slate-600">{doctor.specialization || (doctor as any).specialty}</div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Date &amp; Time</div>
              <div className="font-bold text-slate-900 mt-0.5">{formattedDate}</div>
              <div className="text-blue-600 font-semibold">{formattedTime}</div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Purpose</div>
              <div className="font-semibold text-slate-800 mt-0.5">{bookedAppointment.purpose}</div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold uppercase text-[10px]">Status</div>
              <div className="mt-0.5">
                <Badge tone="green">{bookedAppointment.status}</Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 h-8.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              onClick={() => void navigate('/patient/appointments')}
            >
              <span>View My Appointments</span>
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={() => void navigate('/patient/doctors')}
            >
              <span>Browse Doctors</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayAvatar = rawImg && !imgFailed ? rawImg : getDoctorDefaultAvatar(doctor);

  return (
    <div className="ui-page space-y-4">
      <CommonPageHeader
        title="Schedule Appointment"
        subtitle="Review doctor availability, pick a consultation date & time slot, and confirm your booking."
        icon={CalendarPlus}
        loading={slotsLoading}
        onRefresh={() => void loadSlots(startDate, selectedLocationId, true)}
        extraActions={
          <button
            type="button"
            className="ui-btn"
            onClick={() => void navigate('/patient/doctors')}
          >
            <ArrowLeft size={13} />
            <span>Back to Doctors</span>
          </button>
        }
      />

      {error && <Alert>{error}</Alert>}

      {/* Doctor Details Card (matches DoctorDrawer / Doctors UI) */}
      {doctor && (
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src={displayAvatar}
              alt={doctor.name}
              onError={onImageError}
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-50"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 m-0">{doctor.name}</h2>
                <Badge tone="green">
                  {doctor.specialization || (doctor as any).specialty || 'General'}
                </Badge>
                <StatusDot active={true} />
              </div>

              {(doctor.qualification || (doctor as any).degrees) && (
                <div className="mt-1">
                  <DoctorQualificationView qualification={doctor.qualification || (doctor as any).degrees} />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Building2 size={13} className="text-slate-400" />
                  {doctor.hospital_name || (doctor as any).clinic || 'Main Clinic'}
                  {doctor.branch_name ? ` · ${doctor.branch_name}` : ''}
                </span>
                {(doctor.city || doctor.clinic_address) && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={13} className="text-slate-400" />
                    {doctor.city || doctor.clinic_address}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Stethoscope size={13} className="text-slate-400" />
                  {(doctor as any).experience ||
                    (doctor.years_of_experience ? `${doctor.years_of_experience} yrs exp` : 'Specialist')}
                </span>
              </div>
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-left sm:text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase text-slate-400">Consultation Fee</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {(doctor as any).fee ? `₹${(doctor as any).fee}` : 'In-Clinic'}
            </div>
          </div>
        </div>
      )}

      {/* Two-Column Schedule & Booking Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Availability & Time Slots */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/70 flex items-center justify-center">
              <Clock size={14} />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900">Availability &amp; Time Slots</div>
              <div className="text-[11px] text-slate-500">Select a date and an available slot</div>
            </div>
          </div>

          <DoctorSlotPicker
            todayStr={todayStr}
            selectedDate={selectedDate}
            selectedLocationId={selectedLocationId}
            locations={locations}
            summaries={summaries}
            selectedSlot={selectedSlot}
            slotsLoading={slotsLoading}
            disabled={submitting}
            onDateSelect={(date) => {
              setSelectedDate(date);
              setSelectedSlot(null);
              setBookingError('');
            }}
            onDatePickerChange={handleDatePickerChange}
            onLocationChange={handleLocationChange}
            onSelectSlot={(slot) => {
              setSelectedSlot(slot);
              setBookingError('');
            }}
          />
        </div>

        {/* Right: Booking Details Form (matches ScheduleAppointmentModal form styling) */}
        <form
          onSubmit={(e) => void handleConfirmBooking(e)}
          className="lg:col-span-5 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/70 flex items-center justify-center">
              <CalendarPlus size={14} />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900">Appointment Details</div>
              <div className="text-[11px] text-slate-500">Verify selected slot and confirm booking</div>
            </div>
          </div>

          {bookingError && <Alert>{bookingError}</Alert>}

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Doctor</span>
              <span className="font-semibold text-slate-900">{doctor?.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Date</span>
              <span className="font-semibold text-slate-900">{selectedDate}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Selected Slot</span>
              {selectedSlot ? (
                <span className="font-bold text-blue-600">{formatSlotTimeLabel(selectedSlot)}</span>
              ) : (
                <span className="text-slate-400">Select a slot on the left</span>
              )}
            </div>
            {selectedSlot?.location_name && (
              <div className="flex justify-between">
                <span className="text-slate-500">Clinic Location</span>
                <span className="font-medium text-slate-800">{selectedSlot.location_name}</span>
              </div>
            )}
          </div>

          <Field label="Purpose / Reason for Visit" required>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {COMMON_PURPOSES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPurpose(preset)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    purpose === preset
                      ? 'bg-blue-50 border-blue-500 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="patient-visit-purpose"
              className="ui-input"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              maxLength={255}
              required
              placeholder="e.g. General Consultation"
            />
          </Field>

          <Field label="Notes or Symptoms (Optional)">
            <textarea
              id="patient-visit-note"
              className="ui-textarea"
              rows={3}
              value={patientNote}
              onChange={(e) => setPatientNote(e.target.value)}
              maxLength={500}
              placeholder="Any symptoms or notes for the doctor..."
            />
          </Field>

          <button
            type="submit"
            disabled={!selectedSlot || submitting}
            className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Confirming...</span>
              </>
            ) : (
              <>
                <CalendarPlus size={14} />
                <span>Confirm Appointment Booking</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
