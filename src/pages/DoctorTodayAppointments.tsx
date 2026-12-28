import { App, type MenuProps } from 'antd';
import { CalendarClock, FileSpreadsheet, Plus, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';

import CancelAppointmentModal from '../components/CancelAppointmentModal';
import { DayPicker } from '../components/DoctorScheduleParts';
import RescheduleAppointmentModal from '../components/RescheduleAppointmentModal';
import ScheduleAppointmentModal from '../components/ScheduleAppointmentModal';
import { CARD_SCROLL } from '../components/ui/cardScrollLayout';
import { exportToCSV } from '../components/ui/CommonTable';
import { WorkspaceHeader } from '../components/ui/DataViewWorkspace';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { headerButtonClass } from '../components/ui/PageHeader';
import { usePermission } from '../context/PermissionContext';
import {
  type Prescription,
  prescriptionsApi,
} from '../features/prescriptions/api/prescriptionsApi';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import ViewPrescriptionModal from '../features/prescriptions/components/ViewPrescriptionModal';
import { useDoctorSchedules } from '../hooks/useDoctorSchedules';
import { usePageRefresh } from '../hooks/usePageRefresh';
import { splitPatientName } from '../lib/appointmentPatient';
import { timeAgo } from '../lib/format';
import { VISIT_STAGE_LABELS, type VisitStage, visitStage } from '../lib/schedule';
import { useIsBelow } from '../shared/layout/breakpoints';
import type { Appointment } from '../types/appointment';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { type NoteState, type VisitAction, VisitDetail } from './schedule/VisitDetail';
import { VisitList } from './schedule/VisitList';
import { firstVisit, matchesSearch, type ScheduleVisit, visitsOf } from './schedule/visits';

const dateKey = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

const dayFrom = (key: string, deltaDays = 0) => {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, d + deltaDays);
};

const formatDisplayDate = (key: string) =>
  dayFrom(key).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

const EXPORT_COLUMNS: { header: string; key: (v: ScheduleVisit) => unknown }[] = [
  { header: 'Doctor', key: (v) => v.doctorName },
  { header: 'Department', key: (v) => v.doctorSpecialty },
  { header: 'Branch', key: (v) => v.branchName },
  { header: 'Date', key: (v) => v.date },
  { header: 'Time', key: (v) => v.time },
  { header: 'Token', key: (v) => v.tokenNumber },
  { header: 'Patient Name', key: (v) => splitPatientName(v.patientName).name },
  { header: 'Patient Code', key: (v) => splitPatientName(v.patientName).code },
  { header: 'Mobile Number', key: (v) => v.patientPhone },
  { header: 'Email', key: (v) => v.patientEmail },
  { header: 'Purpose', key: (v) => v.purpose },
  { header: 'Status', key: (v) => VISIT_STAGE_LABELS[visitStage(v)] },
  { header: 'Staff Note', key: (v) => v.staffNote },
];

const DONE: Record<VisitAction, string> = {
  check_in: 'is checked in.',
  start_consultation: 'is now in consultation.',
  undo: 'was set back one step.',
};

interface NoteDraft {
  text: string;
  /** What the server has since the last save; until then it is the appointment's own note. */
  stored?: string | undefined;
  state: NoteState;
}

export default function DoctorTodayAppointments() {
  const { message, modal } = App.useApp();
  const [todayStr] = useState(() => dateKey(new Date()));
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const schedules = useDoctorSchedules(selectedDate);
  const { doctors, syncedAt } = schedules;
  // Narrow screens show the list or one appointment, not both.
  const isStacked = useIsBelow('lg');
  const isBelow2xl = useIsBelow('2xl');

  const [search, setSearch] = useState('');
  const [stage, setStage] = useState<VisitStage | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  /** The appointment an action is being saved for. */
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Typed notes by appointment, kept when another one is opened. */
  const [notes, setNotes] = useState<Record<string, NoteDraft>>({});

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [prescribing, setPrescribing] = useState<Appointment | null>(null);
  const [viewingRx, setViewingRx] = useState<Prescription | null>(null);

  const { canCreate, canView, canUpdate, canDelete } = usePermission();
  const allowed = (can: typeof canCreate) =>
    can('APPOINTMENTS', ['TODAYS_SCHEDULE']) || can('TODAYS_SCHEDULE', ['APPOINTMENTS']);
  const isCreatable = allowed(canCreate);

  const visits = useMemo(() => visitsOf(doctors), [doctors]);
  const query = search.trim();
  const shown = visits.filter(
    (v) => (!stage || visitStage(v) === stage) && (!query || matchesSearch(v, query)),
  );
  const selected =
    visits.find((v) => v.id === chosenId) ??
    (isStacked ? undefined : firstVisit(shown, syncedAt ?? 0));
  // Only before the first answer; a refresh keeps the day on screen.
  const isFirstLoad = syncedAt === null && !schedules.error;

  const changeDate = (date: string) => {
    setSelectedDate(date);
    setChosenId(null);
    setStage(null);
  };

  const act = async (v: ScheduleVisit, request: () => Promise<unknown>, done: string) => {
    if (busyId) return;
    setBusyId(v.id);
    // Keeps it open when its new status no longer fits the filter.
    setChosenId(v.id);
    try {
      await request();
      void message.success(`${splitPatientName(v.patientName).name} ${done}`);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'The appointment could not be updated.'));
    }
    // Also after a refusal: someone else may have moved it on.
    await schedules.refresh();
    setBusyId(null);
  };

  const complete = (v: ScheduleVisit) => {
    modal.confirm({
      title: 'Complete this visit?',
      content: `${splitPatientName(v.patientName).name} will be notified that the consultation is completed. This cannot be undone here.`,
      okText: 'Complete visit',
      okButtonProps: { style: { background: '#0f766e' } },
      onOk: () =>
        act(v, () => api.patch(`appointments/${v.id}/complete`, {}), 'has completed the visit.'),
    });
  };

  const saveNote = async (v: ScheduleVisit) => {
    const draft = notes[v.id];
    const text = draft?.text.trim();
    if (text === undefined || text === (draft?.stored ?? v.staffNote ?? '')) return;
    const settle = (state: NoteState, stored = draft?.stored) =>
      setNotes((prev) => {
        const now = prev[v.id] ?? { text, state };
        // Typed on while saving: that text is still unsaved.
        return {
          ...prev,
          [v.id]: { ...now, stored, state: now.text.trim() === text ? state : null },
        };
      });
    settle('saving');
    try {
      await api.put(`appointments/${v.id}/staff-note`, { note: text });
      settle('saved', text);
    } catch (err: unknown) {
      settle('failed');
      void message.error(getErrorMessage(err, 'The note could not be saved.'));
    }
  };

  const viewPrescription = async (v: ScheduleVisit) => {
    const hideLoading = message.loading(`Fetching prescription for ${v.patientName}...`, 0);
    try {
      let list = await prescriptionsApi.getByAppointment(v.id);
      if (!list?.length && v.patientId) list = await prescriptionsApi.getByPatient(v.patientId);
      if (list?.[0]) setViewingRx(list[0]);
      else void message.info(`No prescription created yet for ${v.patientName}.`);
    } catch {
      void message.error('Failed to load prescription.');
    } finally {
      hideLoading();
    }
  };

  const prescriptionItems = (v: ScheduleVisit): NonNullable<MenuProps['items']> => [
    ...(canView('PRESCRIPTIONS')
      ? [
          {
            key: 'view',
            label: 'View prescription',
            onClick: () => {
              void viewPrescription(v);
            },
          },
        ]
      : []),
    ...(canCreate('PRESCRIPTIONS')
      ? [{ key: 'create', label: 'Create prescription', onClick: () => setPrescribing(v) }]
      : []),
  ];

  const refresh = () => {
    void schedules.refresh();
  };
  const { refreshing, refresh: refreshPage } = usePageRefresh(schedules.refresh);

  return (
    <>
      <div
        className={`ui-page ui-page--workspace ui-theme-teal ${CARD_SCROLL.page} ui-busy-host${refreshing ? ' is-busy' : ''}`}
        aria-busy={refreshing}
      >
        <HeartbeatLoader active={refreshing} label="Refreshing today's schedule…" />
        <WorkspaceHeader
          title="Today's Schedule"
          subtitle="The day's appointments, check-ins and consultations."
          icon={CalendarClock}
          tag={formatDisplayDate(selectedDate)}
          count={syncedAt === null ? null : visits.length}
          syncedLabel={
            schedules.loading
              ? 'Syncing…'
              : syncedAt === null
                ? ''
                : `Last synced ${timeAgo(new Date(syncedAt).toISOString())}`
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
                  className={schedules.loading || refreshing ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
              </button>
              <DayPicker
                date={selectedDate}
                isToday={selectedDate === todayStr}
                onShift={(days) => changeDate(dateKey(dayFrom(selectedDate, days)))}
                onToday={() => changeDate(todayStr)}
                onChange={changeDate}
              />
              <button
                type="button"
                className={headerButtonClass.secondary}
                onClick={() => exportToCSV(`schedule-${selectedDate}`, shown, EXPORT_COLUMNS)}
                disabled={shown.length === 0}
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
                onClick={() => setIsBookingOpen(true)}
              >
                <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                <span>{isBelow2xl ? 'Schedule' : 'Schedule Appointment'}</span>
              </button>
            ) : undefined
          }
        />

        {schedules.error && (
          <div className="ui-alert" role="alert">
            <span>{schedules.error}</span>
            <button type="button" className="ui-btn ml-auto" onClick={refresh}>
              Try again
            </button>
          </div>
        )}

        {(syncedAt !== null || !schedules.error) && (
          <div className="schedule-body">
            {!(isStacked && selected) && (
              <VisitList
                visits={visits}
                shown={shown}
                search={search}
                stage={stage}
                selectedId={selected?.id ?? null}
                loading={isFirstLoad}
                emptyTitle={`No appointments on ${formatDisplayDate(selectedDate)}`}
                onSearch={setSearch}
                onStage={setStage}
                onSelect={setChosenId}
              />
            )}
            {selected && (
              <VisitDetail
                key={selected.id}
                visit={selected}
                isVisitDay={selectedDate === todayStr}
                isUpcomingDay={selectedDate > todayStr}
                canUpdate={allowed(canUpdate)}
                canCancel={allowed(canDelete)}
                canOpenRecord={canView('PATIENTS')}
                busy={busyId !== null}
                note={notes[selected.id]?.text ?? selected.staffNote ?? ''}
                noteState={notes[selected.id]?.state ?? null}
                prescriptionItems={prescriptionItems(selected)}
                onBack={isStacked ? () => setChosenId(null) : undefined}
                onAction={(action) => {
                  void act(
                    selected,
                    () => api.post(`appointments/${selected.id}/visit-step`, { action }),
                    DONE[action],
                  );
                }}
                onComplete={() => complete(selected)}
                onReschedule={() => setRescheduling(selected)}
                onCancel={() => setCancelling(selected)}
                onNoteChange={(text) => {
                  setChosenId(selected.id);
                  setNotes((prev) => ({
                    ...prev,
                    [selected.id]: { ...prev[selected.id], text, state: null },
                  }));
                }}
                onNoteLeave={() => {
                  void saveNote(selected);
                }}
              />
            )}
          </div>
        )}
      </div>

      <ScheduleAppointmentModal
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
        onSuccess={refresh}
      />
      <RescheduleAppointmentModal
        isOpen={Boolean(rescheduling)}
        appointment={rescheduling}
        onClose={() => setRescheduling(null)}
        onSuccess={refresh}
      />
      <CancelAppointmentModal
        isOpen={Boolean(cancelling)}
        appointment={cancelling}
        onClose={() => setCancelling(null)}
        onSuccess={refresh}
      />

      {prescribing && (
        <CreatePrescriptionModal
          open
          appointmentId={prescribing.id}
          appointmentToken={prescribing.tokenNumber}
          appointmentDoctorId={prescribing.doctorId}
          preselectedPatient={{
            id: prescribing.patientId,
            name: prescribing.patientName,
            phone: prescribing.patientPhone,
          }}
          onClose={() => setPrescribing(null)}
          onSuccess={(created) => {
            setPrescribing(null);
            refresh();
            if (created) setViewingRx(created);
          }}
        />
      )}
      <ViewPrescriptionModal
        prescription={viewingRx}
        open={Boolean(viewingRx)}
        onClose={() => setViewingRx(null)}
      />
    </>
  );
}
