import { App } from 'antd';
import {
  ArrowLeft,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Star,
  Stethoscope,
} from 'lucide-react';
import React, { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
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
import { WorkspaceHeader } from '../../components/ui/DataViewWorkspace';
import { Field } from '../../components/ui/Modal';
import { headerButtonClass } from '../../components/ui/PageHeader';
import { Alert, Badge, StatusDot } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import DoctorPublicReviews from '../../features/reviews/components/DoctorPublicReviews';
import { Stars } from '../../features/reviews/components/ReviewListParts';
import { doctorRatingOf } from '../../features/reviews/lib/doctorRating';
import { useImageFailure } from '../../hooks/useImageFailure';
import { useMediaToken } from '../../hooks/useMediaToken';
import type { Appointment } from '../../types/appointment';
import { getDoctorDefaultAvatar, resolveImageUrl } from '../../utils/doctorAvatar';
import { getErrorMessage } from '../../utils/errors';

const COMMON_PURPOSES = [
  'General Consultation',
  'Follow-up Visit',
  'Routine Health Checkup',
  'Second Opinion',
  'Review Lab Reports',
  'Medication Review',
];

/** The six figures above the schedule: the week shown, the chosen day and the doctor. */
function scheduleStats(
  summaries: PatientDateSlotSummary[],
  selectedDate: string,
  locations: PatientDoctorLocation[],
  doctor: Doctor | null,
): StatItem[] {
  const slots = summaries.flatMap((d) => d.slots);
  const open = summaries.reduce((sum, d) => sum + d.availableCount, 0);
  const openDays = summaries.filter((d) => d.availableCount > 0);
  const day = summaries.find((d) => d.date === selectedDate);
  const unavailable = summaries.filter((d) => !d.isDoctorAvailable).length;
  return [
    {
      id: 'open',
      label: 'Open slots',
      value: open,
      note: `In the ${summaries.length} days shown`,
      icon: CalendarCheck,
    },
    {
      id: 'days',
      label: 'Days with slots',
      value: openDays.length,
      note: openDays[0] ? `First on ${openDays[0].date}` : 'No free day in this week',
      icon: CalendarDays,
    },
    {
      id: 'selected',
      label: 'Chosen day',
      value: day ? day.availableCount : null,
      note: day ? `Open slots on ${day.date}` : 'Pick a date',
      icon: Clock,
    },
    {
      id: 'booked',
      label: 'Already booked',
      value: slots.filter((sl) => sl.isBooked).length,
      note: 'Taken in the days shown',
      icon: CalendarX,
      tone: 'attention',
    },
    {
      id: 'away',
      label: 'Doctor away',
      value: unavailable,
      note: 'Days the doctor is unavailable',
      icon: CalendarX,
    },
    {
      id: 'locations',
      label: 'Clinic locations',
      value: locations.length,
      note: doctor?.years_of_experience
        ? `${doctor.years_of_experience} years experience`
        : 'Where you can be seen',
      icon: MapPin,
    },
  ];
}

/** A titled card in the scroll area, like the dashboard cards. */
function Panel({
  icon,
  title,
  hint,
  children,
  as: Tag = 'section',
  onSubmit,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  children: ReactNode;
  as?: 'section' | 'form';
  onSubmit?: (e: React.FormEvent) => void;
}) {
  return (
    <Tag
      aria-label={title}
      onSubmit={onSubmit}
      className="space-y-3 rounded-lg border border-slate-200/90 bg-white p-3 shadow-2xs"
    >
      <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600">
          {icon}
        </span>
        <div>
          <h2 className="m-0 text-sm font-bold text-slate-900">{title}</h2>
          <p className="m-0 text-[11px] text-slate-500">{hint}</p>
        </div>
      </div>
      {children}
    </Tag>
  );
}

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
  const rawImg = doctor
    ? resolveImageUrl(
        [doctor.profile_image_url, (doctor as { profileImageUrl?: string }).profileImageUrl].find(
          Boolean,
        ),
      )
    : null;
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
          const firstAvailDay = res.summaries.find((d) => d.availableCount > 0) || res.summaries[0];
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

  const backToDoctors = {
    label: 'Doctors',
    onClick: () => {
      void navigate('/patient/doctors');
    },
  };

  /** The page frame of every Patient Portal module: header, then a scroll area. */
  const frame = (props: {
    title: string;
    subtitle: string;
    icon: typeof CalendarPlus;
    tag?: string | undefined;
    actions?: ReactNode;
    summary?: ReactNode;
    children: ReactNode;
  }) => (
    <div className="ui-page ui-page--workspace ui-theme-teal flex h-full min-h-0 flex-col">
      <WorkspaceHeader
        title={props.title}
        subtitle={props.subtitle}
        icon={props.icon}
        back={backToDoctors}
        tag={props.tag}
        count={null}
        syncedLabel=""
        actions={props.actions}
      />
      {props.summary}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-2.5 pb-8">
        {props.children}
      </div>
    </div>
  );

  if (loading) {
    return frame({
      title: 'Schedule Appointment',
      subtitle: 'Doctor availability and time slots.',
      icon: CalendarPlus,
      children: (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
          <Loader2 size={24} className="animate-spin text-blue-600" aria-hidden="true" />
          <span className="text-xs">Loading doctor schedule &amp; slots...</span>
        </div>
      ),
    });
  }

  if (error && !doctor) {
    return frame({
      title: 'Schedule Appointment',
      subtitle: 'Doctor availability and time slots.',
      icon: CalendarPlus,
      children: (
        <div className="space-y-3">
          <Alert>{error}</Alert>
          <button
            type="button"
            className={headerButtonClass.secondary}
            onClick={backToDoctors.onClick}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Back to Doctors</span>
          </button>
        </div>
      ),
    });
  }

  const specialty = doctor
    ? ([doctor.specialization, (doctor as { specialty?: string }).specialty].find(Boolean) ??
      undefined)
    : undefined;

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

    return frame({
      title: 'Appointment Confirmed',
      subtitle: `Your consultation with ${doctor.name} has been scheduled.`,
      icon: CheckCircle2,
      tag: specialty,
      children: (
        <section
          aria-label="Appointment confirmed"
          className="max-w-2xl space-y-4 rounded-lg border border-slate-200/90 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600">
              <CheckCircle2 size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-base font-bold text-slate-900">Appointment Confirmed!</h2>
                <Badge tone="blue">Token {bookedAppointment.tokenNumber}</Badge>
              </div>
              <p className="m-0 mt-0.5 text-xs text-slate-500">
                Please arrive 10 minutes before your scheduled slot time.
              </p>
            </div>
          </div>

          <dl className="m-0 grid grid-cols-1 gap-3 rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-medium text-slate-500">Doctor</dt>
              <dd className="m-0 font-bold text-slate-900">{doctor.name}</dd>
              <dd className="m-0 text-slate-600">{specialty}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">Date &amp; time</dt>
              <dd className="m-0 font-bold text-slate-900">{formattedDate}</dd>
              <dd className="m-0 font-semibold text-blue-600">{formattedTime}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">Purpose</dt>
              <dd className="m-0 font-semibold text-slate-800">{bookedAppointment.purpose}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">Status</dt>
              <dd className="m-0">
                <Badge tone="green">{bookedAppointment.status}</Badge>
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={headerButtonClass.primary}
              onClick={() => {
                void navigate('/patient/appointments');
              }}
            >
              <span>View My Appointments</span>
            </button>
            <button
              type="button"
              className={headerButtonClass.secondary}
              onClick={backToDoctors.onClick}
            >
              <span>Browse Doctors</span>
            </button>
          </div>
        </section>
      ),
    });
  }

  const displayAvatar = rawImg && !imgFailed ? rawImg : getDoctorDefaultAvatar(doctor);
  const extra = (doctor ?? {}) as {
    degrees?: string;
    clinic?: string;
    experience?: string;
    fee?: string;
  };
  const qualification = [doctor?.qualification, extra.degrees].find(Boolean);
  const stats = scheduleStats(summaries, selectedDate, locations, doctor);
  const rating = doctor ? doctorRatingOf(doctor) : null;

  return frame({
    title: doctor ? doctor.name : 'Schedule Appointment',
    subtitle:
      'Review doctor availability, pick a consultation date & time slot, and confirm your booking.',
    icon: CalendarPlus,
    tag: specialty,
    actions: (
      <button
        type="button"
        className={headerButtonClass.icon}
        onClick={() => {
          void loadSlots(startDate, selectedLocationId, true);
        }}
        disabled={slotsLoading}
        aria-label="Refresh slots"
        title="Refresh slots"
      >
        <RefreshCw size={13} className={slotsLoading ? 'animate-spin' : ''} aria-hidden="true" />
      </button>
    ),
    summary: (
      <>
        <StatStrip
          label="Availability summary"
          items={stats}
          loading={slotsLoading && summaries.length === 0}
        />
        {doctor && (
          <section
            aria-label="Doctor"
            className="flex shrink-0 flex-col gap-3 border-b border-slate-100 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-3">
              <img
                src={displayAvatar}
                alt={doctor.name}
                onError={onImageError}
                className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{doctor.name}</span>
                  <Badge tone="green">{specialty ?? 'General'}</Badge>
                  <StatusDot active={true} />
                  {rating ? (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Stars rating={rating.average} />
                      <span>
                        ({rating.count} {rating.count === 1 ? 'review' : 'reviews'})
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">No ratings yet</span>
                  )}
                </div>
                {qualification && (
                  <div className="mt-0.5">
                    <DoctorQualificationView qualification={qualification} />
                  </div>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Building2 size={13} className="text-slate-400" aria-hidden="true" />
                    {[doctor.hospital_name, extra.clinic].find(Boolean) ?? 'Main Clinic'}
                    {doctor.branch_name ? ` · ${doctor.branch_name}` : ''}
                  </span>
                  {[doctor.city, doctor.clinic_address].some(Boolean) && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={13} className="text-slate-400" aria-hidden="true" />
                      {[doctor.city, doctor.clinic_address].find(Boolean)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Stethoscope size={13} className="text-slate-400" aria-hidden="true" />
                    {extra.experience ??
                      (doctor.years_of_experience
                        ? `${doctor.years_of_experience} yrs exp`
                        : 'Specialist')}
                  </span>
                </div>
              </div>
            </div>
            <div className="shrink-0 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-left sm:text-right">
              <div className="text-[11px] font-medium text-slate-500">Consultation fee</div>
              <div className="text-sm font-bold text-slate-900">
                {extra.fee ? `₹${extra.fee}` : 'In-Clinic'}
              </div>
            </div>
          </section>
        )}
        {error && <Alert>{error}</Alert>}
      </>
    ),
    children: (
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Panel
            icon={<Clock size={14} aria-hidden="true" />}
            title="Availability & Time Slots"
            hint="Select a date and an available slot"
          >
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
          </Panel>
          {doctor && (
            <div className="mt-3">
              <Panel
                icon={<Star size={14} aria-hidden="true" />}
                title="Patient Reviews"
                hint="Ratings from patients after completed visits"
              >
                <DoctorPublicReviews key={doctor.id} doctorId={doctor.id} />
              </Panel>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <Panel
            as="form"
            onSubmit={(e) => {
              void handleConfirmBooking(e);
            }}
            icon={<CalendarPlus size={14} aria-hidden="true" />}
            title="Appointment Details"
            hint="Verify selected slot and confirm booking"
          >
            {bookingError && <Alert>{bookingError}</Alert>}

            <dl className="m-0 space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Doctor</dt>
                <dd className="m-0 font-semibold text-slate-900">{doctor?.name}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Date</dt>
                <dd className="m-0 font-semibold text-slate-900">{selectedDate}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Selected Slot</dt>
                <dd className="m-0">
                  {selectedSlot ? (
                    <span className="font-bold text-blue-600">
                      {formatSlotTimeLabel(selectedSlot)}
                    </span>
                  ) : (
                    <span className="text-slate-400">Select a slot on the left</span>
                  )}
                </dd>
              </div>
              {selectedSlot?.location_name && (
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Clinic Location</dt>
                  <dd className="m-0 font-medium text-slate-800">{selectedSlot.location_name}</dd>
                </div>
              )}
            </dl>

            <Field label="Purpose / Reason for Visit" required>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {COMMON_PURPOSES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPurpose(preset)}
                    aria-pressed={purpose === preset}
                    className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      purpose === preset
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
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
              className={`${headerButtonClass.primary} h-9! w-full!`}
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Confirming...</span>
                </>
              ) : (
                <>
                  <CalendarPlus size={14} aria-hidden="true" />
                  <span>Confirm Appointment Booking</span>
                </>
              )}
            </button>
          </Panel>
        </div>
      </div>
    ),
  });
}
