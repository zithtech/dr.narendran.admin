import { App } from 'antd';
import { CalendarClock, Clock, Hash, MapPin, Stethoscope } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type PatientAppointmentItem,
  type PatientAppointmentSlot,
  type PatientDateSlotSummary,
  type PatientDoctorLocation,
  patientPortalApi,
} from '../../api/patientPortalApi';
import { titleCase } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';
import { DetailList, Drawer, DrawerSection } from '../ui/Drawer';
import { Field } from '../ui/Modal';
import { Alert, Badge } from '../ui/primitives';
import DoctorSlotPicker, { formatSlotTimeLabel, getTodayIstDateKey } from './DoctorSlotPicker';

interface PatientRescheduleDrawerProps {
  appointment: PatientAppointmentItem | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function PatientRescheduleDrawer({
  appointment,
  open,
  onClose,
  onSuccess,
}: PatientRescheduleDrawerProps) {
  const { message } = App.useApp();
  const todayStr = useMemo(() => getTodayIstDateKey(), []);

  const [locations, setLocations] = useState<PatientDoctorLocation[]>([]);
  const [summaries, setSummaries] = useState<PatientDateSlotSummary[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');

  const [startDate, setStartDate] = useState(todayStr);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedLocationId, setSelectedLocationId] = useState<string>('all');
  const [selectedSlot, setSelectedSlot] = useState<PatientAppointmentSlot | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSlots = useCallback(
    async (
      doctorId: string,
      baseDate: string,
      locationFilter: string,
      keepSelectedDate = false,
      currentSelectedDate = todayStr,
    ) => {
      setSlotsLoading(true);
      setError('');
      try {
        const res = await patientPortalApi.getDoctorSlots(doctorId, {
          startDate: baseDate,
          days: 7,
          locationId: locationFilter,
        });
        setLocations(res.locations || []);
        setSummaries(res.summaries || []);

        const matchedDay = keepSelectedDate
          ? res.summaries.find((d) => d.date === currentSelectedDate)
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
        setError(getErrorMessage(err, 'Failed to fetch available slots for this doctor.'));
      } finally {
        setSlotsLoading(false);
      }
    },
    [todayStr],
  );

  useEffect(() => {
    if (!open || !appointment?.doctorId) return;
    setError('');
    setSubmitError('');
    setSelectedSlot(null);
    setReason('');
    setSelectedLocationId('all');
    setStartDate(todayStr);
    setSelectedDate(todayStr);
    void loadSlots(appointment.doctorId, todayStr, 'all', false, todayStr);
  }, [open, appointment?.id, appointment?.doctorId, todayStr, loadSlots]);

  const handleDatePickerChange = (newDate: string) => {
    if (!newDate || !appointment?.doctorId) return;
    const clamped = newDate < todayStr ? todayStr : newDate;
    setSelectedDate(clamped);
    setSelectedSlot(null);
    setSubmitError('');

    const isInsideWindow = summaries.some((d) => d.date === clamped);
    if (!isInsideWindow) {
      setStartDate(clamped);
      void loadSlots(appointment.doctorId, clamped, selectedLocationId, true, clamped);
    }
  };

  const handleLocationChange = (locId: string) => {
    if (!appointment?.doctorId) return;
    const nextLoc = locId || 'all';
    setSelectedLocationId(nextLoc);
    setSelectedSlot(null);
    setSubmitError('');
    void loadSlots(appointment.doctorId, startDate, nextLoc, true, selectedDate);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!appointment) return;
    setSubmitError('');

    if (!selectedSlot) {
      setSubmitError('Please select a new available time slot.');
      return;
    }
    if (selectedSlot.id === appointment.slotId) {
      setSubmitError('Please select a different time slot from your current appointment.');
      return;
    }
    if (selectedSlot.isBooked || selectedSlot.isPast) {
      setSubmitError('Selected slot is unavailable. Please choose another time slot.');
      return;
    }

    setSubmitting(true);
    try {
      await patientPortalApi.rescheduleAppointment(appointment.id, {
        newSlotId: selectedSlot.id,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      void message.success('Appointment rescheduled successfully!');
      onSuccess();
    } catch (err: unknown) {
      setSubmitError(
        getErrorMessage(err, 'Unable to reschedule appointment. Please choose another slot.'),
      );
      if (appointment.doctorId) {
        void loadSlots(appointment.doctorId, startDate, selectedLocationId, true, selectedDate);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!appointment) return null;

  const docName = appointment.doctor?.fullName || appointment.doctorName || 'Doctor';
  const docSpec = appointment.doctor?.specialty || appointment.doctorSpecialty;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      label="Appointments"
      title="Reschedule Appointment"
      subtitle={`Select a new available slot with ${docName}`}
      icon={<CalendarClock size={22} />}
      tags={
        <>
          <Badge tone="blue">{appointment.tokenNumber}</Badge>
          <Badge tone="amber">{titleCase(appointment.status.replace('_', ' '))}</Badge>
          {docSpec && <Badge tone="neutral">{docSpec}</Badge>}
        </>
      }
      stats={[
        {
          label: 'Current Date',
          value: appointment.date,
          icon: <Clock size={12} />,
        },
        {
          label: 'Current Time',
          value: appointment.time,
          icon: <Clock size={12} />,
        },
        {
          label: 'Token',
          value: appointment.tokenNumber,
          icon: <Hash size={12} />,
        },
      ]}
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            className="ui-btn ui-btn-subtle"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={!selectedSlot || submitting}
            onClick={() => void handleSubmit()}
          >
            {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {submitError && <Alert>{submitError}</Alert>}

        <DetailList
          title="Current Booking"
          items={[
            { label: 'Doctor', value: docName },
            { label: 'Purpose', value: appointment.purpose },
            {
              label: 'Clinic / Branch',
              value: [appointment.clinicName, appointment.branchName].filter(Boolean).join(' · '),
            },
          ]}
        />

        <DrawerSection title="Select New Date & Time Slot">
          <DoctorSlotPicker
            todayStr={todayStr}
            selectedDate={selectedDate}
            selectedLocationId={selectedLocationId}
            locations={locations}
            summaries={summaries}
            selectedSlot={selectedSlot}
            currentSlotId={appointment.slotId}
            slotsLoading={slotsLoading}
            disabled={submitting}
            onDateSelect={(date) => {
              setSelectedDate(date);
              setSelectedSlot(null);
              setSubmitError('');
            }}
            onDatePickerChange={handleDatePickerChange}
            onLocationChange={handleLocationChange}
            onSelectSlot={(slot) => {
              setSelectedSlot(slot);
              setSubmitError('');
            }}
          />

          {selectedSlot && (
            <div className="mt-4 p-2.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 text-xs text-blue-800">
              <div className="flex items-center gap-2">
                <Stethoscope size={14} className="text-blue-600 shrink-0" />
                <span>
                  New slot: <strong>{selectedDate}</strong> at{' '}
                  <strong>{formatSlotTimeLabel(selectedSlot)}</strong>
                </span>
              </div>
              {selectedSlot.location_name && (
                <span className="inline-flex items-center gap-1 text-blue-700">
                  <MapPin size={12} />
                  {selectedSlot.location_name}
                </span>
              )}
            </div>
          )}
        </DrawerSection>

        <DrawerSection title="Reschedule Notes">
          <Field label="Reason for Rescheduling (optional)" full>
            <textarea
              className="ui-textarea"
              rows={2}
              maxLength={300}
              placeholder="Optional note for the doctor or clinic..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </DrawerSection>
      </div>
    </Drawer>
  );
}

