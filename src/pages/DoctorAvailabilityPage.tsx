import { App } from 'antd';
import {
  Ban,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  Clock,
  Copy,
  FileSpreadsheet,
  FileText,
  Info,
  Plus,
  RefreshCw,
  Settings,
  Stethoscope,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  type CreateAvailabilityPayload,
  type CreateBlockedDatePayload,
  doctorAvailabilityApi,
  type DoctorAvailabilitySlot,
  type DoctorBlockedDate,
} from '../api/doctorAvailabilityApi';
import { CARD_SCROLL } from '../components/ui/cardScrollLayout';
import { exportToCSV } from '../components/ui/CommonTable';
import { DataView } from '../components/ui/DataView';
import { WorkspaceHeader } from '../components/ui/DataViewWorkspace';
import { FormDrawerSection, FormDrawerTitle } from '../components/ui/FormDrawerParts';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { Modal } from '../components/ui/Modal';
import { headerButtonClass } from '../components/ui/PageHeader';
import { QuickSelect } from '../components/ui/QuickSelect';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { usePermission } from '../context/PermissionContext';
import { usePageRefresh } from '../hooks/usePageRefresh';
import { timeAgo, titleCase } from '../lib/format';
import api from '../utils/api';
import { findAvailabilityConflict } from '../utils/availabilityConflict';
import { getErrorMessage } from '../utils/errors';
import {
  AvailabilityNav,
  type AvailabilitySection,
  BLOCK_FACETS,
  BlockCard,
  blockColumns,
  blockDateLabel,
  type BranchOption,
  COMMON_SLOT_LENGTHS,
  type DoctorOption,
  reasonOf,
  SLOT_EXPORT_COLUMNS,
} from './availability/AvailabilityListParts';
import {
  BLOCK_STATUS_LABELS,
  type BlockStatus,
  blockStatusOf,
  type DayOfWeek,
  DAYS_OF_WEEK,
  uniqueBlocks,
  uniqueSlots,
  weekOrder,
} from './availability/availabilityStats';
import { WeeklySchedule } from './availability/WeeklySchedule';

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

const BLOCK_TIME_PRESETS = [
  { label: 'Morning (09:00 – 13:00)', start: '09:00', end: '13:00' },
  { label: 'Afternoon (14:00 – 17:00)', start: '14:00', end: '17:00' },
  { label: 'Evening (17:00 – 20:00)', start: '17:00', end: '20:00' },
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

  const [tabSwitched, setTabSwitched] = useState(false);

  // Availability slots for selected doctor
  const [slots, setSlots] = useState<DoctorAvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Blocked Dates state for selected doctor
  const [blockedDates, setBlockedDates] = useState<DoctorBlockedDate[]>([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);

  // Slot duration configuration on doctor profile
  const [selectedSlotDuration, setSelectedSlotDuration] = useState<number>(30);
  const [savingSlotDuration, setSavingSlotDuration] = useState(false);

  // Status filter of the blocked dates, also set from the summary card
  const [blockStatus, setBlockStatus] = useState<BlockStatus | ''>('');
  const [slotsSyncedAt, setSlotsSyncedAt] = useState<number | null>(null);
  const [blocksSyncedAt, setBlocksSyncedAt] = useState<number | null>(null);

  // Unsaved changes in the day editor, and the action waiting for the user to discard them
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const leave = (action: () => void) => {
    if (scheduleDirty) setPendingLeave(() => action);
    else action();
  };

  const [slotsFailed, setSlotsFailed] = useState(false);
  /** The doctor on screen: a late answer for another one is ignored. */
  const shownDoctor = useRef(selectedDoctorId);
  shownDoctor.current = selectedDoctorId;

  // Keeps "Last synced 2 minutes ago" honest without a refetch
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Drawer state for a new weekly slot
  const [isEditorOpen, setIsEditorOpen] = useState(false);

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

  // What the page opened with, for the loader below: it runs once, so choosing a doctor does not
  // load every doctor and branch again.
  const selectionForLoad = useRef({ searchParams, selectedDoctorId });

  // Load doctors and branches, once
  const fetchDoctorsAndBranches = useCallback(async () => {
    const { searchParams, selectedDoctorId } = selectionForLoad.current;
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
  }, []);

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
        if (docId !== shownDoctor.current) return;
        setSlots(data);
        setSlotsFailed(false);
        setSlotsSyncedAt(Date.now());
        setNow(Date.now());

        // Sync doctor's current slot duration from existing profile slots
        if (data.length > 0 && data[0]?.slot_length) {
          setSelectedSlotDuration(data[0].slot_length);
        }
      } catch (err: unknown) {
        if (docId !== shownDoctor.current) return;
        setSlotsFailed(true);
        message.error(getErrorMessage(err, "Failed to load doctor's availability"));
      } finally {
        if (docId === shownDoctor.current) setLoadingSlots(false);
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
        if (docId !== shownDoctor.current) return;
        setBlockedDates(data);
        setBlocksSyncedAt(Date.now());
      } catch (err: unknown) {
        if (docId !== shownDoctor.current) return;
        message.error(getErrorMessage(err, 'Failed to load doctor blocked dates'));
      } finally {
        if (docId === shownDoctor.current) setLoadingBlocked(false);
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
    if (docId === selectedDoctorId) return;
    // The previous doctor's hours must not stay on screen, where they could be edited.
    setSlots([]);
    setBlockedDates([]);
    setSlotsSyncedAt(null);
    setBlocksSyncedAt(null);
    setSlotsFailed(false);
    setSelectedSlotDuration(30);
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
  const defaultBranchId = currentDoctor?.branch_id || doctorBranches[0]?.id || '';

  // Open the drawer for a new weekly slot
  const handleOpenEditor = () => {
    if (!isCreatable) return;
    const targetDocId = selectedDoctorId || doctors[0]?.id || '';
    if (!targetDocId) {
      void message.warning('Please select a doctor profile to configure consultation hours.');
      return;
    }
    if (!selectedDoctorId) setSelectedDoctorId(targetDocId);
    setFormBranchId(defaultBranchId);
    setFormDay('MONDAY');
    setFormStartTime('09:00');
    setFormEndTime('17:00');
    setFormSlotLength(selectedSlotDuration || 30);
    setFormStatus('ACTIVE');
    setFormCopyDays([]);
    setIsEditorOpen(true);
  };

  // Save a new weekly slot in the doctor profile
  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreatable) return;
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

    // The server checks this again; here it stops the save before any day is written.
    const targetDays = [formDay, ...formCopyDays.filter((d) => d !== formDay)];
    for (const day of targetDays) {
      const conflict = findAvailabilityConflict(
        slots,
        {
          branch_id: formBranchId,
          day_of_week: day,
          start_time: formStartTime,
          end_time: formEndTime,
          status: formStatus,
        },
      );
      if (conflict) {
        message.error(conflict);
        return;
      }
    }

    const savedDays: DayOfWeek[] = [];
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

      for (const day of targetDays) {
        await doctorAvailabilityApi.create({ ...payload, day_of_week: day });
        savedDays.push(day);
      }
      message.success(
        targetDays.length > 1
          ? `Availability configured across ${targetDays.length} days in Doctor Profile!`
          : 'Availability added to Doctor Profile!',
      );

      setIsEditorOpen(false);
      void fetchDoctorAvailability(selectedDoctorId);
    } catch (err: unknown) {
      const reason = getErrorMessage(err, 'Failed to save availability');
      if (savedDays.length > 0) {
        message.error(`Saved ${savedDays.map(titleCase).join(', ')} only. ${reason}`);
        // Leave only the unsaved days in the form, so a retry does not repeat the saved ones.
        const [nextDay = formDay, ...rest] = targetDays.filter((d) => !savedDays.includes(d));
        setFormDay(nextDay);
        setFormCopyDays(rest);
      } else {
        message.error(reason);
      }
      void fetchDoctorAvailability(selectedDoctorId);
    } finally {
      setSavingSlot(false);
    }
  };

  // Update Slot Duration across Doctor Profile
  const handleSaveDoctorSlotDuration = async (duration: number) => {
    if (!isUpdatable || !selectedDoctorId) return;

    setSavingSlotDuration(true);
    try {
      const res = await doctorAvailabilityApi.updateDoctorSlotLength(selectedDoctorId, duration);
      setSelectedSlotDuration(duration);
      message.success(
        `Configured ${duration}-minute slot duration for ${currentDoctor?.name || 'doctor'} (${res.count} schedule${res.count === 1 ? '' : 's'} updated)!`,
      );
      // Every schedule of the doctor now has this length: shown without loading them again.
      setSlots((prev) => prev.map((slot) => ({ ...slot, slot_length: duration })));
      setSlotsSyncedAt(Date.now());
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

      let saved: DoctorBlockedDate | null;
      if (editingBlock) {
        saved = await doctorAvailabilityApi.updateBlockedDate(
          selectedDoctorId,
          editingBlock.id,
          payload,
        );
        message.success('Blocked date updated successfully! Appointment slots updated.');
      } else {
        saved = await doctorAvailabilityApi.createBlockedDate(selectedDoctorId, payload);
        message.success('Date and time blocked successfully! Appointment slots updated.');
        setBlockStatus('');
        // Hours still being edited stay on screen.
        if (!scheduleDirty) setActiveMainSection('blocked');
      }

      setIsBlockModalOpen(false);
      // The answer is the blocked date as the list has it: put in place, nothing loads again
      // (the weekly hours do not change with a blocked date).
      if (saved?.id) {
        const row = { ...saved, blocked_date: saved.blocked_date.split('T')[0] ?? saved.blocked_date };
        setBlockedDates((prev) =>
          prev.some((item) => item.id === row.id)
            ? prev.map((item) => (item.id === row.id ? row : item))
            : [...prev, row],
        );
        setBlocksSyncedAt(Date.now());
      } else {
        await fetchBlockedDates(selectedDoctorId);
      }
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
  const refreshAll = useCallback(async () => {
    if (!selectedDoctorId) return;
    await Promise.all([
      fetchDoctorAvailability(selectedDoctorId),
      fetchBlockedDates(selectedDoctorId),
    ]);
  }, [selectedDoctorId, fetchDoctorAvailability, fetchBlockedDates]);
  const { refreshing, refresh: refreshPage } = usePageRefresh(refreshAll);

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
  const loadingSchedule = slotsSyncedAt === null && !slotsFailed && (loadingDoctors || loadingSlots);
  const countBlocks = (status: BlockStatus) =>
    blocks.filter((b) => blockStatusOf(b) === status).length;

  const handleExportSlots = () => {
    if (weekSlots.length === 0) {
      void message.info('There are no consultation hours to export.');
      return;
    }
    exportToCSV('sessions', weekSlots, SLOT_EXPORT_COLUMNS);
    void message.success(
      `Exported ${weekSlots.length} ${weekSlots.length === 1 ? 'session' : 'sessions'} to CSV`,
    );
  };

  const blockSelect = {
    label: 'Blocked date status',
    allLabel: 'Past and upcoming',
    labels: BLOCK_STATUS_LABELS,
    value: blockStatus,
    onChange: setBlockStatus,
  };

  const nav = (
    <AvailabilityNav
      active={activeMainSection}
      onChange={(section) => {
        if (section === activeMainSection) return;
        leave(() => {
          setTabSwitched(true);
          setActiveMainSection(section);
        });
      }}
      counts={{ schedule: weekSlots.length, blocked: blocks.length }}
      doctors={doctors}
      loading={loadingDoctors}
      doctorId={selectedDoctorId}
      onDoctorChange={(id) => leave(() => handleSelectDoctor(id))}
      keepFocus={tabSwitched}
    />
  );

  return (
    <>
      {onSchedule ? (
        <div
          key="schedule"
          className={`ui-page ui-page--workspace ui-theme-teal availability-page ${CARD_SCROLL.page} ui-busy-host${refreshing ? ' is-busy' : ''}`}
          aria-busy={refreshing}
        >
          <HeartbeatLoader active={refreshing} label="Refreshing consultation hours…" />
          <WorkspaceHeader
            plainTitle
            title={TITLE}
            subtitle={SUBTITLE}
            icon={CalendarClock}
            count={slotsSyncedAt === null ? null : weekSlots.length}
            syncedLabel={
              slotsSyncedAt !== null
                ? `Last synced ${timeAgo(new Date(slotsSyncedAt).toISOString(), now)}`
                : loadingSchedule
                  ? 'Syncing…'
                  : ''
            }
            actions={
              <>
                <button
                  type="button"
                  className={headerButtonClass.icon}
                  onClick={() => {
                    void refreshPage();
                  }}
                  disabled={refreshing}
                  aria-busy={refreshing}
                  aria-label="Refresh"
                  title="Refresh"
                >
                  <RefreshCw
                    size={13}
                    className={loadingSlots || refreshing ? 'animate-spin' : ''}
                    aria-hidden="true"
                  />
                </button>
                {isCreatable && (
                  <button
                    type="button"
                    className={headerButtonClass.secondary}
                    onClick={() => handleOpenBlockModal(null)}
                    disabled={!selectedDoctorId && doctors.length === 0}
                    aria-label="Block Date / Time"
                    title="Block a date or time range"
                  >
                    <CalendarX size={13} aria-hidden="true" />
                    <span>Block Date</span>
                  </button>
                )}
                <button
                  type="button"
                  className={headerButtonClass.secondary}
                  onClick={handleExportSlots}
                >
                  <FileSpreadsheet size={13} className="text-slate-500" aria-hidden="true" />
                  <span>Export</span>
                </button>
              </>
            }
            primaryAction={
              isCreatable ? (
                <button
                  type="button"
                  className={headerButtonClass.primary}
                  onClick={handleOpenEditor}
                >
                  <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                  <span>Add Availability Slot</span>
                </button>
              ) : undefined
            }
          />
          {nav}
          {slotsFailed && slotsSyncedAt === null ? (
            <div className="availability-empty" role="alert">
              <p>The consultation hours could not be loaded.</p>
              <button
                type="button"
                className="availability-btn"
                onClick={() => {
                  void refreshAll();
                }}
              >
                Try again
              </button>
            </div>
          ) : !selectedDoctorId && !loadingDoctors ? (
            <div className="availability-empty">
              <p>
                {doctors.length
                  ? 'Select a doctor to see their consultation hours.'
                  : 'No doctors yet. Add a doctor first to set consultation hours.'}
              </p>
            </div>
          ) : (
            <WeeklySchedule
              key={selectedDoctorId}
              doctorId={selectedDoctorId}
              slots={weekSlots}
              allSlots={slots}
              branches={doctorBranches}
              defaultBranchId={defaultBranchId}
              defaultSlotLength={selectedSlotDuration}
              blocked={{ today: countBlocks('TODAY'), upcoming: countBlocks('UPCOMING') }}
              loading={loadingSchedule || slotsSyncedAt === null}
              canCreate={isCreatable}
              canUpdate={isUpdatable}
              canDelete={isDeletable}
              refresh={() => fetchDoctorAvailability(selectedDoctorId)}
              leave={leave}
              onDirtyChange={setScheduleDirty}
              onShowBlocks={() => {
                setBlockStatus('UPCOMING');
                setActiveMainSection('blocked');
              }}
              onApplyLength={(minutes) => {
                void handleSaveDoctorSlotDuration(minutes);
              }}
              applyingLength={savingSlotDuration}
            />
          )}
        </div>
      ) : (
        <DataView<DoctorBlockedDate>
          key="blocked"
          moduleSlug="AVAILABILITY"
          layout="workspace"
          accent="teal"
          plainTitle
          title={TITLE}
          subtitle={SUBTITLE}
          icon={CalendarClock}
          summary={
            <>
              {nav}
              <QuickSelect placement="phone" {...blockSelect} />
            </>
          }
          canCreate={isCreatable}
          canUpdate={isUpdatable}
          canDelete={isDeletable}
          enableDesktopCardView
          desktopViewModePlacement="header"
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
          onDelete={async (b) => {
            await doctorAvailabilityApi.deleteBlockedDate(selectedDoctorId, b.id);
            // Taken out here, so the list need not load again (nor the weekly hours).
            setBlockedDates((prev) => prev.filter((item) => item.id !== b.id));
            return { listUpdated: true };
          }}
          deleteWarning="The doctor becomes bookable again on this date, following the weekly hours."
          createLabel="Block Date / Time"
          onCreate={() => handleOpenBlockModal(null)}
          renderMobileCard={(b, helpers) => <BlockCard key={b.id} block={b} {...helpers} />}
          emptyTitle="No blocked dates"
          emptyHint={`${currentDoctor?.name ?? 'The doctor'} is bookable on every day of the weekly hours.`}
        />
      )}

      <Modal
        open={pendingLeave !== null}
        onClose={() => setPendingLeave(null)}
        title="Discard unsaved changes?"
        size="sm"
      >
        <div className="ui-modal-body" style={{ color: 'var(--ui-text-2)', fontSize: 13.5 }}>
          The changes to these consultation hours have not been saved.
        </div>
        <div className="ui-modal-foot">
          <button type="button" className="ui-btn" onClick={() => setPendingLeave(null)}>
            Keep editing
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-danger"
            onClick={() => {
              pendingLeave?.();
              setPendingLeave(null);
            }}
          >
            Discard
          </button>
        </div>
      </Modal>

      {/* New availability slot drawer (matching DoctorModal) */}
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
              <CalendarClock size={18} />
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
                Add Availability Slot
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
                  Schedule Status &amp; Replication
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

      {/* Block Date & Time Slots */}
      <Modal
        open={isBlockModalOpen}
        onClose={() => setIsBlockModalOpen(false)}
        size="lg"
        variant="drawer"
        className="ui-form-drawer is-danger"
        title={
          <FormDrawerTitle
            icon={<CalendarX size={19} />}
            title={editingBlock ? 'Edit Blocked Date / Time' : 'Block Date & Time Slots'}
            subtitle="Prevent appointments during doctor leave, surgeries, or unavailable hours"
          />
        }
      >
        <form onSubmit={handleSaveBlockedDate} className="ui-modal-form" noValidate>
          <div className="ui-modal-body">
            <FormDrawerSection icon={<Stethoscope size={13} />} title="Doctor">
              <div>
                <div className="text-[13px] font-semibold text-slate-900">
                  {currentDoctor?.name || 'Selected Doctor'}
                </div>
                <div className="text-xs text-slate-500">
                  {[currentDoctor?.specialization, currentDoctor?.hospital_name]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </FormDrawerSection>

            <FormDrawerSection icon={<CalendarX size={13} />} title="Date & Hours to Block">
              <div>
                <label className="ui-form-label" htmlFor="block-date">
                  Date to Block
                  <span className="ui-form-required">*</span>
                </label>
                <input
                  id="block-date"
                  type="date"
                  value={blockFormDate}
                  onChange={(e) => setBlockFormDate(e.target.value)}
                  required
                  className="ui-input"
                />
              </div>

              <div>
                <div className="ui-form-label" id="block-scope">
                  Block Type / Scope
                  <span className="ui-form-required">*</span>
                </div>
                <div className="ui-form-grid" role="radiogroup" aria-labelledby="block-scope">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={blockFormMode === 'all_day'}
                    className="ui-form-choice"
                    onClick={() => setBlockFormMode('all_day')}
                  >
                    <strong>
                      <Ban size={15} aria-hidden="true" />
                      Entire Day
                    </strong>
                    Block all consultation hours for this full date
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={blockFormMode === 'time_range'}
                    className="ui-form-choice"
                    onClick={() => setBlockFormMode('time_range')}
                  >
                    <strong>
                      <Clock size={15} aria-hidden="true" />
                      Time Range
                    </strong>
                    Block specific hours (e.g. 10:00 AM – 01:00 PM)
                  </button>
                </div>
              </div>

              {blockFormMode === 'time_range' && (
                <div className="ui-form-subpanel">
                  <div className="ui-form-grid is-pair">
                    <div>
                      <label className="ui-form-label" htmlFor="block-start">
                        Start Time
                        <span className="ui-form-required">*</span>
                      </label>
                      <input
                        id="block-start"
                        type="time"
                        value={blockFormStartTime}
                        onChange={(e) => setBlockFormStartTime(e.target.value)}
                        required
                        className="ui-input"
                      />
                    </div>
                    <div>
                      <label className="ui-form-label" htmlFor="block-end">
                        End Time
                        <span className="ui-form-required">*</span>
                      </label>
                      <input
                        id="block-end"
                        type="time"
                        value={blockFormEndTime}
                        onChange={(e) => setBlockFormEndTime(e.target.value)}
                        required
                        className="ui-input"
                      />
                    </div>
                  </div>
                  <div className="ui-form-chips">
                    {BLOCK_TIME_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className={`ui-form-chip${
                          blockFormStartTime === preset.start && blockFormEndTime === preset.end
                            ? ' is-on'
                            : ''
                        }`}
                        onClick={() => {
                          setBlockFormStartTime(preset.start);
                          setBlockFormEndTime(preset.end);
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </FormDrawerSection>

            <FormDrawerSection icon={<FileText size={13} />} title="Reason">
              <div>
                <label className="ui-form-label" htmlFor="block-reason">
                  Reason for Blocking (Optional)
                </label>
                <input
                  id="block-reason"
                  type="text"
                  value={blockFormReason}
                  onChange={(e) => setBlockFormReason(e.target.value)}
                  placeholder="e.g. Annual Leave, Surgery / Operation, Medical Conference"
                  className="ui-input"
                />
                <div className="ui-form-chips">
                  {REASON_PRESETS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      className={`ui-form-chip${blockFormReason === reason ? ' is-on' : ''}`}
                      onClick={() => setBlockFormReason(reason)}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>
            </FormDrawerSection>

            <div className="ui-form-note">
              <Info size={15} className="mt-px shrink-0 text-blue-600" aria-hidden="true" />
              <div>
                <strong>Instant Appointment Integration:</strong> Any consultation appointment slots
                falling into this blocked date or time window will be excluded immediately from the
                scheduling drawer. Double bookings are strictly prevented.
              </div>
            </div>
          </div>

          <div className="ui-modal-foot">
            <div className="ui-form-foot-note">
              Fields marked with <span className="text-red-500">*</span> are required
            </div>
            <div className="ui-form-foot-actions">
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => setIsBlockModalOpen(false)}
                disabled={savingBlock}
              >
                Cancel
              </button>
              <button type="submit" className="ui-btn ui-btn-primary" disabled={savingBlock}>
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
