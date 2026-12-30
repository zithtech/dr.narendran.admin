import { App } from 'antd';
import {
  ArrowRightLeft,
  Ban,
  ClipboardList,
  Eye,
  LogOut,
  Pencil,
  Undo2,
  UserPlus,
} from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { NetworkNameCell } from '../../../components/NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import {
  type Column,
  DataView,
  type DataViewTab,
  type Facet,
} from '../../../components/ui/DataView';
import { ActivityCell, Badge } from '../../../components/ui/primitives';
import { StatStrip } from '../../../components/ui/StatStrip';
import { usePermission } from '../../../context/PermissionContext';
import { useResource } from '../../../hooks/useResource';
import { filled, formatExportDate, monthKey, monthLabel, timeAgo } from '../../../lib/format';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import { AdmissionLocationBar, inBranch, useAdmissionLocation } from '../admissionLocation';
import BedBookingModal from '../components/BedBookingModal';
import { type BookingAction, BookingActionDrawer } from '../components/BookingParts';
import { BookingDrawer, stayLength } from '../components/WardDrawers';
import { CardActions, RowAction } from '../components/WardUi';
import { showSaved } from '../savedRows';
import {
  ADMISSION_TYPES,
  type Bed,
  type BedBooking,
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  BOOKING_STATUSES,
  type BookingStatus,
  formatDateTime,
  inBed,
  placeLabel,
  wardLabel,
} from '../types';
import { bookingStats } from '../wardStats';

/** The admission queues, as in Bahmni's in-patient lists. */
const QUEUES: { id: string; label: string; statuses: BookingStatus[] }[] = [
  { id: 'to-admit', label: 'To Admit', statuses: ['Requested'] },
  { id: 'admitted', label: 'Admitted', statuses: ['Active'] },
  { id: 'to-discharge', label: 'To Discharge', statuses: ['DischargeRequested'] },
  { id: 'history', label: 'History', statuses: ['Discharged', 'Cancelled'] },
];

const FACETS: Facet<BedBooking>[] = [
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    value: (b) => b.branch_name,
  },
  {
    id: 'ward',
    label: 'Ward',
    allLabel: 'All wards',
    quick: true,
    value: (b) => (b.ward_name ? `${wardLabel(b)} (${b.branch_name})` : 'No ward'),
  },
  {
    id: 'admission_type',
    label: 'Admission type',
    allLabel: 'All types',
    quick: true,
    value: (b) => b.admission_type ?? 'Not set',
    order: [...ADMISSION_TYPES, 'Not set'],
  },
  {
    id: 'doctor',
    label: 'Attending doctor',
    allLabel: 'All doctors',
    value: (b) => b.attending_doctor_name ?? 'Not set',
  },
  {
    id: 'department',
    label: 'Department',
    allLabel: 'All departments',
    value: (b) => filled(b.department) ?? 'Not set',
  },
  {
    id: 'booking_status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (b) => BOOKING_STATUS_LABEL[b.booking_status],
    order: BOOKING_STATUSES.map((s) => BOOKING_STATUS_LABEL[s]),
  },
  {
    id: 'admitted',
    label: 'Admission month',
    allLabel: 'All months',
    value: (b) => monthKey(b.admission_date),
    optionLabel: monthLabel,
    sortBy: 'value-desc',
  },
];

const COLUMN_GROUPS = [
  { id: 'patient', label: 'Patient', description: 'Who is admitted.' },
  { id: 'allocation', label: 'Location', description: 'Ward, room and bed.' },
  { id: 'stay', label: 'Admission & status', description: 'Admission, care team and discharge.' },
];

const StatusBadge = ({ status }: { status: BookingStatus }) => (
  <Badge tone={BOOKING_STATUS_TONE[status]}>{BOOKING_STATUS_LABEL[status]}</Badge>
);

/** "3 days so far", "stayed 2 days", "waiting since …". */
function stayNote(b: BedBooking): string {
  if (b.booking_status === 'Cancelled') return 'Cancelled';
  if (b.booking_status === 'Requested') return `Waiting ${stayLength(b.created_at, Date.now())}`;
  if (inBed(b)) return `${stayLength(b.admission_date, Date.now())} so far`;
  return b.discharge_date
    ? `Stayed ${stayLength(b.admission_date, new Date(b.discharge_date).getTime())}`
    : '—';
}

function lastActivity(b: BedBooking) {
  if (b.booking_status === 'Discharged' && b.discharge_date) {
    return { label: 'Discharged', when: timeAgo(b.discharge_date) };
  }
  if (b.booking_status === 'Cancelled') {
    return { label: 'Cancelled', when: timeAgo(b.cancelled_at ?? b.updated_at) };
  }
  if (b.booking_status === 'DischargeRequested' && b.discharge_requested_at) {
    return { label: 'Discharge requested', when: timeAgo(b.discharge_requested_at) };
  }
  if (b.updated_at && b.updated_at !== b.created_at) {
    return { label: 'Admission updated', when: timeAgo(b.updated_at) };
  }
  return {
    label: b.booking_status === 'Requested' ? 'Added to To Admit' : 'Admitted',
    when: timeAgo(b.created_at),
  };
}

export default function BedBookingsPage() {
  const location = useAdmissionLocation();
  const resource = useResource<BedBooking>(inBranch('bed-bookings', location), 'admissions');
  const availableBeds = useResource<Bed>(
    inBranch('beds?bookable=true', location),
    'available beds',
  );
  const { message, modal } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const [queue, setQueue] = useState('admitted');
  const [editing, setEditing] = useState<{ booking: BedBooking | null } | null>(null);
  const [acting, setActing] = useState<{ action: BookingAction; booking: BedBooking } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  // The drawer shows the admission as last loaded, so it follows each change.
  const viewing = resource.items.find((b) => b.id === viewingId) ?? null;
  const stats = useMemo(
    () =>
      bookingStats(
        resource.items,
        availableBeds.syncedAt ? availableBeds.items.length : null,
        new Date(resource.syncedAt ?? 0),
      ),
    [resource.items, resource.syncedAt, availableBeds.items, availableBeds.syncedAt],
  );
  const tabs: DataViewTab[] = [
    ...QUEUES.map((q) => ({
      id: q.id,
      label: q.label,
      count: resource.items.filter((b) => q.statuses.includes(b.booking_status)).length,
    })),
    // 'Clear filters' in the list goes back to this tab.
    { id: 'ALL', label: 'All', count: resource.items.length },
  ];

  const refresh = () => Promise.all([resource.refresh(), availableBeds.refresh()]);
  /**
   * After a save the server sends the admission back as the list shows it, so that row is put
   * in place of the old one instead of loading the whole list again. The free beds (only
   * counted in the stats) load again only when the admission took, left or changed its bed.
   */
  const done = (text: string, saved?: BedBooking) => {
    void message.success(text);
    setEditing(null);
    setActing(null);
    if (!saved?.id) {
      void refresh();
      return;
    }
    const before = resource.items.find((b) => b.id === saved.id);
    const bedChanged = before
      ? before.bed_id !== saved.bed_id || inBed(before) !== inBed(saved)
      : Boolean(saved.bed_id) && inBed(saved);
    showSaved(resource, saved, location);
    if (bedChanged) void availableBeds.refresh();
  };

  const mayUpdate = canUpdate('BED_BOOKINGS');
  const mayCancel = canDelete('BED_BOOKINGS');
  const open = (b: BedBooking) => b.booking_status === 'Requested' || inBed(b);
  const act = (action: BookingAction, booking: BedBooking) => setActing({ action, booking });

  const withdraw = (b: BedBooking) => {
    modal.confirm({
      title: `Keep ${b.patient_name} admitted?`,
      content: 'The discharge request is withdrawn and the patient moves back to Admitted.',
      okText: 'Withdraw Request',
      cancelText: 'Keep Request',
      onOk: async () => {
        try {
          const res = await api.delete<BedBooking>(`bed-bookings/${b.id}/discharge-request`);
          done('Discharge request withdrawn', res.data);
        } catch (err: unknown) {
          void message.error(getErrorMessage(err, 'Failed to withdraw the discharge request.'));
        }
      },
    });
  };

  /** The next steps allowed for an admission, as [icon, label, run, tone]. */
  function stepsOf(b: BedBooking) {
    const steps: {
      key: string;
      icon: typeof Eye;
      title: string;
      label: string;
      tone: 'blue' | 'green' | 'red';
      run: () => void;
    }[] = [];
    const who = b.patient_name;
    if (b.booking_status === 'Requested') {
      if (mayUpdate) {
        steps.push({
          key: 'admit',
          icon: UserPlus,
          title: 'Admit',
          label: `Admit ${who}`,
          tone: 'green',
          run: () => act('admit', b),
        });
      }
      if (mayCancel) {
        steps.push({
          key: 'cancel',
          icon: Ban,
          title: 'Cancel',
          label: `Cancel admission request of ${who}`,
          tone: 'red',
          run: () => act('cancel', b),
        });
      }
    }
    if (inBed(b) && mayUpdate) {
      steps.push({
        key: 'transfer',
        icon: ArrowRightLeft,
        title: 'Transfer',
        label: `Transfer ${who}`,
        tone: 'blue',
        run: () => act('transfer', b),
      });
      if (b.booking_status === 'Active') {
        steps.push({
          key: 'request',
          icon: ClipboardList,
          title: 'Request discharge',
          label: `Request discharge of ${who}`,
          tone: 'blue',
          run: () => act('discharge-request', b),
        });
      } else {
        steps.push({
          key: 'withdraw',
          icon: Undo2,
          title: 'Withdraw discharge request',
          label: `Withdraw discharge request of ${who}`,
          tone: 'blue',
          run: () => withdraw(b),
        });
        steps.push({
          key: 'discharge',
          icon: LogOut,
          title: 'Discharge',
          label: `Discharge ${who}`,
          tone: 'green',
          run: () => act('discharge', b),
        });
      }
    }
    return steps;
  }

  const rowSteps = (b: BedBooking) =>
    stepsOf(b).map((s) => (
      <RowAction
        key={s.key}
        label={s.label}
        title={s.title}
        icon={s.icon}
        tone={s.tone}
        onClick={s.run}
      />
    ));

  const drawerActions = (b: BedBooking): ReactNode => (
    <>
      {inBed(b) && mayCancel && (
        <button
          type="button"
          className="ui-btn ui-btn-subtle"
          onClick={() => act('cancel-admission', b)}
        >
          <Ban size={13} aria-hidden="true" /> Cancel admission
        </button>
      )}
      {open(b) && mayUpdate && (
        <button
          type="button"
          className="ui-btn ui-btn-neutral"
          onClick={() => {
            setEditing({ booking: b });
            setViewingId(null);
          }}
        >
          <Pencil size={13} aria-hidden="true" /> Edit
        </button>
      )}
      {stepsOf(b).map((s, i, all) => (
        <button
          key={s.key}
          type="button"
          className={i === all.length - 1 ? 'ui-btn ui-btn-primary' : 'ui-btn ui-btn-neutral'}
          onClick={s.run}
        >
          <s.icon size={13} aria-hidden="true" /> {s.title}
        </button>
      ))}
    </>
  );

  const columns: Column<BedBooking>[] = [
    {
      id: 'admission_number',
      header: 'Admission No.',
      hideable: false,
      sort: (b) => b.admission_number ?? '',
      exportAs: [{ header: 'Admission Number', value: (b) => b.admission_number }],
      cell: (b) =>
        b.admission_number ? (
          <span className="font-mono text-[13px] font-semibold whitespace-nowrap text-slate-800">
            {b.admission_number}
          </span>
        ) : (
          <span className="text-xs text-slate-400 italic">Not numbered</span>
        ),
    },
    {
      id: 'patient_name',
      header: 'Patient',
      group: 'patient',
      hideable: false,
      sort: (b) => b.patient_name.toLowerCase(),
      exportAs: [
        { header: 'Patient Name', value: (b) => b.patient_name },
        { header: 'Patient Code', value: (b) => b.patient_code },
        { header: 'Mobile Number', value: (b) => b.patient_phone },
      ],
      cell: (b) => (
        <NetworkNameCell
          name={b.patient_name}
          {...(b.patient_code ? { code: b.patient_code } : {})}
          codeLabel="patient code"
          sub={b.patient_phone ?? 'No patient code'}
          onOpen={() => setViewingId(b.id)}
        />
      ),
    },
    {
      id: 'location',
      header: 'Ward, room & bed',
      group: 'allocation',
      sort: (b) => placeLabel(b).toLowerCase(),
      exportAs: [
        { header: 'Ward', value: (b) => b.ward_name },
        { header: 'Room', value: (b) => b.room_number },
        { header: 'Bed', value: (b) => b.bed_number },
        { header: 'Bed Type', value: (b) => b.bed_type },
      ],
      cell: (b) =>
        b.bed_number ? (
          <TwoLineCell
            main={`Room ${b.room_number} · Bed ${b.bed_number}`}
            sub={[b.ward_name ?? 'No ward', b.bed_type].filter(Boolean).join(' · ')}
          />
        ) : (
          <TwoLineCell main={null} empty="No bed yet" sub={b.branch_name} />
        ),
    },
    {
      id: 'admission_date',
      header: 'Admission',
      group: 'stay',
      hideBelow: 'md',
      sort: (b) => new Date(b.admission_date).getTime(),
      exportAs: [
        { header: 'Admission Date', value: (b) => formatExportDate(b.admission_date, true) },
        { header: 'Admission Type', value: (b) => b.admission_type },
        { header: 'Admission Reason', value: (b) => b.admission_reason },
      ],
      cell: (b) => (
        <TwoLineCell
          main={formatDateTime(b.admission_date)}
          sub={[b.admission_type, stayNote(b)].filter(Boolean).join(' · ')}
        />
      ),
    },
    {
      id: 'doctor',
      header: 'Doctor & department',
      group: 'stay',
      hideBelow: 'lg',
      sort: (b) => (b.attending_doctor_name ?? '').toLowerCase(),
      exportAs: [
        { header: 'Attending Doctor', value: (b) => b.attending_doctor_name },
        { header: 'Department', value: (b) => b.department },
      ],
      cell: (b) => (
        <TwoLineCell main={b.attending_doctor_name} empty="No doctor set" sub={b.department} />
      ),
    },
    {
      id: 'discharge',
      header: 'Discharge',
      group: 'stay',
      hideBelow: 'xl',
      sort: (b) => new Date(b.discharge_date ?? b.discharge_planned_date ?? 0).getTime(),
      exportAs: [
        {
          header: 'Planned Discharge',
          value: (b) => formatExportDate(b.discharge_planned_date, true),
        },
        { header: 'Discharge Date', value: (b) => formatExportDate(b.discharge_date, true) },
      ],
      cell: (b) =>
        b.discharge_date ? (
          <TwoLineCell main={formatDateTime(b.discharge_date)} sub="Discharged" />
        ) : b.discharge_planned_date ? (
          <TwoLineCell main={formatDateTime(b.discharge_planned_date)} sub="Planned" />
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      id: 'booking_status',
      header: 'Status',
      group: 'stay',
      sort: (b) => BOOKING_STATUSES.indexOf(b.booking_status),
      exportValue: (b) => BOOKING_STATUS_LABEL[b.booking_status],
      cell: (b) => <StatusBadge status={b.booking_status} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'stay',
      hideBelow: '2xl',
      sort: (b) => new Date(b.updated_at || b.created_at).getTime(),
      export: false,
      cell: (b) => <ActivityCell {...lastActivity(b)} />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="BED_BOOKINGS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          <>
            <AdmissionLocationBar />
            {resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Admission summary" items={stats} loading={!resource.syncedAt} />
            )}
          </>
        }
        title="Bed Booking"
        subtitle="Admit patients, allocate and transfer beds, and discharge them."
        icon={ClipboardList}
        noun="admission"
        nounPlural="admissions"
        resource={resource}
        tabs={tabs}
        activeTab={queue}
        onTabChange={setQueue}
        tabFilter={(b, tab) =>
          QUEUES.find((q) => q.id === tab)?.statuses.includes(b.booking_status) ?? true
        }
        searchPlaceholder="Search admission no., patient, phone, ward, room, bed, doctor…"
        searchFields={(b) => [
          b.admission_number,
          b.patient_name,
          b.patient_code,
          b.patient_phone,
          b.ward_name,
          b.room_number,
          b.room_name,
          b.bed_number,
          b.attending_doctor_name,
          b.assigned_nurse_name,
          b.department,
          b.admission_reason,
          b.branch_name,
          b.remarks,
        ]}
        // The branch is set for the whole Admission module, so no Hospital or Branch filter.
        facets={location ? FACETS.filter((f) => f.id !== 'hospital' && f.id !== 'branch') : FACETS}
        dateOf={(b) => b.admission_date}
        dateLabel="Admitted"
        columns={columns}
        {...(canCreate('BED_BOOKINGS')
          ? { createLabel: 'Admit Patient', onCreate: () => setEditing({ booking: null }) }
          : {})}
        nameOf={(b) => `admission of ${b.patient_name}`}
        view="own"
        rowActions={(b) => (
          <>
            <RowAction
              label={`View admission of ${b.patient_name}`}
              title="View"
              icon={Eye}
              onClick={() => setViewingId(b.id)}
            />
            {open(b) && mayUpdate && (
              <RowAction
                label={`Edit admission of ${b.patient_name}`}
                title="Edit"
                icon={Pencil}
                onClick={() => setEditing({ booking: b })}
              />
            )}
            {rowSteps(b)}
          </>
        )}
        onRowClick={(b) => setViewingId(b.id)}
        activeId={viewingId}
        minTableWidth={1080}
        enableDesktopCardView
        desktopViewModePlacement="header"
        emptyTitle={`No patients in ${QUEUES.find((q) => q.id === queue)?.label ?? 'the list'}`}
        renderMobileCard={(b) => (
          <RecordCard
            key={b.id}
            testId={`booking-card-${b.id}`}
            icon={ClipboardList}
            name={b.patient_name}
            code={b.patient_code}
            codeLabel="patient code"
            sub={b.patient_phone}
            badge={<StatusBadge status={b.booking_status} />}
            isActive={viewingId === b.id}
            onOpen={() => setViewingId(b.id)}
            details={[
              { label: 'Location', value: placeLabel(b), sub: b.bed_type ?? undefined },
              {
                label: 'Admission',
                value: formatDateTime(b.admission_date),
                sub: [b.admission_type, stayNote(b)].filter(Boolean).join(' · '),
              },
              {
                label: 'Doctor',
                value: b.attending_doctor_name ?? 'Not set',
                sub: b.department ?? undefined,
              },
              {
                label: 'Discharge',
                value: b.discharge_date
                  ? formatDateTime(b.discharge_date)
                  : b.discharge_planned_date
                    ? `Planned ${formatDateTime(b.discharge_planned_date)}`
                    : '—',
              },
            ]}
            footer={`${lastActivity(b).label} ${lastActivity(b).when}`}
            actions={
              <CardActions
                name={`admission of ${b.patient_name}`}
                onView={() => setViewingId(b.id)}
                onEdit={open(b) && mayUpdate ? () => setEditing({ booking: b }) : undefined}
              >
                {stepsOf(b).map((s) => (
                  <RecordAction
                    key={s.key}
                    icon={s.icon}
                    label={s.label}
                    text={s.title}
                    onClick={s.run}
                  />
                ))}
              </CardActions>
            }
          />
        )}
      />

      {viewing && (
        <BookingDrawer
          booking={viewing}
          onClose={() => setViewingId(null)}
          actions={drawerActions(viewing)}
        />
      )}

      {editing && (
        <BedBookingModal
          booking={editing.booking}
          onClose={() => setEditing(null)}
          onSaved={done}
        />
      )}

      {acting && (
        <BookingActionDrawer
          action={acting.action}
          booking={acting.booking}
          onClose={() => setActing(null)}
          onDone={done}
        />
      )}
    </>
  );
}
