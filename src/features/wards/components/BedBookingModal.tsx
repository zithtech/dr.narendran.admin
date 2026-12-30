import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import {
  BedDouble,
  Building2,
  CalendarClock,
  Check,
  ClipboardCheck,
  ClipboardList,
  Hospital,
  Loader2,
  MessageSquareText,
  Network,
  Stethoscope,
  UserRound,
  UserRoundCheck,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, Badge, cx } from '../../../components/ui/primitives';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import { ADMISSION_LOCATION_HINT, useAdmissionLocation } from '../admissionLocation';
import {
  ADMISSION_TYPES,
  type AdmissionType,
  ageOf,
  type BedBooking,
  bedLabel,
  type BookingDoctor,
  type BookingNurse,
  type BookingPatient,
  formatDateTime,
  inBed,
  placeLabel,
  roomLabel,
  stayDays,
  stayText,
  toDateTimeInput,
  type WardBranch,
  type WardHospital,
} from '../types';
import { useOptions } from '../useOptions';
import { type BedChoice, bedErrors, BedPicker, noBed, PatientCard } from './BookingParts';
import { ChoiceCards, type FieldErrors, type WardFormKit, WardSelect } from './WardUi';

const { RangePicker } = DatePicker;

const optionIcon = (Icon: typeof Network) => <Icon size={15} className="text-slate-400" />;

const ADMISSION_TYPE_INFO: Record<AdmissionType, { text: string; dot: string }> = {
  Emergency: { text: 'Admitted through casualty.', dot: '#ef4444' },
  Elective: { text: 'Planned in advance.', dot: '#0d9488' },
  'Day Care': { text: 'Goes home the same day.', dot: '#f59e0b' },
  Referral: { text: 'Sent by another doctor or hospital.', dot: '#6366f1' },
};

interface Details {
  /** From: when the patient is admitted (date and time). */
  admission: string;
  /** To: the day the patient is expected to go home. */
  discharge_to: string;
  admission_type: AdmissionType | '';
  admission_reason: string;
  doctor: string;
  /** The assigned nurse, from Staff Management. */
  nurse: string;
  department: string;
  remarks: string;
}

/** The admission details fields, shared by the wizard and the edit form. */
function DetailsFields({
  kit: { id, field },
  details,
  set,
  doctors,
  nurses,
  planned,
}: {
  kit: WardFormKit;
  details: Details;
  set: (change: Partial<Details>) => void;
  doctors: { items: BookingDoctor[]; loading: boolean };
  nurses: { items: BookingNurse[]; loading: boolean };
  /** The patient goes on the To Admit list: the dates are planned ones. */
  planned: boolean;
}) {
  const days = stayDays(details.admission, details.discharge_to);
  return (
    <>
      <FormDrawerSection icon={<CalendarClock size={13} />} title="Admission dates">
        <div className="ui-form-grid">
          <FormDrawerField
            label={planned ? 'Planned admission date range' : 'Admission date range'}
            required
            full
            icon={<CalendarClock size={15} />}
            hint="From: when the patient is admitted. To: when they are expected to go home."
            {...field('admission_range')}
          >
            <RangePicker
              id={{ start: id('admission_range'), end: id('admission_range_to') }}
              className="ui-date-range w-full"
              showTime={{ format: 'HH:mm' }}
              format="DD MMM YYYY, HH:mm"
              placeholder={['From date & time', 'To date & time']}
              allowEmpty={[false, true]}
              status={field('admission_range').error ? 'error' : ''}
              aria-required="true"
              aria-invalid={Boolean(field('admission_range').error)}
              value={[
                details.admission ? dayjs(details.admission) : null,
                details.discharge_to ? dayjs(details.discharge_to) : null,
              ]}
              onChange={(range) =>
                set({
                  admission: range?.[0] ? toDateTimeInput(range[0].toDate()) : '',
                  discharge_to: range?.[1] ? toDateTimeInput(range[1].toDate()) : '',
                })
              }
              getPopupContainer={(node) => node.parentElement ?? document.body}
            />
          </FormDrawerField>
        </div>
        <div
          role="status"
          className={cx(
            'mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px]',
            days === null
              ? 'border-slate-200 bg-slate-50 text-slate-500'
              : 'border-teal-200 bg-teal-50 text-teal-900',
          )}
        >
          <CalendarClock size={15} aria-hidden="true" />
          {days === null ? (
            'Choose the From and To dates to see the length of stay.'
          ) : (
            <span>
              Admission duration: <strong>{stayText(days)}</strong>
            </span>
          )}
        </div>
      </FormDrawerSection>

      <FormDrawerSection icon={<ClipboardList size={13} />} title="Admission">
        <div className="ui-form-grid">
          <FormDrawerField label="Admission type" required full {...field('admission_type')}>
            <ChoiceCards
              id={id('admission_type')}
              label="Admission type"
              value={details.admission_type}
              onChange={(v) => set({ admission_type: v })}
              options={ADMISSION_TYPES.map((t) => ({
                value: t,
                label: t,
                ...ADMISSION_TYPE_INFO[t],
              }))}
            />
          </FormDrawerField>
          <FormDrawerField
            label="Admission reason"
            full
            icon={<MessageSquareText size={15} />}
            {...field('admission_reason')}
          >
            <textarea
              id={id('admission_reason')}
              className="ui-textarea"
              rows={2}
              value={details.admission_reason}
              maxLength={1000}
              placeholder="e.g. Dengue fever with low platelets"
              onChange={(e) => set({ admission_reason: e.target.value })}
            />
          </FormDrawerField>
        </div>
      </FormDrawerSection>

      <FormDrawerSection icon={<Stethoscope size={13} />} title="Care team">
        <div className="ui-form-grid">
          <FormDrawerField label="Attending doctor" {...field('doctor')}>
            <WardSelect
              id={id('doctor')}
              label="Attending doctor"
              value={details.doctor}
              onChange={(v) => {
                const doctor = doctors.items.find((d) => d.id === v);
                set({
                  doctor: v,
                  // The doctor's specialty is the usual department; a typed one is kept.
                  ...(!details.department.trim() && doctor?.specialization
                    ? { department: doctor.specialization }
                    : {}),
                });
              }}
              options={[
                { value: '', label: 'Not set' },
                ...doctors.items.map((d) => ({
                  value: d.id,
                  label: d.name,
                  sublabel: d.specialization ?? undefined,
                })),
              ]}
              icon={optionIcon(Stethoscope)}
              placeholder="Select doctor"
              loading={doctors.loading}
            />
          </FormDrawerField>
          <FormDrawerField
            label="Assigned nurse"
            hint="Nurses from Staff Management at this branch."
            {...field('nurse')}
          >
            <WardSelect
              id={id('nurse')}
              label="Assigned nurse"
              value={details.nurse}
              onChange={(v) => set({ nurse: v })}
              options={[
                { value: '', label: 'Not assigned' },
                ...nurses.items.map((n) => ({
                  value: n.id,
                  label: n.name,
                  sublabel: [n.role, n.staff_code].filter(Boolean).join(' · ') || undefined,
                })),
              ]}
              icon={optionIcon(UserRoundCheck)}
              placeholder="Select nurse"
              loading={nurses.loading}
            />
          </FormDrawerField>
          <FormDrawerField
            label="Department"
            icon={<Building2 size={15} />}
            hint="Filled from the doctor's specialty."
            {...field('department')}
          >
            <input
              id={id('department')}
              className="ui-input"
              value={details.department}
              maxLength={150}
              placeholder="e.g. General Medicine"
              onChange={(e) => set({ department: e.target.value })}
            />
          </FormDrawerField>
          <FormDrawerField
            label="Notes"
            full
            icon={<MessageSquareText size={15} />}
            {...field('remarks')}
          >
            <textarea
              id={id('remarks')}
              className="ui-textarea"
              rows={2}
              value={details.remarks}
              maxLength={1000}
              placeholder="e.g. Diabetic diet, fall risk"
              onChange={(e) => set({ remarks: e.target.value })}
            />
          </FormDrawerField>
        </div>
      </FormDrawerSection>
    </>
  );
}

/** `toOptional`: an older admission saved without a To date may stay without one. */
const detailErrors = (d: Details, toOptional: boolean): FieldErrors => {
  const errors: FieldErrors = {};
  if (!d.admission || Number.isNaN(new Date(d.admission).getTime())) {
    errors.admission_range = 'Please choose the admission date range.';
  } else if (!d.discharge_to) {
    if (!toOptional) errors.admission_range = 'Please choose the To date of the range.';
  } else if (new Date(d.discharge_to) < new Date(d.admission)) {
    errors.admission_range = 'The To date cannot be earlier than the From date.';
  }
  if (!d.admission_type) errors.admission_type = 'Please select the admission type.';
  return errors;
};

/** The saved value when the field still shows it, so its seconds are not lost; else the new one. */
const unlessEdited = (saved: string | null, value: string) =>
  saved && toDateTimeInput(new Date(saved)) === value ? saved : new Date(value).toISOString();

const detailBody = (d: Details, saved: BedBooking | null) => ({
  // Unchanged From and To dates are sent exactly as they were saved.
  admission_date: unlessEdited(saved?.admission_date ?? null, d.admission),
  discharge_planned_date: !d.discharge_to
    ? null
    : unlessEdited(saved?.discharge_planned_date ?? null, d.discharge_to),
  admission_type: d.admission_type || null,
  admission_reason: d.admission_reason,
  attending_doctor_id: d.doctor || null,
  assigned_nurse_id: d.nurse || null,
  department: d.department,
  remarks: d.remarks,
});

/* ───────────────────────────── Admission wizard ───────────────────────────── */

/** A patient the booking starts with, e.g. when opened from the Patients list. */
export interface PresetPatient {
  id: string;
  name: string;
  hospitalId: string;
  branchId: string | null;
}

const STEPS = [
  { label: 'Patient', text: 'Hospital, branch, patient' },
  { label: 'Admission details', text: 'Dates, type, care team' },
  { label: 'Bed', text: 'Ward, room and bed' },
  { label: 'Confirm', text: 'Review and admit' },
] as const;

/** The steps of the form. Each one can be opened directly once the steps before it are filled in. */
function Stepper({
  step,
  skipBed,
  onGo,
}: {
  step: number;
  skipBed: boolean;
  onGo: (to: number) => void;
}) {
  return (
    <ol
      className="m-0 mb-5 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4"
      aria-label="Admission steps"
    >
      {STEPS.map(({ label, text }, i) => {
        const skipped = skipBed && i === 2;
        const done = i < step && !skipped;
        return (
          <li key={label} aria-current={i === step ? 'step' : undefined}>
            <button
              type="button"
              disabled={skipped || i === step}
              onClick={() => onGo(i)}
              className={cx(
                'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors',
                i === step
                  ? 'border-teal-600 bg-teal-50'
                  : 'cursor-pointer border-slate-200 bg-white hover:bg-slate-50',
                skipped && 'cursor-default opacity-50 hover:bg-white',
              )}
            >
              <span
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                  i === step || done ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500',
                )}
                aria-hidden="true"
              >
                {done ? <Check size={14} /> : i + 1}
              </span>
              <span className="min-w-0">
                <span
                  className={cx(
                    'block truncate text-[13px] font-semibold',
                    i === step ? 'text-teal-800' : 'text-slate-700',
                    skipped && 'line-through',
                  )}
                >
                  {label}
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {skipped ? 'Skipped: no bed yet' : text}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 text-[13px]">
      <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
      <dd className="m-0 min-w-0 font-medium break-words text-slate-800">
        {children === undefined || children === null || children === false || children === ''
          ? '—'
          : children}
      </dd>
    </div>
  );
}

/** One group of the confirmation summary, with a link back to the step that sets it. */
function SummaryCard({
  icon,
  title,
  onEdit,
  children,
}: {
  icon: ReactNode;
  title: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white px-4 py-3" aria-label={title}>
      <div className="mb-1 flex items-center gap-2">
        <span className="text-teal-600" aria-hidden="true">
          {icon}
        </span>
        <h3 className="m-0 flex-1 text-[13px] font-semibold text-slate-800">{title}</h3>
        <button
          type="button"
          className="text-xs font-medium text-teal-700 hover:underline"
          onClick={onEdit}
          aria-label={`Change ${title.toLowerCase()}`}
        >
          Change
        </button>
      </div>
      <dl className="m-0 divide-y divide-slate-100">{children}</dl>
    </section>
  );
}

const detailsOf = (b: BedBooking | null): Details =>
  b
    ? {
        admission: toDateTimeInput(new Date(b.admission_date)),
        discharge_to: b.discharge_planned_date
          ? toDateTimeInput(new Date(b.discharge_planned_date))
          : '',
        admission_type: b.admission_type ?? '',
        admission_reason: b.admission_reason ?? '',
        doctor: b.attending_doctor_id ?? '',
        nurse: b.assigned_nurse_id ?? '',
        department: b.department ?? '',
        remarks: b.remarks ?? '',
      }
    : {
        admission: toDateTimeInput(new Date()),
        discharge_to: '',
        admission_type: '',
        admission_reason: '',
        doctor: '',
        nurse: '',
        department: '',
        remarks: '',
      };

/**
 * Admit a patient, or correct an open admission, in the same four steps. Editing starts
 * from the admission as it is; its hospital and branch stay the same.
 */
function AdmissionWizard({
  booking,
  patient: preset,
  onClose,
  onSaved,
}: {
  booking: BedBooking | null;
  patient: PresetPatient | null;
  onClose: () => void;
  /** With the admission as the server sent it back (the list's row), or nothing on an older backend. */
  onSaved: (msg: string, saved?: BedBooking) => void;
}) {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const editing = booking !== null;
  const waitingNow = booking?.booking_status === 'Requested';
  const admittedNow = booking !== null && inBed(booking);
  const keep =
    admittedNow && booking.room_id && booking.bed_id
      ? { roomId: booking.room_id, bedId: booking.bed_id }
      : null;

  const [step, setStep] = useState(0);
  const [tried, setTried] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // In the Admission pages the hospital and branch are the ones chosen there, and fixed.
  const location = useAdmissionLocation();
  const fixed = Boolean(location);
  const [chosen, setChosen] = useState({
    hospital: booking?.hospital_id ?? location?.hospitalId ?? preset?.hospitalId ?? '',
    branch: booking?.branch_id ?? location?.branchId ?? preset?.branchId ?? '',
    patient: booking?.patient_id ?? preset?.id ?? '',
  });
  const [admitNow, setAdmitNow] = useState<'now' | 'later'>(waitingNow ? 'later' : 'now');
  const [details, setDetails] = useState<Details>(() => detailsOf(booking));
  const [bedChoice, setBedChoice] = useState<BedChoice>(
    keep ? { ward: booking?.ward_id ?? '', room: keep.roomId, bed: null } : noBed,
  );
  const [bedReason, setBedReason] = useState('');
  const [version, setVersion] = useState(0);

  // Hospital → its patients; then the branch they are admitted in.
  // A fixed hospital and branch are shown from the Admission choice, so neither list is loaded.
  const hospitals = useOptions<WardHospital>(fixed ? null : 'rooms/hospitals');
  const hospitalItems: WardHospital[] = location
    ? [{ id: location.hospitalId, name: location.hospitalName, hospital_code: null }]
    : booking?.hospital_id && !hospitals.items.some((h) => h.id === booking.hospital_id)
      ? [
          {
            id: booking.hospital_id,
            name: booking.hospital_name ?? 'Hospital',
            hospital_code: null,
          },
          ...hospitals.items,
        ]
      : hospitals.items;
  const hospitalId = chosen.hospital || (hospitalItems.length === 1 ? hospitalItems[0]!.id : '');
  const hospital = hospitalItems.find((h) => h.id === hospitalId);

  const branches = useOptions<WardBranch>(fixed ? null : 'rooms/branches');
  const allBranches: WardBranch[] = location
    ? [
        {
          id: location.branchId,
          name: location.branchName,
          branch_code: location.branchCode,
          hospital_id: location.hospitalId,
          hospital_name: location.hospitalName,
        },
      ]
    : booking && !branches.items.some((b) => b.id === booking.branch_id)
      ? [
          {
            id: booking.branch_id,
            name: booking.branch_name,
            branch_code: null,
            hospital_id: booking.hospital_id ?? '',
            hospital_name: booking.hospital_name,
          },
          ...branches.items,
        ]
      : branches.items;
  const branchItems = allBranches.filter((b) => !hospitalId || b.hospital_id === hospitalId);

  const patients = useOptions<BookingPatient>(
    chosen.branch
      ? `bed-bookings/patients?branch_id=${chosen.branch}`
      : hospitalId
        ? `bed-bookings/patients?hospital_id=${hospitalId}`
        : null,
    version,
  );
  // The admission's own patient is not on the list of patients free to admit.
  const patientItems =
    booking && !patients.items.some((p) => p.id === booking.patient_id)
      ? [
          {
            id: booking.patient_id,
            name: booking.patient_name,
            phone: booking.patient_phone,
            gender: booking.patient_gender,
            date_of_birth: booking.patient_date_of_birth,
            patient_code: booking.patient_code,
            branch_id: booking.branch_id,
            branch_name: booking.branch_name,
          },
          ...patients.items,
        ]
      : patients.items;
  const patient = patientItems.find((p) => p.id === chosen.patient);
  // The patient it was opened for is not free to admit: already admitted, or waiting.
  const presetTaken = Boolean(
    preset &&
      !booking &&
      chosen.patient === preset.id &&
      (chosen.branch || hospitalId) &&
      !patients.loading &&
      !patients.error &&
      !patient,
  );
  const presetTakenText = preset
    ? `${preset.name} already has an open admission (admitted or on the To Admit list). Open it from Bed Booking.`
    : '';
  // A patient registered at a branch is admitted there.
  const patientBranch = branchItems.find((b) => b.id === patient?.branch_id);
  const branchId =
    chosen.branch || (patientBranch?.id ?? (branchItems.length === 1 ? branchItems[0]!.id : ''));
  const branch = branchItems.find((b) => b.id === branchId);

  const doctors = useOptions<BookingDoctor>(
    branchId ? `bed-bookings/doctors?branch_id=${branchId}` : null,
  );
  // The admission's own doctor stays selectable even if no longer listed.
  const doctorItems =
    booking?.attending_doctor_id && !doctors.items.some((d) => d.id === booking.attending_doctor_id)
      ? [
          {
            id: booking.attending_doctor_id,
            name: booking.attending_doctor_name ?? 'Current doctor',
            specialization: null,
          },
          ...doctors.items,
        ]
      : doctors.items;
  const doctor = doctorItems.find((d) => d.id === details.doctor);

  const nurses = useOptions<BookingNurse>(
    branchId ? `bed-bookings/nurses?branch_id=${branchId}` : null,
  );
  // The admission's own nurse stays selectable even if no longer listed.
  const nurseItems =
    booking?.assigned_nurse_id && !nurses.items.some((n) => n.id === booking.assigned_nurse_id)
      ? [
          {
            id: booking.assigned_nurse_id,
            name: booking.assigned_nurse_name ?? 'Current nurse',
            role: booking.assigned_nurse_role,
            phone: booking.assigned_nurse_phone,
            staff_code: null,
          },
          ...nurses.items,
        ]
      : nurses.items;
  const nurse = nurseItems.find((n) => n.id === details.nurse);
  const setDetail = (change: Partial<Details>) => setDetails((d) => ({ ...d, ...change }));

  /** A new branch has its own doctors and beds. */
  const changeBranch = (id: string) => {
    setChosen((c) => ({
      ...c,
      branch: id,
      // A patient registered at another branch is not admitted in this one.
      patient: patient?.branch_id && patient.branch_id !== id ? '' : c.patient,
    }));
    setDetail({ doctor: '', nurse: '' });
    setBedChoice(noBed);
  };
  const changeHospital = (id: string) => {
    setChosen({ hospital: id, branch: '', patient: '' });
    setDetail({ doctor: '', nurse: '' });
    setBedChoice(noBed);
  };
  const changePatient = (id: string) => setChosen((c) => ({ ...c, patient: id }));

  const skipBed = !admittedNow && admitNow === 'later';
  // Editing an admitted patient: the bed stays unless another one is picked.
  const keepsBed = keep
    ? bedChoice.bed
      ? bedChoice.bed.id === keep.bedId
      : bedChoice.room === keep.roomId
    : false;
  const bedChanged = admittedNow && !keepsBed;

  const errorsOf = (s: number): FieldErrors => {
    if (s === 0) {
      const e: FieldErrors = {};
      if (!hospitalId) e.hospital = 'Please select a hospital.';
      if (!branchId) e.branch = 'Please select a branch.';
      if (!chosen.patient) e.patient = 'Please select a patient.';
      else if (presetTaken) e.patient = presetTakenText;
      return e;
    }
    if (s === 1) {
      return detailErrors(details, editing && !booking.discharge_planned_date);
    }
    if (s === 2 && !skipBed && !keepsBed) {
      const e = bedErrors(bedChoice);
      if (bedChanged && !bedReason.trim()) e.bed_reason = 'Please give the reason for the change.';
      return e;
    }
    return {};
  };
  const errors = tried.has(step) ? errorsOf(step) : {};
  const id = (key: string) => `${uid}-${key}`;
  const kit: WardFormKit = { id, field: (key) => ({ htmlFor: id(key), error: errors[key] }) };

  const focusField = (key: string) => {
    window.setTimeout(() => {
      const control = formRef.current?.querySelector<HTMLElement>(`[id="${id(key)}"]`);
      const target =
        control && control.tabIndex < 0 && control.tagName === 'SELECT'
          ? control.closest('.ui-form-field')?.querySelector<HTMLElement>('button')
          : control;
      target?.focus();
    });
  };

  /** Opens a step, stopping at the first step before it that is not filled in. */
  const goTo = (to: number) => {
    setError('');
    const target = to === 2 && skipBed ? (to > step ? 3 : 1) : to;
    for (let s = 0; s < target; s++) {
      const first = Object.keys(errorsOf(s))[0];
      if (first) {
        setTried((t) => new Set(t).add(s));
        setStep(s);
        focusField(first);
        return;
      }
    }
    setStep(target);
  };

  const bedFields = () => {
    if (skipBed || !bedChoice.bed || (keepsBed && editing)) return {};
    return {
      room_id: bedChoice.bed.room_id,
      bed_id: bedChoice.bed.id,
      ...(bedChanged ? { bed_change_reason: bedReason.trim() } : {}),
    };
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (step < 3) {
      goTo(step === 1 && skipBed ? 3 : step + 1);
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (booking) {
        const res = await api.put<BedBooking>(`bed-bookings/${booking.id}`, {
          patient_id: chosen.patient,
          ...detailBody(details, booking),
          ...bedFields(),
        });
        onSaved(waitingNow && !skipBed ? 'Patient admitted' : 'Admission updated', res.data);
      } else {
        const res = await api.post<BedBooking>('bed-bookings', {
          mode: skipBed ? 'request' : 'admit',
          branch_id: branchId,
          patient_id: chosen.patient,
          ...bedFields(),
          ...detailBody(details, null),
        });
        onSaved(skipBed ? 'Added to the To Admit list' : 'Patient admitted', res.data);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Something went wrong. Please try again.'));
      setSaving(false);
      if (bedChoice.bed && !keepsBed) {
        // The bed may have been taken meanwhile: show the beds as they are now.
        setBedChoice((c) => ({ ...c, bed: null }));
        setVersion((v) => v + 1);
      }
    }
  };

  const shown =
    error || hospitals.error || branches.error || patients.error || doctors.error || nurses.error;
  const bed = bedChoice.bed;
  const days = stayDays(details.admission, details.discharge_to);
  const finalLabel = editing
    ? waitingNow && !skipBed
      ? 'Save & Admit'
      : 'Save Changes'
    : skipBed
      ? 'Add to To Admit'
      : 'Confirm Admission';

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer ui-theme-teal is-wide"
      title={
        <FormDrawerTitle
          icon={<ClipboardList size={19} />}
          title={editing ? 'Edit Admission' : 'Admit Patient'}
          subtitle={
            editing
              ? 'Review each step and correct what is wrong. The hospital and branch stay the same.'
              : preset
                ? `Book a bed for ${preset.name}: record the admission and allocate a free bed.`
                : 'Choose a registered patient, record the admission and allocate a free bed.'
          }
        />
      }
    >
      <form
        ref={formRef}
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        <div className="ui-modal-body">
          <Stepper step={step} skipBed={skipBed} onGo={goTo} />
          {shown && <Alert>{shown}</Alert>}
          {step === 0 && presetTaken && !shown && <Alert>{presetTakenText}</Alert>}

          {step === 0 && (
            <FormDrawerSection icon={<UserRound size={13} />} title="Patient">
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Hospital"
                  required
                  hint={
                    editing
                      ? 'An admission stays in its hospital.'
                      : fixed
                        ? ADMISSION_LOCATION_HINT
                        : undefined
                  }
                  {...kit.field('hospital')}
                >
                  <WardSelect
                    id={id('hospital')}
                    label="Hospital"
                    value={hospitalId}
                    onChange={changeHospital}
                    options={hospitalItems.map((h) => ({
                      value: h.id,
                      label: h.name,
                      sublabel: h.hospital_code ?? undefined,
                    }))}
                    icon={optionIcon(Hospital)}
                    placeholder="Select hospital"
                    loading={hospitals.loading}
                    disabled={editing || fixed}
                    emptyText="No hospitals found."
                  />
                </FormDrawerField>
                <FormDrawerField
                  label="Branch"
                  required
                  hint={
                    editing
                      ? 'An admission stays in its branch.'
                      : fixed
                        ? undefined
                        : patientBranch && !chosen.branch
                        ? `${patient?.name} is registered at ${patientBranch.name}.`
                        : 'Narrows the patients to those of the branch.'
                  }
                  {...kit.field('branch')}
                >
                  <WardSelect
                    id={id('branch')}
                    label="Branch"
                    value={branchId}
                    onChange={changeBranch}
                    options={branchItems.map((b) => ({
                      value: b.id,
                      label: b.name,
                      sublabel: b.branch_code ?? undefined,
                    }))}
                    icon={optionIcon(Network)}
                    placeholder={hospitalId ? 'Select branch' : 'Select a hospital first'}
                    loading={branches.loading}
                    disabled={editing || fixed || !hospitalId}
                    emptyText="No active branches in this hospital."
                  />
                </FormDrawerField>
                <FormDrawerField
                  label="Patient"
                  required
                  full
                  hint="Registered patients who are not already admitted."
                  {...kit.field('patient')}
                >
                  <WardSelect
                    id={id('patient')}
                    label="Patient"
                    value={chosen.patient}
                    onChange={changePatient}
                    options={patientItems.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: [p.patient_code, p.phone, p.branch_name]
                        .filter(Boolean)
                        .join(' · '),
                    }))}
                    icon={optionIcon(UserRound)}
                    placeholder={hospitalId ? 'Select patient' : 'Select a hospital first'}
                    loading={patients.loading}
                    disabled={!hospitalId && !chosen.branch}
                    emptyText="No patients to admit in this hospital."
                  />
                </FormDrawerField>
              </div>
              <div className="mt-4">
                {patient ? (
                  <PatientCard
                    name={patient.name}
                    code={patient.patient_code}
                    phone={patient.phone}
                    gender={patient.gender}
                    dateOfBirth={patient.date_of_birth}
                    details={[
                      ['Patient ID', patient.patient_code],
                      ['Phone', patient.phone],
                      ['Email', patient.email],
                      ['Blood group', patient.blood_group],
                      ['Hospital', hospital?.name],
                      ['Registered at', patient.branch_name ?? 'Any branch'],
                    ]}
                  />
                ) : (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-[13px] text-slate-500">
                    <UserRound size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                    Select a hospital and a patient to see the patient&apos;s details here.
                  </div>
                )}
              </div>
            </FormDrawerSection>
          )}

          {step === 1 && (
            <>
              <FormDrawerSection icon={<Hospital size={13} />} title="Hospital & branch">
                <div className="ui-form-grid">
                  <FormDrawerField
                    label="Hospital"
                    htmlFor={id('hospital_shown')}
                    hint="Chosen in step 1."
                  >
                    <input
                      id={id('hospital_shown')}
                      className="ui-input"
                      value={hospital?.name ?? ''}
                      readOnly
                      disabled
                    />
                  </FormDrawerField>
                  <FormDrawerField
                    label="Branch"
                    htmlFor={id('branch_shown')}
                    hint="Chosen in step 1."
                  >
                    <input
                      id={id('branch_shown')}
                      className="ui-input"
                      value={branch?.name ?? ''}
                      readOnly
                      disabled
                    />
                  </FormDrawerField>
                </div>
              </FormDrawerSection>
              {!admittedNow && (
                <FormDrawerSection icon={<BedDouble size={13} />} title="Bed">
                  <ChoiceCards
                    label="When to allocate the bed"
                    value={admitNow}
                    onChange={setAdmitNow}
                    options={[
                      {
                        value: 'now',
                        label: 'Admit now',
                        text: 'Pick a free bed in the next step.',
                        dot: '#0d9488',
                      },
                      {
                        value: 'later',
                        label: editing ? 'Keep in To Admit' : 'Add to To Admit',
                        text: 'No bed yet; admit from the To Admit list.',
                        dot: '#f59e0b',
                      },
                    ]}
                  />
                </FormDrawerSection>
              )}
              <DetailsFields
                kit={kit}
                details={details}
                set={setDetail}
                doctors={{ items: doctorItems, loading: doctors.loading }}
                nurses={{ items: nurseItems, loading: nurses.loading }}
                planned={skipBed}
              />
            </>
          )}

          {step === 2 && (
            <FormDrawerSection icon={<BedDouble size={13} />} title="Bed allocation">
              {admittedNow && (
                <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
                  The current bed is selected. Pick another only if the wrong bed was recorded; to
                  move the patient to another bed, use Transfer.
                </div>
              )}
              <p className="mt-0 mb-3 text-xs text-slate-500">
                Free beds are shown with their bed type and tags. Use Find a bed to show only the
                beds that suit the patient.
              </p>
              <BedPicker
                kit={kit}
                branchId={branchId}
                choice={bedChoice}
                onChange={setBedChoice}
                version={version}
                keep={keep}
              />
              {bedChanged && (
                <FormDrawerField
                  label="Reason for the bed change"
                  required
                  full
                  icon={<MessageSquareText size={15} />}
                  {...kit.field('bed_reason')}
                >
                  <textarea
                    id={id('bed_reason')}
                    className="ui-textarea"
                    rows={2}
                    value={bedReason}
                    maxLength={1000}
                    aria-required="true"
                    placeholder="e.g. Bed B3 was chosen by mistake"
                    onChange={(e) => setBedReason(e.target.value)}
                  />
                </FormDrawerField>
              )}
            </FormDrawerSection>
          )}

          {step === 3 && (
            <>
              <p className="mt-0 mb-3 flex items-center gap-2 text-[13px] text-slate-600">
                <ClipboardCheck size={15} className="text-teal-600" aria-hidden="true" />
                Review the admission. Use Change to correct a step; nothing is saved until you
                confirm.
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <SummaryCard icon={<UserRound size={14} />} title="Patient" onEdit={() => goTo(0)}>
                  <SummaryRow label="Name">{patient?.name}</SummaryRow>
                  <SummaryRow label="Patient ID">{patient?.patient_code}</SummaryRow>
                  <SummaryRow label="Gender / age">
                    {patient &&
                      [patient.gender, ageOf(patient.date_of_birth)].filter(Boolean).join(' · ')}
                  </SummaryRow>
                  <SummaryRow label="Phone">{patient?.phone}</SummaryRow>
                </SummaryCard>
                <SummaryCard icon={<Hospital size={14} />} title="Hospital" onEdit={() => goTo(1)}>
                  <SummaryRow label="Hospital">{hospital?.name}</SummaryRow>
                  <SummaryRow label="Branch">{branch?.name}</SummaryRow>
                  <SummaryRow label="Attending doctor">{doctor?.name}</SummaryRow>
                  <SummaryRow label="Assigned nurse">{nurse?.name}</SummaryRow>
                  <SummaryRow label="Department">{details.department.trim()}</SummaryRow>
                </SummaryCard>
                <SummaryCard
                  icon={<CalendarClock size={14} />}
                  title="Admission"
                  onEdit={() => goTo(1)}
                >
                  <SummaryRow label={skipBed ? 'From (planned)' : 'From'}>
                    {formatDateTime(new Date(details.admission).toISOString())}
                  </SummaryRow>
                  <SummaryRow label="To (expected)">
                    {details.discharge_to &&
                      formatDateTime(new Date(details.discharge_to).toISOString())}
                  </SummaryRow>
                  <SummaryRow label="Duration">{days !== null && stayText(days)}</SummaryRow>
                  <SummaryRow label="Admission type">{details.admission_type}</SummaryRow>
                  <SummaryRow label="Reason">{details.admission_reason.trim()}</SummaryRow>
                  <SummaryRow label="Notes">{details.remarks.trim()}</SummaryRow>
                </SummaryCard>
                <SummaryCard icon={<BedDouble size={14} />} title="Bed" onEdit={() => goTo(2)}>
                  {skipBed ? (
                    <SummaryRow label="Bed">
                      None yet: the patient goes on the To Admit list
                    </SummaryRow>
                  ) : keepsBed && booking ? (
                    <SummaryRow label="Bed">{`${placeLabel(booking)} (no change)`}</SummaryRow>
                  ) : (
                    <>
                      <SummaryRow label="Ward">{bed?.ward_name}</SummaryRow>
                      <SummaryRow label="Room">
                        {bed && [roomLabel(bed), bed.room_type].filter(Boolean).join(' · ')}
                      </SummaryRow>
                      <SummaryRow label="Bed">{bed && bedLabel(bed)}</SummaryRow>
                      <SummaryRow label="Bed type">{bed?.bed_type}</SummaryRow>
                      <SummaryRow label="Bed tags">
                        {bed && bed.tags.length > 0 && (
                          <span className="inline-flex flex-wrap gap-1">
                            {bed.tags.map((t) => (
                              <Badge key={t.id} tone="violet">
                                {t.name}
                              </Badge>
                            ))}
                          </span>
                        )}
                      </SummaryRow>
                    </>
                  )}
                  {bedChanged && <SummaryRow label="Change reason">{bedReason.trim()}</SummaryRow>}
                </SummaryCard>
              </div>
            </>
          )}
        </div>
        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">
            Step {step + 1} of {STEPS.length} · Fields marked * are required.
          </span>
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            {step > 0 && (
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => goTo(step === 3 && skipBed ? 1 : step - 1)}
                disabled={saving}
              >
                Back
              </button>
            )}
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
              {step < 3 ? 'Next' : saving ? 'Saving…' : finalLabel}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Admit a patient, or edit an open admission, in the same four steps.
 * Mount it only while open, so it always starts from `booking`.
 */
export default function BedBookingModal({
  booking,
  patient = null,
  onClose,
  onSaved,
}: {
  booking: BedBooking | null;
  /** A new booking only: starts with this patient (and their hospital and branch) chosen. */
  patient?: PresetPatient | null;
  onClose: () => void;
  onSaved: (message: string, saved?: BedBooking) => void;
}) {
  return (
    <AdmissionWizard booking={booking} patient={patient} onClose={onClose} onSaved={onSaved} />
  );
}
