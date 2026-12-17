import {
  ArrowRightLeft,
  Ban,
  BedDouble,
  CalendarClock,
  ClipboardList,
  Hotel,
  LayoutGrid,
  LogOut,
  MessageSquareText,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import { Badge } from '../../../components/ui/primitives';
import api from '../../../utils/api';
import {
  ageOf,
  type Bed,
  type BedBooking,
  bedLabel,
  formatDateTime,
  placeLabel,
  type Room,
  roomLabel,
  toDateTimeInput,
  type Ward,
} from '../types';
import { useOptions } from '../useOptions';
import { BedLayout } from './BedLayout';
import { type FieldErrors, WardFormDrawer, type WardFormKit, WardSelect } from './WardUi';

const optionIcon = (Icon: typeof Hotel) => <Icon size={15} className="text-slate-400" />;

/* ───────────────────────────── Patient card ───────────────────────────── */

export function PatientCard({
  name,
  code,
  phone,
  gender,
  dateOfBirth,
}: {
  name: string;
  code: string | null;
  phone: string | null;
  gender: string | null;
  dateOfBirth: string | null;
}) {
  const facts = [code, gender, ageOf(dateOfBirth), phone].filter(Boolean);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
        <UserRound size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="font-semibold text-slate-800">{name}</div>
        <div className="text-xs text-slate-500">{facts.join(' · ') || 'No details on file'}</div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Bed picker ───────────────────────────── */

export interface BedChoice {
  ward: string;
  room: string;
  bed: Bed | null;
}

export const noBed: BedChoice = { ward: '', room: '', bed: null };

/**
 * Ward, then room, then a free bed on the room's layout. Only beds that can take a
 * patient now can be picked: active, free, in an active room and ward. Raise `version`
 * to load the lists again, e.g. after the bed was taken by someone else.
 */
export function BedPicker({
  kit: { id, field },
  branchId,
  choice,
  onChange,
  version = 0,
  currentBedId,
  keep,
}: {
  kit: WardFormKit;
  branchId: string;
  choice: BedChoice;
  onChange: (choice: BedChoice) => void;
  version?: number;
  /** The patient's present bed, when moving them. */
  currentBedId?: string | null | undefined;
  /** When editing an admission: the patient's bed, which may be kept, in its room. */
  keep?: { roomId: string; bedId: string } | null | undefined;
}) {
  const wards = useOptions<Ward>(branchId ? `wards?branch_id=${branchId}&status=Active` : null);
  const rooms = useOptions<Room>(
    branchId
      ? `rooms?status=Active&branch_id=${branchId}${choice.ward ? `&ward_id=${choice.ward}` : ''}`
      : null,
    version,
  );
  const beds = useOptions<Bed>(choice.room ? `beds?room_id=${choice.room}` : null, version);
  const room = rooms.items.find((r) => r.id === choice.room);
  // The chosen bed, or the kept one while its room is shown.
  const shownBed =
    choice.bed ??
    (choice.room === keep?.roomId ? beds.items.find((b) => b.id === keep.bedId) : undefined);
  // Rooms of an inactive ward cannot take patients.
  const usableRooms = rooms.items.filter((r) => r.ward_status !== 'Inactive');

  return (
    <>
      <div className="ui-form-grid">
        <FormDrawerField
          label="Ward"
          hint={wards.items.length ? 'Narrows the rooms to one ward.' : undefined}
          {...field('ward')}
        >
          <WardSelect
            id={id('ward')}
            label="Ward"
            value={choice.ward}
            onChange={(v) => onChange({ ward: v, room: '', bed: null })}
            options={[
              { value: '', label: 'All wards' },
              ...wards.items.map((w) => ({
                value: w.id,
                label: w.ward_name,
                sublabel: `${w.ward_code} · ${w.available_beds} free`,
              })),
            ]}
            icon={optionIcon(LayoutGrid)}
            placeholder={branchId ? 'All wards' : 'Select a branch first'}
            loading={wards.loading}
            disabled={!branchId}
          />
        </FormDrawerField>
        <FormDrawerField
          label="Room"
          required
          hint={
            room
              ? `${room.room_type}${room.floor ? ` · ${room.floor}` : ''} · ${room.available_beds} of ${room.bed_count} free`
              : 'Full rooms cannot be chosen.'
          }
          {...field('room')}
        >
          <WardSelect
            id={id('room')}
            label="Room"
            value={choice.room}
            onChange={(v) => onChange({ ...choice, room: v, bed: null })}
            options={usableRooms.map((r) => ({
              value: r.id,
              label: roomLabel(r),
              sublabel: [r.ward_name, r.room_type, `${r.available_beds} available`]
                .filter(Boolean)
                .join(' · '),
              disabled: r.available_beds === 0 && r.id !== keep?.roomId,
            }))}
            icon={optionIcon(Hotel)}
            placeholder={branchId ? 'Select room' : 'Select a branch first'}
            loading={rooms.loading}
            disabled={!branchId}
            emptyText="No active rooms here."
          />
        </FormDrawerField>
      </div>
      <FormDrawerField label="Bed" required full {...field('bed')}>
        <div id={id('bed')} tabIndex={-1} className="mt-1">
          {!choice.room ? (
            <p className="m-0 text-[13px] text-slate-500">Select a room to see its beds.</p>
          ) : beds.loading || !room ? (
            <p className="m-0 text-[13px] text-slate-500">Loading the beds…</p>
          ) : (
            <>
              <BedLayout
                label={`Beds of room ${room.room_number}`}
                rows={room.layout_rows}
                columns={room.layout_columns}
                beds={beds.items}
                mode="pick-bed"
                selectedBedId={
                  choice.bed?.id ?? (choice.room === keep?.roomId ? keep.bedId : undefined)
                }
                keepBedId={keep?.bedId}
                onPickBed={(bed) => onChange({ ...choice, bed })}
                noteOf={(bed) =>
                  bed.id === currentBedId || bed.id === keep?.bedId ? 'Current bed' : undefined
                }
              />
              {shownBed && <BedFacts bed={shownBed} />}
            </>
          )}
        </div>
      </FormDrawerField>
    </>
  );
}

function BedFacts({ bed }: { bed: Bed }) {
  return (
    <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-[13px] text-teal-900">
      <strong>Bed {bedLabel(bed)}</strong> · {bed.bed_type ?? 'No type'}
      {bed.tags.length > 0 && (
        <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
          {bed.tags.map((t) => (
            <Badge key={t.id} tone="violet">
              {t.name}
            </Badge>
          ))}
        </span>
      )}
    </div>
  );
}

export const bedErrors = (choice: BedChoice): FieldErrors => {
  const errors: FieldErrors = {};
  if (!choice.room) errors.room = 'Please select a room.';
  if (!choice.bed) errors.bed = 'Please pick an available bed.';
  return errors;
};

/* ───────────────────────────── Actions on an admission ───────────────────────────── */

export type BookingAction =
  'admit' | 'transfer' | 'discharge-request' | 'discharge' | 'cancel' | 'cancel-admission';

const reasonField = (
  { id, field }: WardFormKit,
  label: string,
  value: string,
  onChange: (v: string) => void,
  placeholder: string,
  required: boolean,
) => (
  <FormDrawerField
    label={label}
    required={required}
    full
    icon={<MessageSquareText size={15} />}
    {...field('reason')}
  >
    <textarea
      id={id('reason')}
      className="ui-textarea"
      rows={3}
      value={value}
      maxLength={1000}
      aria-required={required}
      aria-invalid={Boolean(field('reason').error)}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  </FormDrawerField>
);

/** Where the patient is now, and since when. */
function CurrentPlace({ booking: b }: { booking: BedBooking }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px]">
      <div className="font-semibold text-slate-800">{b.patient_name}</div>
      <div className="text-slate-600">{placeLabel(b)}</div>
      <div className="text-slate-500">Admitted {formatDateTime(b.admission_date)}</div>
    </div>
  );
}

/**
 * One step of an admission's life: admit a waiting patient, transfer, request or complete
 * the discharge, or cancel. Mount it only while open.
 */
export function BookingActionDrawer({
  action,
  booking: b,
  onClose,
  onDone,
}: {
  action: BookingAction;
  booking: BedBooking;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [choice, setChoice] = useState<BedChoice>(noBed);
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState('');
  const [when, setWhen] = useState(() => toDateTimeInput(new Date()));

  const needsBed = action === 'admit' || action === 'transfer';
  const reasonRequired = action !== 'discharge' && action !== 'admit';

  const look = {
    admit: {
      icon: UserPlus,
      title: `Admit ${b.patient_name}`,
      subtitle: 'Pick a free bed for this patient from the To Admit list.',
      submit: 'Admit Patient',
      done: 'Patient admitted',
    },
    transfer: {
      icon: ArrowRightLeft,
      title: `Transfer ${b.patient_name}`,
      subtitle: 'Move the patient to another free bed. The admission stays the same.',
      submit: 'Transfer Patient',
      done: 'Patient transferred',
    },
    'discharge-request': {
      icon: ClipboardList,
      title: `Request discharge of ${b.patient_name}`,
      subtitle:
        'The patient moves to To Discharge and keeps the bed until the discharge is completed.',
      submit: 'Request Discharge',
      done: 'Discharge requested',
    },
    discharge: {
      icon: LogOut,
      title: `Discharge ${b.patient_name}`,
      subtitle: 'Completes the discharge now and frees the bed.',
      submit: 'Complete Discharge',
      done: 'Patient discharged',
    },
    cancel: {
      icon: Ban,
      title: 'Cancel admission request',
      subtitle: `Takes ${b.patient_name} off the To Admit list.`,
      submit: 'Cancel Request',
      done: 'Admission request cancelled',
    },
    'cancel-admission': {
      icon: Ban,
      title: 'Cancel admission',
      subtitle: `Only for an admission entered by mistake. ${b.patient_name}'s bed is freed and the admission is kept as cancelled.`,
      submit: 'Cancel Admission',
      done: 'Admission cancelled',
    },
  }[action];

  const validate = () => {
    const errors: FieldErrors = needsBed ? bedErrors(choice) : {};
    if (
      (action === 'admit' || action === 'discharge-request') &&
      Number.isNaN(new Date(when).getTime())
    ) {
      errors.when = 'Please enter a date and time.';
    }
    if (reasonRequired && !reason.trim()) errors.reason = 'Please give a reason.';
    return errors;
  };

  const submit = async () => {
    const url = `bed-bookings/${b.id}/${action}`;
    const bed = choice.bed ? { room_id: choice.bed.room_id, bed_id: choice.bed.id } : {};
    const body = {
      admit: { ...bed, admission_date: new Date(when).toISOString() },
      transfer: { ...bed, reason: reason.trim() },
      'discharge-request': { planned_date: new Date(when).toISOString(), reason: reason.trim() },
      discharge: { notes: reason.trim() || null },
      cancel: { reason: reason.trim() },
      'cancel-admission': { reason: reason.trim() },
    }[action];
    try {
      await api.post(url, body);
    } catch (err: unknown) {
      if (needsBed) {
        // The bed may have been taken meanwhile: show the beds as they are now.
        setChoice((c) => ({ ...c, bed: null }));
        setVersion((v) => v + 1);
      }
      throw err;
    }
    onDone(look.done);
  };

  return (
    <WardFormDrawer
      icon={look.icon}
      title={look.title}
      subtitle={look.subtitle}
      submitLabel={look.submit}
      validate={validate}
      onSubmit={submit}
      onClose={onClose}
    >
      {(kit) => (
        <>
          {action === 'admit' ? (
            <PatientCard
              name={b.patient_name}
              code={b.patient_code}
              phone={b.patient_phone}
              gender={b.patient_gender}
              dateOfBirth={b.patient_date_of_birth}
            />
          ) : (
            <CurrentPlace booking={b} />
          )}

          {action === 'cancel-admission' && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-800">
              To end a real stay, request and complete the discharge instead, so the stay is kept in
              the patient's history.
            </div>
          )}

          {needsBed && (
            <FormDrawerSection
              icon={<BedDouble size={13} />}
              title={action === 'transfer' ? 'Destination bed' : 'Bed allocation'}
            >
              <BedPicker
                kit={kit}
                branchId={b.branch_id}
                choice={choice}
                onChange={setChoice}
                version={version}
                currentBedId={b.bed_id}
              />
            </FormDrawerSection>
          )}

          {(action === 'admit' || action === 'discharge-request') && (
            <FormDrawerSection icon={<CalendarClock size={13} />} title="When">
              <FormDrawerField
                label={action === 'admit' ? 'Admission date and time' : 'Planned discharge'}
                required
                full
                icon={<CalendarClock size={15} />}
                {...kit.field('when')}
              >
                <input
                  id={kit.id('when')}
                  type="datetime-local"
                  className="ui-input"
                  aria-required="true"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                />
              </FormDrawerField>
            </FormDrawerSection>
          )}

          {action === 'discharge' && b.discharge_reason && (
            <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2.5 text-xs leading-relaxed text-violet-800">
              Discharge requested {formatDateTime(b.discharge_requested_at)}
              {b.discharge_requested_by_name && ` by ${b.discharge_requested_by_name}`}, planned for{' '}
              {formatDateTime(b.discharge_planned_date)}: “{b.discharge_reason}”
            </div>
          )}

          {action !== 'admit' && (
            <FormDrawerSection icon={<MessageSquareText size={13} />} title="Details">
              {reasonField(
                kit,
                {
                  transfer: 'Transfer reason',
                  'discharge-request': 'Discharge reason',
                  discharge: 'Discharge notes',
                  cancel: 'Cancellation reason',
                  'cancel-admission': 'Cancellation reason',
                }[action],
                reason,
                setReason,
                {
                  transfer: 'e.g. Needs an oxygen bed',
                  'discharge-request': 'e.g. Recovered, fit to go home',
                  discharge: 'e.g. Discharged with medicines for 5 days',
                  cancel: 'e.g. Patient chose another hospital',
                  'cancel-admission': 'e.g. Admitted the wrong patient',
                }[action],
                reasonRequired,
              )}
            </FormDrawerSection>
          )}
        </>
      )}
    </WardFormDrawer>
  );
}
