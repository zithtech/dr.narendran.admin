import { AlertCircle, Calendar, Clock, Loader2, Sun, Sunset } from 'lucide-react';
import { useMemo } from 'react';

import type {
  PatientAppointmentSlot,
  PatientDateSlotSummary,
  PatientDoctorLocation,
} from '../../api/patientPortalApi';
import { useNow } from '../../hooks/useNow';
import { SearchableSelect, type SearchableSelectOption } from '../ui/SearchableSelect';

export function formatSlotTimeLabel(slot: PatientAppointmentSlot): string {
  const timePart = slot.start_time || slot.slotTime?.split('T')[1] || '';
  if (timePart) {
    const dt = new Date(`2000-01-01T${timePart.slice(0, 8)}`);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    }
  }
  return slot.slotTime || slot.id;
}

export function getTodayIstDateKey(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

interface DoctorSlotPickerProps {
  todayStr: string;
  selectedDate: string;
  selectedLocationId: string;
  locations: PatientDoctorLocation[];
  summaries: PatientDateSlotSummary[];
  selectedSlot: PatientAppointmentSlot | null;
  currentSlotId?: string | null | undefined;
  slotsLoading: boolean;
  disabled?: boolean;
  onDateSelect: (date: string) => void;
  onDatePickerChange: (date: string) => void;
  onLocationChange: (locationId: string) => void;
  onSelectSlot: (slot: PatientAppointmentSlot) => void;
}

/**
 * Shared 7-day date strip, clinic location filter, and Morning/Afternoon/Evening slot grid
 * reused across Patient Appointment Booking and Patient Reschedule Drawer.
 */
export default function DoctorSlotPicker({
  todayStr,
  selectedDate,
  selectedLocationId,
  locations,
  summaries,
  selectedSlot,
  currentSlotId,
  slotsLoading,
  disabled = false,
  onDateSelect,
  onDatePickerChange,
  onLocationChange,
  onSelectSlot,
}: DoctorSlotPickerProps) {
  const locationOptions = useMemo<SearchableSelectOption[]>(() => {
    const opts: SearchableSelectOption[] = [{ value: 'all', label: 'All Clinic Locations' }];
    locations.forEach((loc) => {
      opts.push({
        value: loc.id,
        label: loc.location_name,
        ...(loc.address ? { sublabel: loc.address } : {}),
      });
    });
    return opts;
  }, [locations]);

  const activeDaySummary = useMemo(
    () => summaries.find((d) => d.date === selectedDate) || null,
    [summaries, selectedDate],
  );

  const now = useNow(true);

  const groupedSlots = useMemo(() => {
    const allSlots = activeDaySummary?.slots || [];
    return {
      morning: allSlots.filter((s) => s.session === 'morning'),
      afternoon: allSlots.filter((s) => s.session === 'afternoon'),
      evening: allSlots.filter((s) => s.session === 'evening'),
    };
  }, [activeDaySummary]);

  const renderSlotButton = (slot: PatientAppointmentSlot) => {
    const isCurrentSlot = Boolean(currentSlotId && slot.id === currentSlotId);
    // Patients may only book a slot that has not started (the server enforces the
    // same); rechecked here so slots grey out while the page stays open.
    const isPast = Boolean(slot.isPast) || new Date(`${slot.slotTime}+05:30`).getTime() <= now;
    const unavailable = Boolean(slot.isBooked || isPast || isCurrentSlot);
    const isSelected = selectedSlot?.id === slot.id;
    const timeLabel = formatSlotTimeLabel(slot);

    return (
      <button
        key={slot.id}
        type="button"
        disabled={unavailable || disabled}
        onClick={() => {
          if (!unavailable) {
            onSelectSlot(slot);
          }
        }}
        title={
          isCurrentSlot
            ? 'Current appointment slot'
            : isPast
              ? 'Slot time has passed'
              : slot.isBooked
                ? 'Slot already booked'
                : `Select ${timeLabel}`
        }
        style={{
          padding: '8px 10px',
          borderRadius: 8,
          fontSize: 12.5,
          fontWeight: isSelected ? 700 : 500,
          border: isSelected
            ? '1.5px solid #2563eb'
            : unavailable
              ? '1px dashed #cbd5e1'
              : '1px solid #e2e8f0',
          background: isSelected
            ? '#eff6ff'
            : unavailable
              ? '#f8fafc'
              : '#ffffff',
          color: isSelected
            ? '#1d4ed8'
            : unavailable
              ? '#94a3b8'
              : '#1e293b',
          boxShadow: isSelected ? '0 2px 6px rgba(37, 99, 235, 0.18)' : 'none',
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
        {isCurrentSlot ? (
          <span style={{ fontSize: 9.5, textTransform: 'uppercase', color: '#2563eb', fontWeight: 600 }}>
            Current
          </span>
        ) : slot.isBooked ? (
          <span style={{ fontSize: 9.5, textTransform: 'uppercase', color: '#ef4444', fontWeight: 600 }}>
            Booked
          </span>
        ) : isPast ? (
          <span style={{ fontSize: 9.5, textTransform: 'uppercase', color: '#94a3b8', fontWeight: 600 }}>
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {locations.length > 0 && (
          <div className="w-48">
            <SearchableSelect
              size="sm"
              value={selectedLocationId}
              onChange={(val) => onLocationChange(val || 'all')}
              options={locationOptions}
              placeholder="All Locations"
            />
          </div>
        )}
        <input
          aria-label="Pick Date"
          type="date"
          min={todayStr}
          value={selectedDate}
          onChange={(e) => onDatePickerChange(e.target.value)}
          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-500"
        />
      </div>

      {/* 7-Day Strip */}
      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
        {summaries.map((day) => {
          const isSelected = day.date === selectedDate;
          const isBlocked = Boolean(day.blockedReason);
          const hasFree = day.availableCount > 0;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onDateSelect(day.date)}
              style={{
                padding: '8px 6px',
                borderRadius: 8,
                border: isSelected
                  ? '1.5px solid #2563eb'
                  : isBlocked
                    ? '1px solid #fecaca'
                    : '1px solid #e2e8f0',
                background: isSelected
                  ? '#eff6ff'
                  : isBlocked
                    ? '#fef2f2'
                    : '#ffffff',
                color: isSelected
                  ? '#1d4ed8'
                  : isBlocked
                    ? '#b91c1c'
                    : '#1e293b',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
              }}
            >
              <span style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase' }}>
                {day.dayName}
              </span>
              <span style={{ fontSize: 15, fontWeight: 700 }}>{day.dayNumber}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  color: isBlocked ? '#dc2626' : hasFree ? '#10b981' : '#94a3b8',
                }}
              >
                {isBlocked ? 'Blocked' : hasFree ? `${day.availableCount} slots` : 'Off / Full'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Slot Grid */}
      {slotsLoading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin text-blue-600" />
          <span>Checking doctor availability...</span>
        </div>
      ) : activeDaySummary?.blockedReason ? (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 space-y-1">
          <div className="font-bold text-rose-900 flex items-center gap-1.5">
            <AlertCircle size={14} />
            <span>Doctor Unavailable on This Date</span>
          </div>
          <div>Reason: {activeDaySummary.blockedReason}. Please choose another available date.</div>
        </div>
      ) : !activeDaySummary || activeDaySummary.slots.length === 0 ? (
        <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 space-y-1.5">
          <Calendar size={22} className="mx-auto text-slate-400" />
          <div className="font-semibold text-slate-700">No slots configured for this date</div>
          <div>Please select another date from the strip above.</div>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedSlots.morning.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-2">
                <Sun size={13} className="text-amber-500" />
                <span>Morning Slots</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                {groupedSlots.morning.map(renderSlotButton)}
              </div>
            </div>
          )}

          {groupedSlots.afternoon.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-2">
                <Sunset size={13} className="text-orange-500" />
                <span>Afternoon Slots</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                {groupedSlots.afternoon.map(renderSlotButton)}
              </div>
            </div>
          )}

          {groupedSlots.evening.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-2">
                <Clock size={13} className="text-indigo-500" />
                <span>Evening Slots</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                {groupedSlots.evening.map(renderSlotButton)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

