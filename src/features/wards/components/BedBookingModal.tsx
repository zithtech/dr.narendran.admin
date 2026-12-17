import {
  BedDouble,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Loader2,
  MessageSquareText,
  Network,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import {
  ADMISSION_TYPES,
  type AdmissionType,
  type BedBooking,
  type BookingDoctor,
  type BookingPatient,
  formatDateTime,
  inBed,
  placeLabel,
  toDateTimeInput,
  type WardBranch,
} from '../types';
import { useOptions } from '../useOptions';
import { type BedChoice, bedErrors, BedPicker, noBed, PatientCard } from './BookingParts';
import { ChoiceCards, type FieldErrors, type WardFormKit, WardSelect } from './WardUi';

const optionIcon = (Icon: typeof Network) => <Icon size={15} className="text-slate-400" />;

const ADMISSION_TYPE_INFO: Record<AdmissionType, { text: string; dot: string }> = {
  Emergency: { text: 'Admitted through casualty.', dot: '#ef4444' },
  Elective: { text: 'Planned in advance.', dot: '#0d9488' },
  'Day Care': { text: 'Goes home the same day.', dot: '#f59e0b' },
  Referral: { text: 'Sent by another doctor or hospital.', dot: '#6366f1' },
};

interface Details {
  admission: string;
  admission_type: AdmissionType | '';
  admission_reason: string;
  doctor: string;
  department: string;
  remarks: string;
}

/** The admission details fields, shared by the wizard and the edit form. */
function DetailsFields({
  kit: { id, field },
  details,
  set,
  doctors,
  dateLabel,
}: {
  kit: WardFormKit;
  details: Details;
  set: (change: Partial<Details>) => void;
  doctors: { items: BookingDoctor[]; loading: boolean };
  dateLabel: string;
}) {
  return (
    <>
      <FormDrawerSection icon={<CalendarClock size={13} />} title="Admission">
        <div className="ui-form-grid">
          <FormDrawerField
            label={dateLabel}
            required
            full
            icon={<CalendarClock size={15} />}
            {...field('admission')}
          >
            <input
              id={id('admission')}
              type="datetime-local"
              className="ui-input"
              aria-required="true"
              aria-invalid={Boolean(field('admission').error)}
              value={details.admission}
              onChange={(e) => set({ admission: e.target.value })}
            />
          </FormDrawerField>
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

const detailErrors = (d: Details): FieldErrors => {
  const errors: FieldErrors = {};
  if (Number.isNaN(new Date(d.admission).getTime()))
    errors.admission = 'Please enter a date and time.';
  if (!d.admission_type) errors.admission_type = 'Please select the admission type.';
  return errors;
};

const detailBody = (d: Details) => ({
  admission_date: new Date(d.admission).toISOString(),
  admission_type: d.admission_type || null,
  admission_reason: d.admission_reason,
  attending_doctor_id: d.doctor || null,
  department: d.department,
  remarks: d.remarks,
});

/* ───────────────────────────── Admission wizard ───────────────────────────── */

const STEPS = ['Patient', 'Admission details', 'Bed', 'Confirm'] as const;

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
    <ol className="m-0 mb-1 flex list-none flex-wrap gap-2 p-0" aria-label="Admission steps">
      {STEPS.map((label, i) => {
        const skipped = skipBed && i === 2;
        return (
          <li key={label} aria-current={i === step ? 'step' : undefined}>
            <button
              type="button"
              disabled={skipped || i === step}
              onClick={() => onGo(i)}
              className={cx(
                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                i === step
                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                  : i < step
                    ? 'cursor-pointer border-teal-200 bg-white text-teal-700 hover:bg-teal-50'
                    : 'cursor-pointer border-slate-200 bg-white text-slate-500 hover:bg-slate-50',
                skipped && 'cursor-default line-through opacity-50 hover:bg-white',
              )}
            >
              <span className="tabular-nums">{i + 1}</span> {label}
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
      <dt className="w-36 shrink-0 text-slate-500">{label}</dt>
      <dd className="m-0 font-medium text-slate-800">
        {children === undefined || children === null || children === false || children === ''
          ? '—'
          : children}
      </dd>
    </div>
  );
}

const detailsOf = (b: BedBooking | null): Details =>
  b
    ? {
        admission: toDateTimeInput(new Date(b.admission_date)),
        admission_type: b.admission_type ?? '',
        admission_reason: b.admission_reason ?? '',
        doctor: b.attending_doctor_id ?? '',
        department: b.department ?? '',
        remarks: b.remarks ?? '',
      }
    : {
        admission: toDateTimeInput(new Date()),
        admission_type: '',
        admission_reason: '',
        doctor: '',
        department: '',
        remarks: '',
      };

/**
 * Admit a patient, or correct an open admission, in the same four steps. Editing starts
 * from the admission as it is; its branch stays the same.
 */
function AdmissionWizard({
  booking,
  onClose,
  onSaved,
}: {
  booking: BedBooking | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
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
  const [chosen, setChosen] = useState({
    branch: booking?.branch_id ?? '',
    patient: booking?.patient_id ?? '',
  });
  const [admitNow, setAdmitNow] = useState<'now' | 'later'>(waitingNow ? 'later' : 'now');
  const [details, setDetails] = useState<Details>(() => detailsOf(booking));
  const [bedChoice, setBedChoice] = useState<BedChoice>(
    keep ? { ward: booking?.ward_id ?? '', room: keep.roomId, bed: null } : noBed,
  );
  const [bedReason, setBedReason] = useState('');
  const [version, setVersion] = useState(0);

  const branches = useOptions<WardBranch>('rooms/branches');
  const branchItems =
    booking && !branches.items.some((b) => b.id === booking.branch_id)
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
  const branchId = chosen.branch || (branchItems.length === 1 ? branchItems[0]!.id : '');
  const branch = branchItems.find((b) => b.id === branchId);

  const patients = useOptions<BookingPatient>(
    branchId ? `bed-bookings/patients?branch_id=${branchId}` : null,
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
          },
          ...patients.items,
        ]
      : patients.items;
  const patient = patientItems.find((p) => p.id === chosen.patient);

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
  const setDetail = (change: Partial<Details>) => setDetails((d) => ({ ...d, ...change }));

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
      if (!branchId) e.branch = 'Please select a branch.';
      if (!chosen.patient) e.patient = 'Please select a patient.';
      return e;
    }
    if (s === 1) return detailErrors(details);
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
        await api.put(`bed-bookings/${booking.id}`, {
          patient_id: chosen.patient,
          ...detailBody(details),
          ...bedFields(),
        });
        onSaved(waitingNow && !skipBed ? 'Patient admitted' : 'Admission updated');
      } else {
        await api.post('bed-bookings', {
          mode: skipBed ? 'request' : 'admit',
          branch_id: branchId,
          patient_id: chosen.patient,
          ...bedFields(),
          ...detailBody(details),
        });
        onSaved(skipBed ? 'Added to the To Admit list' : 'Patient admitted');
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

  const shown = error || branches.error || patients.error || doctors.error;
  const bed = bedChoice.bed;
  const bedSummary = skipBed
    ? 'None yet: the patient goes on the To Admit list'
    : keepsBed && booking
      ? `${placeLabel(booking)} (no change)`
      : bed &&
        `${placeLabel(bed)}${bed.bed_type ? ` (${bed.bed_type})` : ''}${
          bed.tags.length ? ` · ${bed.tags.map((t) => t.name).join(', ')}` : ''
        }`;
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
      className="ui-form-drawer ui-theme-teal"
      title={
        <FormDrawerTitle
          icon={<ClipboardList size={19} />}
          title={editing ? 'Edit Admission' : 'Admit Patient'}
          subtitle={
            editing
              ? 'Review each step and correct what is wrong. The branch stays the same.'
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

          {step === 0 && (
            <FormDrawerSection icon={<UserRound size={13} />} title="Patient">
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Branch"
                  required
                  hint={editing ? 'An admission stays in its branch.' : undefined}
                  {...kit.field('branch')}
                >
                  <WardSelect
                    id={id('branch')}
                    label="Branch"
                    value={branchId}
                    onChange={(v) => {
                      setChosen({ branch: v, patient: '' });
                      setDetail({ doctor: '' });
                      setBedChoice(noBed);
                    }}
                    options={branchItems.map((b) => ({
                      value: b.id,
                      label: b.name,
                      sublabel: b.hospital_name ?? undefined,
                    }))}
                    icon={optionIcon(Network)}
                    placeholder="Select branch"
                    loading={branches.loading}
                    disabled={editing}
                  />
                </FormDrawerField>
                <FormDrawerField
                  label="Patient"
                  required
                  hint="Registered patients of the branch who are not already admitted."
                  {...kit.field('patient')}
                >
                  <WardSelect
                    id={id('patient')}
                    label="Patient"
                    value={chosen.patient}
                    onChange={(v) => setChosen((c) => ({ ...c, patient: v }))}
                    options={patientItems.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: [p.patient_code, p.phone].filter(Boolean).join(' · '),
                    }))}
                    icon={optionIcon(UserRound)}
                    placeholder={branchId ? 'Select patient' : 'Select a branch first'}
                    loading={patients.loading}
                    disabled={!branchId}
                    emptyText="No patients to admit in this branch."
                  />
                </FormDrawerField>
              </div>
              {patient && (
                <div className="mt-3">
                  <PatientCard
                    name={patient.name}
                    code={patient.patient_code}
                    phone={patient.phone}
                    gender={patient.gender}
                    dateOfBirth={patient.date_of_birth}
                  />
                </div>
              )}
            </FormDrawerSection>
          )}

          {step === 1 && (
            <>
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
                dateLabel={skipBed ? 'Planned admission' : 'Admission date and time'}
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
            <FormDrawerSection icon={<ClipboardCheck size={13} />} title="Admission summary">
              <dl className="m-0 divide-y divide-slate-100">
                <SummaryRow label="Patient">
                  {patient && [patient.name, patient.patient_code].filter(Boolean).join(' · ')}
                </SummaryRow>
                <SummaryRow label="Branch">
                  {branch && [branch.name, branch.hospital_name].filter(Boolean).join(' · ')}
                </SummaryRow>
                <SummaryRow label={skipBed ? 'Planned admission' : 'Admission'}>
                  {formatDateTime(new Date(details.admission).toISOString())}
                </SummaryRow>
                <SummaryRow label="Admission type">{details.admission_type}</SummaryRow>
                <SummaryRow label="Reason">{details.admission_reason.trim()}</SummaryRow>
                <SummaryRow label="Attending doctor">{doctor?.name}</SummaryRow>
                <SummaryRow label="Department">{details.department.trim()}</SummaryRow>
                <SummaryRow label="Bed">{bedSummary}</SummaryRow>
                {bedChanged && (
                  <SummaryRow label="Bed change reason">{bedReason.trim()}</SummaryRow>
                )}
                <SummaryRow label="Notes">{details.remarks.trim()}</SummaryRow>
              </dl>
            </FormDrawerSection>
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
  onClose,
  onSaved,
}: {
  booking: BedBooking | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  return <AdmissionWizard booking={booking} onClose={onClose} onSaved={onSaved} />;
}
