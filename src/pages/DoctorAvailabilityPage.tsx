import { App } from 'antd';
import {
  Ban,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  Pencil,
  Settings,
  Stethoscope,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  type CreateAvailabilityPayload,
  type CreateBlockedDatePayload,
  doctorAvailabilityApi,
  type DoctorAvailabilitySlot,
  type DoctorBlockedDate,
} from '../api/doctorAvailabilityApi';
import { DataView } from '../components/ui/DataView';
import { Modal } from '../components/ui/Modal';
import { headerButtonClass } from '../components/ui/PageHeader';
import { QuickSelect } from '../components/ui/QuickSelect';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { titleCase } from '../lib/format';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import {
  AvailabilityNav,
  type AvailabilitySection,
  BLOCK_FACETS,
  BlockCard,
  blockColumns,
  blockDateLabel,
  branchOf,
  type BranchOption,
  COMMON_SLOT_LENGTHS,
  DayHeading,
  DoctorBar,
  type DoctorOption,
  reasonOf,
  SLOT_COLUMN_GROUPS,
  SLOT_FACETS,
  SlotCard,
  slotColumns,
  slotNameOf,
} from './availability/AvailabilityListParts';
import {
  availabilityStats,
  BLOCK_STATUS_LABELS,
  type BlockStatus,
  blockStatusOf,
  type DayOfWeek,
  DAYS_OF_WEEK,
  formatTime12,
  SLOT_STATUS_LABELS,
  type SlotStatus,
  uniqueBlocks,
  uniqueSlots,
  weekOrder,
} from './availability/availabilityStats';

export type { BranchOption, DoctorOption };

const TITLE = 'Availability & Slots';
const SUBTITLE =
  "Consultation hours, slot length and blocked dates, saved on each doctor's profile.";

const REASON_PRESETS = [
  'Annual Leave',
  'Medical Conference',
  'Emergency Surgery / OT',
  'Personal Leave',
  'Sick Leave',
  'Clinic Maintenance',
];

export default function DoctorAvailabilityPage() {
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canCreate, canUpdate, canDelete } = usePermission();

  const isCreatable = canCreate('AVAILABILITY');
  const isUpdatable = canUpdate('AVAILABILITY');
  const isDeletable = canDelete('AVAILABILITY');

  // Doctors & Branches state
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);

  // Selected doctor (only data from this doctor's profile is displayed)
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    searchParams.get('doctorId') || '',
  );

  // Main Section Tab: Weekly Availability vs Blocked Dates
  const [activeMainSection, setActiveMainSection] = useState<AvailabilitySection>('schedule');

  // Availability slots for selected doctor
  const [slots, setSlots] = useState<DoctorAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Blocked Dates state for selected doctor
  const [blockedDates, setBlockedDates] = useState<DoctorBlockedDate[]>([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  // Slot duration configuration on doctor profile
  const [selectedSlotDuration, setSelectedSlotDuration] = useState<number>(30);
  const [customSlotDuration, setCustomSlotDuration] = useState<string>('');
  const [savingSlotDuration, setSavingSlotDuration] = useState(false);

  // Status filters that the summary cards also set
  const [slotStatus, setSlotStatus] = useState<SlotStatus | ''>('');
  const [blockStatus, setBlockStatus] = useState<BlockStatus | ''>('');
  const [slotsSyncedAt, setSlotsSyncedAt] = useState<number | null>(null);
  const [blocksSyncedAt, setBlocksSyncedAt] = useState<number | null>(null);

  // Drawer state for Create / Edit weekly slot
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<DoctorAvailabilitySlot | null>(null);

  // Weekly slot form states
  const [formBranchId, setFormBranchId] = useState<string>('');
  const [formDay, setFormDay] = useState<DayOfWeek>('MONDAY');
  const [formStartTime, setFormStartTime] = useState<string>('09:00');
  const [formEndTime, setFormEndTime] = useState<string>('17:00');
  const [formSlotLength, setFormSlotLength] = useState<number>(30);
  const [formStatus, setFormStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [formCopyDays, setFormCopyDays] = useState<DayOfWeek[]>([]);
  const [savingSlot, setSavingSlot] = useState(false);

  // Drawer state for Block Date & Time
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<DoctorBlockedDate | null>(null);
  const [blockFormDate, setBlockFormDate] = useState<string>('');
  const [blockFormMode, setBlockFormMode] = useState<'all_day' | 'time_range'>('all_day');
  const [blockFormStartTime, setBlockFormStartTime] = useState<string>('09:00');
  const [blockFormEndTime, setBlockFormEndTime] = useState<string>('17:00');
  const [blockFormReason, setBlockFormReason] = useState<string>('');
  const [savingBlock, setSavingBlock] = useState(false);

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  // Load doctors and branches
  const fetchDoctorsAndBranches = useCallback(async () => {
    setLoadingDoctors(true);
    try {
      const [docsRes, branchesRes] = await Promise.all([
        api.get('doctors').catch(() => ({ data: [] })),
        api.get('branches').catch(() => ({ data: [] })),
      ]);
      const docsList: DoctorOption[] = (docsRes.data?.data || docsRes.data || []).map((d: any) => ({
        id: d.id,
        name: d.name,
        specialization: d.specialization,
        qualification: d.qualification,
        profile_image_url: d.profile_image_url,
        hospital_id: d.hospital_id,
        hospital_name: d.hospital_name,
        branch_id: d.branch_id,
        branch_name: d.branch_name,
        status: d.status,
        years_of_experience: d.years_of_experience,
        phone: d.phone,
        email: d.email,
      }));
      setDoctors(docsList);

      const bList: BranchOption[] = (branchesRes.data?.data || branchesRes.data || []).map(
        (b: any) => ({
          id: b.id,
          name: b.name,
          hospital_id: b.hospital_id,
          hospital_name: b.hospital_name,
        }),
      );
      setBranches(bList);

      // If no doctor is selected or doctor in URL is invalid, pick the first doctor
      const urlDocId = searchParams.get('doctorId');
      if (urlDocId && docsList.some((d) => d.id === urlDocId)) {
        setSelectedDoctorId(urlDocId);
      } else if (docsList.length > 0 && !selectedDoctorId) {
        setSelectedDoctorId(docsList[0]?.id || '');
      }
    } catch (err) {
      console.error('Failed to load doctors / branches:', err);
    } finally {
      setLoadingDoctors(false);
    }
  }, [searchParams, selectedDoctorId]);

  // Load availability configured strictly in the selected doctor's profile
  const fetchDoctorAvailability = useCallback(
    async (docId: string) => {
      if (!docId) {
        setSlots([]);
        return;
      }
      setLoadingSlots(true);
      try {
        const data = await doctorAvailabilityApi.getByDoctor(docId);
        setSlots(data);
        setSlotsSyncedAt(Date.now());

        // Sync doctor's current slot duration from existing profile slots
        if (data.length > 0 && data[0]?.slot_length) {
          const currentLen = data[0].slot_length;
          setSelectedSlotDuration(currentLen);
          if (!COMMON_SLOT_LENGTHS.includes(currentLen)) {
            setCustomSlotDuration(String(currentLen));
          } else {
            setCustomSlotDuration('');
          }
        }
      } catch (err: unknown) {
        message.error(getErrorMessage(err, "Failed to load doctor's availability"));
      } finally {
        setLoadingSlots(false);
      }
    },
    [message],
  );

  // Load blocked dates for selected doctor
  const fetchBlockedDates = useCallback(
    async (docId: string) => {
      if (!docId) {
        setBlockedDates([]);
        return;
      }
      setLoadingBlocked(true);
      try {
        const data = await doctorAvailabilityApi.getBlockedDates(docId);
        setBlockedDates(data);
        setBlocksSyncedAt(Date.now());
      } catch (err: unknown) {
        message.error(getErrorMessage(err, 'Failed to load doctor blocked dates'));
      } finally {
        setLoadingBlocked(false);
      }
    },
    [message],
  );

  useEffect(() => {
    void fetchDoctorsAndBranches();
  }, [fetchDoctorsAndBranches]);

  useEffect(() => {
    if (selectedDoctorId) {
      void fetchDoctorAvailability(selectedDoctorId);
      void fetchBlockedDates(selectedDoctorId);
    }
  }, [selectedDoctorId, fetchDoctorAvailability, fetchBlockedDates]);

  // Handle Doctor Change
  const handleSelectDoctor = (docId: string) => {
    setSelectedDoctorId(docId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (docId) next.set('doctorId', docId);
      else next.delete('doctorId');
      return next;
    });
  };

  // Selected Doctor Object
  const currentDoctor = useMemo(() => {
    return doctors.find((d) => d.id === selectedDoctorId) || null;
  }, [doctors, selectedDoctorId]);

  // Available branches for current doctor's hospital
  const doctorBranches = useMemo(() => {
    if (!currentDoctor?.hospital_id) return branches;
    const matched = branches.filter((b) => b.hospital_id === currentDoctor.hospital_id);
    return matched.length > 0 ? matched : branches;
  }, [currentDoctor, branches]);

  // Open Weekly Slot Editor Drawer
  const handleOpenEditor = (slot?: DoctorAvailabilitySlot | null, defaultDay?: DayOfWeek) => {
    if (slot ? !isUpdatable : !isCreatable) {
      void message.warning('You do not have permission to configure consultation hours.');
      return;
    }
    const targetDocId = selectedDoctorId || doctors[0]?.id || '';
    if (!targetDocId) {
      void message.warning('Please select a doctor profile to configure consultation hours.');
      return;
    }
    if (!selectedDoctorId && targetDocId) {
      setSelectedDoctorId(targetDocId);
    }
    if (slot) {
      setEditingSlot(slot);
      setFormBranchId(slot.branch_id);
      setFormDay(slot.day_of_week);
      setFormStartTime(slot.start_time.slice(0, 5));
      setFormEndTime(slot.end_time.slice(0, 5));
      setFormSlotLength(slot.slot_length || selectedSlotDuration || 30);
      setFormStatus(slot.status);
      setFormCopyDays([]);
    } else {
      setEditingSlot(null);
      setFormBranchId(currentDoctor?.branch_id || doctorBranches[0]?.id || branches[0]?.id || '');
      setFormDay(defaultDay || 'MONDAY');
      setFormStartTime('09:00');
      setFormEndTime('17:00');
      setFormSlotLength(selectedSlotDuration || 30);
      setFormStatus('ACTIVE');
      setFormCopyDays([]);
    }
    setIsEditorOpen(true);
  };

  // Save Weekly Slot (Create or Update in Doctor Profile)
  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingSlot ? !isUpdatable : !isCreatable) return;
    if (!selectedDoctorId) {
      message.error('Please select a doctor');
      return;
    }
    if (!formBranchId) {
      message.error('Please select a hospital branch / clinic');
      return;
    }
    if (formEndTime <= formStartTime) {
      message.error('End time must be later than start time');
      return;
    }

    // Check for duplicate or overlapping schedule on target day(s)
    if (formStatus === 'ACTIVE') {
      const targetDays = editingSlot ? [formDay] : [formDay, ...formCopyDays];
      for (const day of targetDays) {
        const overlap = slots.find((s) => {
          if (editingSlot && s.id === editingSlot.id) return false;
          if (s.day_of_week !== day || s.status !== 'ACTIVE') return false;
          const sStart = s.start_time.slice(0, 5);
          const sEnd = s.end_time.slice(0, 5);
          return formStartTime < sEnd && formEndTime > sStart;
        });
        if (overlap) {
          const isExact =
            overlap.start_time.slice(0, 5) === formStartTime &&
            overlap.end_time.slice(0, 5) === formEndTime;
          message.error(
            isExact
              ? `Schedule for ${titleCase(day)} (${formStartTime} - ${formEndTime}) already exists. Duplicate schedules are not allowed.`
              : `Schedule for ${titleCase(day)} overlaps with an existing schedule (${overlap.start_time.slice(0, 5)} - ${overlap.end_time.slice(0, 5)}). Overlapping schedules are not allowed.`,
          );
          return;
        }
      }
    }

    setSavingSlot(true);
    try {
      const payload: CreateAvailabilityPayload = {
        doctor_id: selectedDoctorId,
        branch_id: formBranchId,
        day_of_week: formDay,
        start_time: formStartTime.length === 5 ? `${formStartTime}:00` : formStartTime,
        end_time: formEndTime.length === 5 ? `${formEndTime}:00` : formEndTime,
        slot_length: formSlotLength,
        status: formStatus,
      };

      if (editingSlot) {
        await doctorAvailabilityApi.update(editingSlot.id, payload);
        message.success('Availability updated successfully in Doctor Profile!');
      } else {
        await doctorAvailabilityApi.create(payload);

        if (formCopyDays.length > 0) {
          for (const copyDay of formCopyDays) {
            await doctorAvailabilityApi.create({
              ...payload,
              day_of_week: copyDay,
            });
          }
          message.success(
            `Availability configured across ${formCopyDays.length + 1} days in Doctor Profile!`,
          );
        } else {
          message.success('Availability added to Doctor Profile!');
        }
      }

      setIsEditorOpen(false);
      void fetchDoctorAvailability(selectedDoctorId);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to save availability'));
    } finally {
      setSavingSlot(false);
    }
  };

  // Update Slot Duration across Doctor Profile
  const handleSaveDoctorSlotDuration = async () => {
    if (!isUpdatable || !selectedDoctorId) return;
    const duration = customSlotDuration ? parseInt(customSlotDuration, 10) : selectedSlotDuration;
    if (isNaN(duration) || duration < 5 || duration > 240) {
      message.error('Slot duration must be between 5 and 240 minutes');
      return;
    }

    setSavingSlotDuration(true);
    try {
      const res = await doctorAvailabilityApi.updateDoctorSlotLength(selectedDoctorId, duration);
      setSelectedSlotDuration(duration);
      message.success(
        `Configured ${duration}-minute slot duration for ${currentDoctor?.name || 'doctor'} (${res.count} schedule${res.count === 1 ? '' : 's'} updated)!`,
      );
      void fetchDoctorAvailability(selectedDoctorId);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to update slot duration'));
    } finally {
      setSavingSlotDuration(false);
    }
  };

  // Open Block Date Drawer
  const handleOpenBlockModal = (block?: DoctorBlockedDate | null) => {
    if (block ? !isUpdatable : !isCreatable) {
      void message.warning('You do not have permission to block dates.');
      return;
    }
    const targetDocId = selectedDoctorId || doctors[0]?.id || '';
    if (!targetDocId) {
      void message.warning('Please select a doctor profile to manage blocked dates.');
      return;
    }
    if (!selectedDoctorId && targetDocId) {
      setSelectedDoctorId(targetDocId);
    }
    if (block) {
      setEditingBlock(block);
      setBlockFormDate(block.blocked_date);
      setBlockFormMode(block.is_all_day ? 'all_day' : 'time_range');
      setBlockFormStartTime(block.start_time.slice(0, 5) || '09:00');
      setBlockFormEndTime(block.end_time.slice(0, 5) || '17:00');
      setBlockFormReason(block.reason || '');
    } else {
      setEditingBlock(null);
      setBlockFormDate(todayStr);
      setBlockFormMode('all_day');
      setBlockFormStartTime('09:00');
      setBlockFormEndTime('17:00');
      setBlockFormReason('');
    }
    setIsBlockModalOpen(true);
  };

  // Save Blocked Date / Time
  const handleSaveBlockedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBlock ? !isUpdatable : !isCreatable) return;
    if (!selectedDoctorId) {
      message.error('Please select a doctor');
      return;
    }
    if (!blockFormDate) {
      message.error('Please select a date to block');
      return;
    }
    if (blockFormMode === 'time_range' && blockFormEndTime <= blockFormStartTime) {
      message.error('End time must be after start time');
      return;
    }

    let normalizedDate = blockFormDate.trim();
    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(normalizedDate)) {
      const parts = normalizedDate.split(/[-/]/);
      normalizedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    }

    const isAllDay = blockFormMode === 'all_day';
    const newStart = isAllDay ? '00:00' : blockFormStartTime;
    const newEnd = isAllDay ? '23:59' : blockFormEndTime;

    // Pre-validate duplicate or overlapping blocked date
    const existingBlock = blockedDates.find((b) => {
      if (editingBlock && b.id === editingBlock.id) return false;
      if (b.blocked_date !== normalizedDate) return false;
      const bStart = b.start_time.slice(0, 5);
      const bEnd = b.end_time.slice(0, 5);
      const isExAllDay = b.is_all_day || (bStart <= '00:00' && bEnd >= '23:59');
      if (isAllDay || isExAllDay) return true;
      return newStart < bEnd && newEnd > bStart;
    });

    if (existingBlock) {
      message.error(
        `This date (${normalizedDate}) is already blocked for this doctor${
          existingBlock.reason ? ` (${existingBlock.reason})` : ''
        }. Duplicate blocked dates are not allowed.`,
      );
      return;
    }

    setSavingBlock(true);
    try {
      const payload: CreateBlockedDatePayload = {
        doctor_id: selectedDoctorId,
        blocked_date: normalizedDate,
        is_all_day: isAllDay,
        start_time: isAllDay ? '00:00:00' : `${blockFormStartTime}:00`,
        end_time: isAllDay ? '23:59:59' : `${blockFormEndTime}:00`,
        reason: blockFormReason.trim() || undefined,
      };

      if (editingBlock) {
        await doctorAvailabilityApi.updateBlockedDate(selectedDoctorId, editingBlock.id, payload);
        message.success('Blocked date updated successfully! Appointment slots updated.');
      } else {
        const created = await doctorAvailabilityApi.createBlockedDate(selectedDoctorId, payload);
        message.success('Date and time blocked successfully! Appointment slots updated.');
        setBlockStatus('');
        setActiveMainSection('blocked');
        if (created?.id) {
          setBlockedDates((prev) => {
            const exists = prev.some((item) => item.id === created.id);
            return exists ? prev : [...prev, created];
          });
        }
      }

      setIsBlockModalOpen(false);
      await fetchBlockedDates(selectedDoctorId);
      void fetchDoctorAvailability(selectedDoctorId);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to save blocked date'));
    } finally {
      setSavingBlock(false);
    }
  };

  const weekSlots = useMemo(() => weekOrder(uniqueSlots(slots)), [slots]);
  const blocks = useMemo(
    () =>
      [...uniqueBlocks(blockedDates)].sort((a, b) => a.blocked_date.localeCompare(b.blocked_date)),
    [blockedDates],
  );
  const daysOff = useMemo(
    () => DAYS_OF_WEEK.filter((d) => !weekSlots.some((s) => s.day_of_week === d)),
    [weekSlots],
  );

  const refreshAll = useCallback(async () => {
    if (!selectedDoctorId) return;
    await Promise.all([
      fetchDoctorAvailability(selectedDoctorId),
      fetchBlockedDates(selectedDoctorId),
    ]);
  }, [selectedDoctorId, fetchDoctorAvailability, fetchBlockedDates]);

  const slotResource = useMemo(
    () => ({
      items: weekSlots,
      loading: loadingDoctors || loadingSlots,
      error: '',
      syncedAt: slotsSyncedAt,
      refresh: refreshAll,
    }),
    [weekSlots, loadingDoctors, loadingSlots, slotsSyncedAt, refreshAll],
  );
  const blockResource = useMemo(
    () => ({
      items: blocks,
      loading: loadingDoctors || loadingBlocked,
      error: '',
      syncedAt: blocksSyncedAt,
      refresh: refreshAll,
    }),
    [blocks, loadingDoctors, loadingBlocked, blocksSyncedAt, refreshAll],
  );

  const onSchedule = activeMainSection === 'schedule';
  const loaded = (onSchedule ? slotsSyncedAt : blocksSyncedAt) !== null;
  const stats = availabilityStats(weekSlots, blocks, selectedSlotDuration, {
    slotStatus,
    blockStatus,
    onSlotStatus: (status) => {
      setSlotStatus(status);
      setActiveMainSection('schedule');
    },
    onBlockStatus: (status) => {
      setBlockStatus(status);
      setActiveMainSection('blocked');
    },
  });

  const slotSelect = {
    label: 'Session status',
    allLabel: 'All statuses',
    labels: SLOT_STATUS_LABELS,
    value: slotStatus,
    onChange: setSlotStatus,
  };
  const blockSelect = {
    label: 'Blocked date status',
    allLabel: 'Past and upcoming',
    labels: BLOCK_STATUS_LABELS,
    value: blockStatus,
    onChange: setBlockStatus,
  };

  const summary = (
    <>
      <AvailabilityNav
        active={activeMainSection}
        onChange={setActiveMainSection}
        counts={{ schedule: slots.length, blocked: blockedDates.length }}
      />
      <DoctorBar
        doctors={doctors}
        loading={loadingDoctors}
        doctorId={selectedDoctorId}
        onDoctorChange={handleSelectDoctor}
        canUpdate={isUpdatable}
        slotLength={{
          value: selectedSlotDuration,
          custom: customSlotDuration,
          saving: savingSlotDuration,
          onPreset: (minutes) => {
            setSelectedSlotDuration(minutes);
            setCustomSlotDuration('');
          },
          onCustom: (text) => {
            setCustomSlotDuration(text);
            const parsed = parseInt(text, 10);
            if (!isNaN(parsed) && parsed > 0) setSelectedSlotDuration(parsed);
          },
          onApply: () => {
            void handleSaveDoctorSlotDuration();
          },
        }}
      />
      <StatStrip label="Availability summary" items={stats} loading={!loaded} />
      {onSchedule ? (
        <QuickSelect placement="phone" {...slotSelect} />
      ) : (
        <QuickSelect placement="phone" {...blockSelect} />
      )}
    </>
  );

  const shared = {
    moduleSlug: 'AVAILABILITY',
    layout: 'workspace' as const,
    accent: 'teal' as const,
    title: TITLE,
    subtitle: SUBTITLE,
    icon: CalendarClock,
    summary,
    canCreate: isCreatable,
    canUpdate: isUpdatable,
    canDelete: isDeletable,
    enableDesktopCardView: true,
    desktopViewModePlacement: 'header' as const,
  };

  return (
    <>
      {onSchedule ? (
        <DataView<DoctorAvailabilitySlot>
          key="schedule"
          {...shared}
          prefsKey="AVAILABILITY_SLOTS"
          noun="session"
          nounPlural="sessions"
          resource={slotResource}
          searchPlaceholder="Search day or branch…"
          searchFields={(s) => [titleCase(s.day_of_week), branchOf(s), formatTime12(s.start_time)]}
          facets={SLOT_FACETS}
          activeTab={slotStatus}
          onTabChange={() => setSlotStatus('')}
          tabFilter={(s, tab) => s.status === tab}
          scope={`${selectedDoctorId}|${slotStatus}`}
          toolbarExtra={<QuickSelect placement="toolbar" {...slotSelect} />}
          columnGroups={SLOT_COLUMN_GROUPS}
          columns={slotColumns}
          grouping={{
            idOf: (s) => s.day_of_week,
            emptyGroupIds: daysOff,
            heading: (day) => (
              <DayHeading
                day={day as DayOfWeek}
                slots={weekSlots.filter((s) => s.day_of_week === day)}
                onAdd={isCreatable ? () => handleOpenEditor(null, day as DayOfWeek) : undefined}
              />
            ),
          }}
          nameOf={slotNameOf}
          onEdit={(s) => handleOpenEditor(s)}
          onDelete={(s) => doctorAvailabilityApi.delete(s.id)}
          deleteWarning="Appointments outside the remaining hours may be affected."
          createLabel="Add Availability Slot"
          onCreate={() => handleOpenEditor(null)}
          extraActions={
            isCreatable ? (
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => handleOpenBlockModal(null)}
                disabled={!selectedDoctorId && doctors.length === 0}
                aria-label="Block Date / Time"
                title="Block a date or time range"
              >
                <CalendarX size={13} aria-hidden="true" />
                <span className="max-xl:sr-only">Block Date</span>
              </button>
            ) : null
          }
          renderMobileCard={(s, helpers) => <SlotCard key={s.id} slot={s} {...helpers} />}
          emptyTitle="No consultation hours yet"
          emptyHint={`Weekly hours saved on ${currentDoctor?.name ?? 'the doctor'}'s profile appear here, grouped by day.`}
        />
      ) : (
        <DataView<DoctorBlockedDate>
          key="blocked"
          {...shared}
          prefsKey="AVAILABILITY_BLOCKED"
          noun="blocked date"
          nounPlural="blocked dates"
          resource={blockResource}
          searchPlaceholder="Search date or reason…"
          searchFields={(b) => [b.blocked_date, blockDateLabel(b), reasonOf(b)]}
          facets={BLOCK_FACETS}
          dateOf={(b) => b.blocked_date}
          dateLabel="Blocked"
          activeTab={blockStatus}
          onTabChange={() => setBlockStatus('')}
          tabFilter={(b, tab) => blockStatusOf(b) === tab}
          scope={`${selectedDoctorId}|${blockStatus}`}
          toolbarExtra={<QuickSelect placement="toolbar" {...blockSelect} />}
          columns={blockColumns}
          nameOf={blockDateLabel}
          onEdit={(b) => handleOpenBlockModal(b)}
          onDelete={(b) => doctorAvailabilityApi.deleteBlockedDate(selectedDoctorId, b.id)}
          deleteWarning="The doctor becomes bookable again on this date, following the weekly hours."
          createLabel="Block Date / Time"
          onCreate={() => handleOpenBlockModal(null)}
          renderMobileCard={(b, helpers) => <BlockCard key={b.id} block={b} {...helpers} />}
          emptyTitle="No blocked dates"
          emptyHint={`${currentDoctor?.name ?? 'The doctor'} is bookable on every day of the weekly hours.`}
        />
      )}

      {/* Create / Edit Availability Slot Common Drawer (matching DoctorModal) */}
      <Modal
        open={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        size="lg"
        variant="drawer"
        className="doctor-create-drawer-modal ui-theme-teal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background:
                  'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
                color: 'var(--color-blue-600)',
                border: '1px solid var(--color-blue-200)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                boxShadow: '0 2px 6px rgba(15, 118, 110, 0.16)',
              }}
            >
              {editingSlot ? <Pencil size={18} /> : <CalendarClock size={18} />}
            </div>
            <div className="doctor-modal-title-wrap">
              <div
                className="doctor-modal-title"
                style={{
                  fontSize: 16.5,
                  fontWeight: 700,
                  color: 'var(--ui-text, #0f172a)',
                  letterSpacing: '-0.01em',
                }}
              >
                {editingSlot ? 'Edit Availability Slot' : 'Add Availability Slot'}
              </div>
              <div
                className="doctor-modal-subtitle"
                style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}
              >
                {currentDoctor?.name
                  ? `Configuring consultation schedule for ${currentDoctor.name}`
                  : 'Configure weekly consultation hours and slot duration'}
              </div>
            </div>
          </div>
        }
        description=""
      >
        <form onSubmit={handleSaveSlot} className="ui-modal-form" noValidate>
          <style>{`
            .doctor-create-drawer-modal {
              width: min(640px, 100vw) !important;
              max-width: 640px !important;
              background: #ffffff;
              box-shadow: -12px 0 36px rgba(15, 23, 42, 0.14) !important;
            }
            .doctor-create-drawer-modal .ui-modal-head {
              padding: 18px 26px;
              background: #ffffff;
              border-bottom: 1px solid #f1f5f9;
            }
            .doctor-create-drawer-modal .ui-modal-body {
              padding: 20px 24px;
              background: #f8fafc;
              display: flex;
              flex-direction: column;
              gap: 14px;
            }
            .doctor-section-card {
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
            .doctor-section-card:hover {
              border-color: #cbd5e1;
            }
            .doctor-modal-grid-2 {
              display: grid;
              grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
              gap: 12px;
            }
            .doctor-modal-time-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px;
            }
            .doctor-status-options-row {
              display: flex;
              gap: 10px;
              flex-wrap: wrap;
            }
            .doctor-block-scope-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 10px;
            }
            .doctor-modal-footer {
              display: flex;
              align-items: center;
              justify-content: space-between;
              padding: 16px 24px;
              border-top: 1px solid #f1f5f9;
              background: #ffffff;
            }
            .doctor-modal-footer-hint {
              font-size: 12px;
              color: #64748b;
            }
            .doctor-modal-footer-actions {
              display: flex;
              gap: 8px;
              align-items: center;
            }
            @media (max-width: 640px) {
              .doctor-create-drawer-modal {
                width: 100vw !important;
                max-width: 100vw !important;
              }
              .doctor-create-drawer-modal .ui-modal-head {
                padding: 14px 16px !important;
              }
              .doctor-create-drawer-modal .ui-modal-body {
                padding: 12px 14px !important;
                gap: 12px !important;
              }
              .doctor-section-card {
                padding: 14px 12px !important;
                gap: 12px !important;
              }
              .doctor-modal-grid-2 {
                grid-template-columns: 1fr !important;
                gap: 10px !important;
              }
              .doctor-modal-footer {
                flex-direction: column-reverse !important;
                align-items: stretch !important;
                gap: 12px !important;
                padding: 12px 16px !important;
              }
              .doctor-modal-footer-hint {
                text-align: center !important;
                font-size: 11px !important;
              }
              .doctor-modal-footer-actions {
                width: 100% !important;
                display: flex !important;
                gap: 8px !important;
              }
              .doctor-modal-footer-actions > button {
                flex: 1 !important;
                justify-content: center !important;
                min-height: 38px !important;
              }
              .doctor-modal-title {
                font-size: 15px !important;
              }
              .doctor-modal-subtitle {
                font-size: 11px !important;
                line-height: 1.35 !important;
              }
            }
            @media (max-width: 480px) {
              .doctor-modal-time-grid {
                grid-template-columns: 1fr !important;
                gap: 10px !important;
              }
              .doctor-block-scope-grid {
                grid-template-columns: 1fr !important;
                gap: 8px !important;
              }
              .doctor-status-options-row {
                flex-direction: column !important;
                gap: 8px !important;
              }
            }
            .doctor-section-header {
              display: flex;
              align-items: center;
              gap: 8px;
              padding-bottom: 8px;
              border-bottom: 1px solid #f1f5f9;
            }
            .doctor-section-badge {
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
            .doctor-section-tag {
              font-size: 11px;
              font-weight: 700;
              letter-spacing: 0.06em;
              color: #475569;
              text-transform: uppercase;
            }
            .doctor-status-btn {
              flex: 1;
              padding: 12px 14px;
              border-radius: 9px;
              cursor: pointer;
              text-align: left;
              display: flex;
              align-items: flex-start;
              gap: 10px;
              transition: all 0.15s ease;
              position: relative;
            }
            .doctor-status-btn.is-active {
              border: 1.5px solid var(--color-blue-600) !important;
              background: var(--color-blue-50) !important;
              box-shadow: 0 2px 6px rgba(15, 118, 110, 0.12);
            }
            .doctor-status-btn:not(.is-active) {
              border: 1px solid #e2e8f0;
              background: #ffffff;
            }
            .doctor-status-btn:not(.is-active):hover {
              background: #fafafa;
              border-color: #cbd5e1;
            }
            .doctor-submit-btn {
              background: linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%) !important;
              box-shadow: 0 2px 8px rgba(15, 118, 110, 0.28) !important;
              border: none !important;
              color: #ffffff !important;
              height: 38px;
              padding: 0 18px;
              font-size: 13px;
              font-weight: 600;
              border-radius: 8px;
              display: inline-flex;
              align-items: center;
              gap: 6px;
              cursor: pointer;
            }
            .doctor-submit-btn:hover:not(:disabled) {
              background: linear-gradient(135deg, var(--color-blue-700) 0%, var(--color-blue-800) 100%) !important;
              box-shadow: 0 4px 12px rgba(15, 118, 110, 0.36) !important;
            }
          `}</style>

          <div className="ui-modal-body">
            {/* Section 1: Doctor & Facility Assignment */}
            <div className="doctor-section-card">
              <div className="doctor-section-header">
                <div className="doctor-section-badge">
                  <Stethoscope size={13} />
                </div>
                <div className="doctor-section-tag">Doctor &amp; Facility Assignment</div>
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Stethoscope size={16} style={{ color: 'var(--color-blue-600)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 650, color: '#0f172a', fontSize: 13 }}>
                    {currentDoctor?.name || 'Selected Doctor'}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>
                    {[currentDoctor?.specialization, currentDoctor?.hospital_name]
                      .filter(Boolean)
                      .join(' · ') || 'Doctor Profile'}
                  </div>
                </div>
              </div>

              <div className="doctor-modal-grid-2">
                <div>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      marginBottom: 5,
                    }}
                  >
                    <span>Hospital Branch / Clinic</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <SearchableSelect
                    aria-label="Hospital Branch"
                    value={formBranchId}
                    onChange={(val) => setFormBranchId(val)}
                    placeholder="Select Branch"
                    searchPlaceholder="Search branches..."
                    options={doctorBranches.map((b) => ({
                      value: b.id,
                      label: b.name,
                    }))}
                  />
                </div>

                <div>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      marginBottom: 5,
                    }}
                  >
                    <span>Day of Week</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <SearchableSelect
                    aria-label="Day of Week"
                    searchable={false}
                    value={formDay}
                    onChange={(val) => setFormDay((val || 'MONDAY') as DayOfWeek)}
                    options={DAYS_OF_WEEK.map((d) => ({
                      value: d,
                      label: titleCase(d),
                    }))}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Consultation Hours & Slot Duration */}
            <div className="doctor-section-card">
              <div className="doctor-section-header">
                <div className="doctor-section-badge">
                  <Clock size={13} />
                </div>
                <div className="doctor-section-tag">Consultation Hours &amp; Duration</div>
              </div>

              <div className="doctor-modal-time-grid">
                <div>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      marginBottom: 5,
                    }}
                  >
                    <span>Start Time</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="time"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    required
                    className="ui-input"
                    style={{ width: '100%', height: 38, fontSize: 13 }}
                  />
                </div>
                <div>
                  <label
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      marginBottom: 5,
                    }}
                  >
                    <span>End Time</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="time"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    required
                    className="ui-input"
                    style={{ width: '100%', height: 38, fontSize: 13 }}
                  />
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
                    Appointment Slot Duration (Minutes) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-blue-600)' }}>
                    {formSlotLength} Mins
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {COMMON_SLOT_LENGTHS.map((len) => (
                    <button
                      key={len}
                      type="button"
                      onClick={() => setFormSlotLength(len)}
                      style={{
                        border:
                          formSlotLength === len
                            ? '1px solid var(--color-blue-600)'
                            : '1px solid #e2e8f0',
                        background: formSlotLength === len ? 'var(--color-blue-600)' : '#ffffff',
                        color: formSlotLength === len ? '#ffffff' : '#334155',
                        borderRadius: 7,
                        padding: '5px 11px',
                        fontSize: 12,
                        cursor: 'pointer',
                        fontWeight: formSlotLength === len ? 650 : 500,
                      }}
                    >
                      {len} Mins
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 3: Status & Multi-Day Replication */}
            <div className="doctor-section-card">
              <div className="doctor-section-header">
                <div className="doctor-section-badge">
                  <Settings size={13} />
                </div>
                <div className="doctor-section-tag">
                  Schedule Status{!editingSlot ? ' & Replication' : ''}
                </div>
              </div>

              <div className="doctor-status-options-row">
                <button
                  type="button"
                  className={`doctor-status-btn ${formStatus === 'ACTIVE' ? 'is-active' : ''}`}
                  onClick={() => setFormStatus('ACTIVE')}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#22c55e',
                      marginTop: 4,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 650,
                        color: formStatus === 'ACTIVE' ? 'var(--color-blue-700)' : '#334155',
                      }}
                    >
                      Active
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                      Available for appointment bookings.
                    </div>
                  </div>
                  {formStatus === 'ACTIVE' && (
                    <CheckCircle2
                      size={16}
                      style={{ color: 'var(--color-blue-600)', flexShrink: 0 }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  className={`doctor-status-btn ${formStatus === 'INACTIVE' ? 'is-active' : ''}`}
                  onClick={() => setFormStatus('INACTIVE')}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#94a3b8',
                      marginTop: 4,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 650,
                        color: formStatus === 'INACTIVE' ? 'var(--color-blue-700)' : '#334155',
                      }}
                    >
                      Inactive
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>
                      Temporarily paused for consultations.
                    </div>
                  </div>
                  {formStatus === 'INACTIVE' && (
                    <CheckCircle2
                      size={16}
                      style={{ color: 'var(--color-blue-600)', flexShrink: 0 }}
                    />
                  )}
                </button>
              </div>

              {!editingSlot && (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '10px 14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 650,
                      color: '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      marginBottom: 6,
                    }}
                  >
                    <Copy size={13} style={{ color: 'var(--color-blue-600)' }} /> Replicate to other
                    days (Optional)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {DAYS_OF_WEEK.filter((d) => d !== formDay).map((d) => {
                      const isChecked = formCopyDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            setFormCopyDays((prev) =>
                              isChecked ? prev.filter((item) => item !== d) : [...prev, d],
                            );
                          }}
                          style={{
                            border: isChecked
                              ? '1px solid var(--color-blue-600)'
                              : '1px solid #cbd5e1',
                            background: isChecked ? 'var(--color-blue-50)' : '#ffffff',
                            color: isChecked ? 'var(--color-blue-700)' : '#475569',
                            borderRadius: 6,
                            padding: '4px 9px',
                            fontSize: 11.5,
                            cursor: 'pointer',
                            fontWeight: isChecked ? 650 : 500,
                          }}
                        >
                          {titleCase(d).slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="ui-modal-foot doctor-modal-footer">
            <div className="doctor-modal-footer-hint">
              Fields marked with <span style={{ color: '#ef4444' }}>*</span> are required
            </div>
            <div className="doctor-modal-footer-actions">
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => setIsEditorOpen(false)}
                disabled={savingSlot}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingSlot} className="doctor-submit-btn">
                {savingSlot ? (
                  'Saving…'
                ) : editingSlot ? (
                  <>
                    <Pencil size={14} />
                    <span>Update Availability</span>
                  </>
                ) : (
                  <>
                    <CalendarClock size={14} />
                    <span>Save to Doctor Profile</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Block Date & Time Slots Common Drawer */}
      <Modal
        open={isBlockModalOpen}
        onClose={() => setIsBlockModalOpen(false)}
        size="lg"
        variant="drawer"
        className="doctor-create-drawer-modal ui-theme-teal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
                color: '#dc2626',
                border: '1px solid #fecaca',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <CalendarX size={18} />
            </div>
            <div className="doctor-modal-title-wrap">
              <div
                className="doctor-modal-title"
                style={{
                  fontSize: 16.5,
                  fontWeight: 700,
                  color: 'var(--ui-text, #0f172a)',
                  letterSpacing: '-0.01em',
                }}
              >
                {editingBlock ? 'Edit Blocked Date / Time' : 'Block Date & Time Slots'}
              </div>
              <div
                className="doctor-modal-subtitle"
                style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}
              >
                Prevent appointments during doctor leave, surgeries, or unavailable hours
              </div>
            </div>
          </div>
        }
        description=""
      >
        <form onSubmit={handleSaveBlockedDate} className="ui-modal-form" noValidate>
          <div
            className="ui-modal-body"
            style={{
              padding: '20px 24px',
              background: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {/* Doctor Info Card */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Stethoscope size={16} style={{ color: '#dc2626' }} />
              <div>
                <div style={{ fontWeight: 650, color: '#0f172a', fontSize: 13 }}>
                  {currentDoctor?.name || 'Selected Doctor'}
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  {[currentDoctor?.specialization, currentDoctor?.hospital_name]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              {/* Date Picker */}
              <div>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#334155',
                    display: 'block',
                    marginBottom: 6,
                  }}
                >
                  DATE TO BLOCK <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="date"
                  value={blockFormDate}
                  onChange={(e) => setBlockFormDate(e.target.value)}
                  required
                  className="ui-input"
                  style={{ width: '100%', height: 38, fontSize: 13 }}
                />
              </div>

              {/* Scope Selector: Full Day vs Specific Range */}
              <div>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#334155',
                    display: 'block',
                    marginBottom: 6,
                  }}
                >
                  BLOCK TYPE / SCOPE <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div className="doctor-block-scope-grid">
                  <div
                    onClick={() => setBlockFormMode('all_day')}
                    style={{
                      border:
                        blockFormMode === 'all_day' ? '2px solid #dc2626' : '1px solid #e2e8f0',
                      background: blockFormMode === 'all_day' ? '#fef2f2' : '#ffffff',
                      borderRadius: 10,
                      padding: '12px 14px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 700,
                        fontSize: 13,
                        color: '#991b1b',
                      }}
                    >
                      <Ban size={15} />
                      <span>Entire Day</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                      Block all consultation hours for this full date
                    </div>
                  </div>

                  <div
                    onClick={() => setBlockFormMode('time_range')}
                    style={{
                      border:
                        blockFormMode === 'time_range' ? '2px solid #dc2626' : '1px solid #e2e8f0',
                      background: blockFormMode === 'time_range' ? '#fef2f2' : '#ffffff',
                      borderRadius: 10,
                      padding: '12px 14px',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontWeight: 700,
                        fontSize: 13,
                        color: '#991b1b',
                      }}
                    >
                      <Clock size={15} />
                      <span>Time Range</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                      Block specific hours (e.g. 10:00 AM – 01:00 PM)
                    </div>
                  </div>
                </div>
              </div>

              {/* Time pickers when time_range is selected */}
              {blockFormMode === 'time_range' && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fee2e2',
                    borderRadius: 10,
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="doctor-modal-time-grid">
                    <div>
                      <label
                        style={{
                          fontSize: 11.5,
                          fontWeight: 650,
                          color: '#7f1d1d',
                          display: 'block',
                          marginBottom: 4,
                        }}
                      >
                        START TIME *
                      </label>
                      <input
                        type="time"
                        value={blockFormStartTime}
                        onChange={(e) => setBlockFormStartTime(e.target.value)}
                        required
                        className="ui-input"
                        style={{ width: '100%', height: 36, fontSize: 12.5 }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          fontSize: 11.5,
                          fontWeight: 650,
                          color: '#7f1d1d',
                          display: 'block',
                          marginBottom: 4,
                        }}
                      >
                        END TIME *
                      </label>
                      <input
                        type="time"
                        value={blockFormEndTime}
                        onChange={(e) => setBlockFormEndTime(e.target.value)}
                        required
                        className="ui-input"
                        style={{ width: '100%', height: 36, fontSize: 12.5 }}
                      />
                    </div>
                  </div>

                  {/* Quick Presets */}
                  <div>
                    <span style={{ fontSize: 11, color: '#7f1d1d', fontWeight: 600 }}>
                      Quick Presets:
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {[
                        { label: 'Morning (09:00 – 13:00)', s: '09:00', e: '13:00' },
                        { label: 'Afternoon (14:00 – 17:00)', s: '14:00', e: '17:00' },
                        { label: 'Evening (17:00 – 20:00)', s: '17:00', e: '20:00' },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setBlockFormStartTime(preset.s);
                            setBlockFormEndTime(preset.e);
                          }}
                          style={{
                            background: '#ffffff',
                            border: '1px solid #fca5a5',
                            color: '#991b1b',
                            borderRadius: 5,
                            padding: '2px 8px',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Reason / Notes */}
              <div>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#334155',
                    display: 'block',
                    marginBottom: 6,
                  }}
                >
                  REASON FOR BLOCKING (OPTIONAL)
                </label>
                <input
                  type="text"
                  value={blockFormReason}
                  onChange={(e) => setBlockFormReason(e.target.value)}
                  placeholder="e.g. Annual Leave, Surgery / Operation, Medical Conference"
                  className="ui-input"
                  style={{ width: '100%', height: 38, fontSize: 13 }}
                />

                {/* Quick Reason Presets */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {REASON_PRESETS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setBlockFormReason(reason)}
                      style={{
                        background: blockFormReason === reason ? '#fee2e2' : '#f8fafc',
                        border:
                          blockFormReason === reason ? '1px solid #fca5a5' : '1px solid #e2e8f0',
                        color: blockFormReason === reason ? '#991b1b' : '#64748b',
                        borderRadius: 5,
                        padding: '2px 8px',
                        fontSize: 11,
                        cursor: 'pointer',
                        fontWeight: blockFormReason === reason ? 650 : 500,
                      }}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Information Notice */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '10px 14px',
                fontSize: 11.5,
                color: '#475569',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <Info
                size={15}
                style={{ color: 'var(--color-blue-600)', flexShrink: 0, marginTop: 1 }}
              />
              <div>
                <strong>Instant Appointment Integration:</strong> Any consultation appointment slots
                falling into this blocked date or time window will be excluded immediately from the
                scheduling drawer. Double bookings are strictly prevented.
              </div>
            </div>
          </div>

          <div className="ui-modal-foot doctor-modal-footer">
            <div className="doctor-modal-footer-hint">
              Fields marked with <span style={{ color: '#ef4444' }}>*</span> are required
            </div>
            <div className="doctor-modal-footer-actions">
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => setIsBlockModalOpen(false)}
                disabled={savingBlock}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBlock}
                style={{
                  background: '#dc2626',
                  border: 'none',
                  color: '#ffffff',
                  fontWeight: 600,
                  height: 38,
                  padding: '0 18px',
                  borderRadius: 8,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {savingBlock
                  ? 'Saving...'
                  : editingBlock
                    ? 'Update Blocked Date'
                    : 'Confirm & Block Date'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
