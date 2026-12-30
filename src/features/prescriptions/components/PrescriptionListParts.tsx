import { Download, Eye, FileText, type LucideIcon, Pencil, Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { RecordAction, RecordCard, TwoLineCell } from '../../../components/RecordCard';
import { StatusPill, type StatusTone } from '../../../components/ui/CommonTable';
import { type Column, type Facet, PrimaryCell } from '../../../components/ui/DataView';
import { cx } from '../../../components/ui/primitives';
import { filled, formatDate, formatExportDate } from '../../../lib/format';
import type { Prescription } from '../api/prescriptionsApi';
import { followUpDue, PRESCRIPTION_STATUS_LABELS } from '../lib/prescriptionStats';

/** Columns, cells and cards of the prescriptions list. */

const STATUS_TONES: Record<string, StatusTone> = {
  active: 'green',
  completed: 'blue',
  expired: 'gray',
  cancelled: 'red',
};

const statusKey = (p: Prescription) => (p.status || '').toLowerCase();
export const prescriptionStatusOf = (p: Prescription) =>
  PRESCRIPTION_STATUS_LABELS[statusKey(p) as keyof typeof PRESCRIPTION_STATUS_LABELS] ??
  filled(p.status) ??
  'Unknown';

export const PrescriptionStatusPill = ({ prescription: p }: { prescription: Prescription }) => (
  <StatusPill label={prescriptionStatusOf(p)} tone={STATUS_TONES[statusKey(p)] ?? 'gray'} />
);

export const patientOf = (p: Prescription) => filled(p.patient_name) ?? 'Patient';
const patientSubOf = (p: Prescription) =>
  [filled(p.patient_gender), filled(p.patient_phone)].filter(Boolean).join(' · ') ||
  'No contact info';
export const doctorOf = (p: Prescription) => filled(p.doctor?.name) ?? 'Doctor';
const specialtyOf = (p: Prescription) =>
  filled(p.doctor?.specialization) ?? filled(p.doctor?.specialty) ?? 'General Medicine';
export const numberOf = (p: Prescription) =>
  filled(p.prescription_number) ?? `#${p.id.slice(0, 8).toUpperCase()}`;
export const prescribedOn = (p: Prescription) => filled(p.prescription_date) ?? p.created_at;
export const diagnosisOf = (p: Prescription) =>
  filled(p.diagnosis) ?? filled(p.additional_notes) ?? 'General consultation';
export const medicineCountOf = (p: Prescription) => p.medicines?.length || p.medicines_count || 0;
const labCountOf = (p: Prescription) => {
  const listed = p.lab_tests?.length ?? 0;
  return listed > 0 ? listed : (p.lab_tests_count ?? 0);
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const medicinesLabel = (p: Prescription) => plural(medicineCountOf(p), 'medicine', 'medicines');
const labsLabel = (p: Prescription) =>
  labCountOf(p) ? plural(labCountOf(p), 'lab test', 'lab tests') : 'No lab tests';
const isUpload = (p: Prescription) => (p.prescription_type ?? '').toLowerCase() === 'upload';
/** "Overdue" or "Due soon" for an active prescription whose follow-up is near. */
const followUpState = (p: Prescription, now = new Date()) => {
  const state = followUpDue(p, now);
  return state === 'overdue' ? 'Overdue' : state === 'soon' ? 'Due soon' : null;
};
const followUpOf = (p: Prescription) =>
  p.follow_up_date ? formatDate(p.follow_up_date) : undefined;

export const PRESCRIPTION_FACETS: Facet<Prescription>[] = [
  {
    id: 'doctor',
    label: 'Doctor',
    allLabel: 'All doctors',
    quick: true,
    value: doctorOf,
  },
  {
    id: 'type',
    label: 'Type',
    allLabel: 'Written and uploaded',
    value: (p) => (isUpload(p) ? 'UPLOAD' : 'SYSTEM'),
    optionLabel: (v) => (v === 'UPLOAD' ? 'Uploaded image' : 'Written in the app'),
    order: ['SYSTEM', 'UPLOAD'],
  },
  {
    id: 'labs',
    label: 'Lab tests',
    allLabel: 'With and without lab tests',
    value: (p) => (labCountOf(p) ? 'LABS' : 'NONE'),
    optionLabel: (v) => (v === 'LABS' ? 'With lab tests' : 'No lab tests'),
    order: ['LABS', 'NONE'],
  },
];

export const PRESCRIPTION_COLUMN_GROUPS = [
  {
    id: 'people',
    label: 'Patient & doctor',
    description: 'Who the prescription is for, and by whom.',
  },
  { id: 'rx', label: 'Prescription', description: 'Number, diagnosis, medicines and status.' },
];

export const prescriptionColumns = (onOpen: (p: Prescription) => void): Column<Prescription>[] => [
  {
    id: 'patient',
    header: 'Patient',
    group: 'people',
    hideable: false,
    sort: (p) => patientOf(p).toLowerCase(),
    exportAs: [
      { header: 'Patient Name', value: patientOf },
      { header: 'Patient Phone', value: (p) => p.patient_phone ?? '' },
    ],
    cell: (p) => <PrimaryCell name={patientOf(p)} sub={patientSubOf(p)} onOpen={() => onOpen(p)} />,
  },
  {
    id: 'number',
    header: 'Prescription',
    group: 'rx',
    sort: (p) => prescribedOn(p),
    exportAs: [
      { header: 'Prescription', value: numberOf },
      { header: 'Date', value: (p) => formatExportDate(prescribedOn(p)) },
    ],
    cell: (p) => (
      <div className="whitespace-nowrap">
        <div className="font-mono text-xs font-bold text-slate-900">{numberOf(p)}</div>
        <div className="ui-cell-sub">{formatDate(prescribedOn(p))}</div>
      </div>
    ),
  },
  {
    id: 'doctor',
    header: 'Doctor',
    group: 'people',
    sort: (p) => doctorOf(p).toLowerCase(),
    exportAs: [
      { header: 'Doctor', value: doctorOf },
      { header: 'Specialty', value: specialtyOf },
    ],
    cell: (p) => <TwoLineCell main={doctorOf(p)} sub={specialtyOf(p)} />,
  },
  {
    id: 'diagnosis',
    header: 'Diagnosis',
    group: 'rx',
    sort: (p) => diagnosisOf(p).toLowerCase(),
    exportValue: diagnosisOf,
    cell: (p) => (
      <TwoLineCell
        main={diagnosisOf(p)}
        sub={isUpload(p) ? 'Uploaded image' : undefined}
        className="max-w-40 xl:max-w-56 2xl:max-w-80"
      />
    ),
  },
  {
    id: 'medicines',
    header: 'Medicines',
    group: 'rx',
    hideBelow: 'xl',
    sort: medicineCountOf,
    exportAs: [
      { header: 'Medicines', value: medicineCountOf },
      { header: 'Lab Tests', value: labCountOf },
    ],
    cell: (p) => (
      <TwoLineCell main={medicinesLabel(p)} sub={labsLabel(p)} className="whitespace-nowrap" />
    ),
  },
  {
    id: 'follow_up',
    header: 'Follow-up',
    group: 'rx',
    hideBelow: '2xl',
    sort: (p) => p.follow_up_date ?? '',
    exportValue: (p) => formatExportDate(p.follow_up_date ?? null),
    cell: (p) => (
      <TwoLineCell
        main={followUpOf(p)}
        empty="None"
        sub={followUpState(p) ?? undefined}
        className="whitespace-nowrap"
      />
    ),
  },
  {
    id: 'status',
    header: 'Status',
    group: 'rx',
    sort: prescriptionStatusOf,
    exportValue: prescriptionStatusOf,
    cell: (p) => <PrescriptionStatusPill prescription={p} />,
  },
];

export interface PrescriptionActions {
  onOpen: (p: Prescription) => void;
  onDownload: (p: Prescription) => void;
  /** Left out when the prescription cannot be edited by this user. */
  onEdit?: ((p: Prescription) => void) | undefined;
}

const canEdit = (p: Prescription, actions: PrescriptionActions) =>
  Boolean(actions.onEdit) && statusKey(p) === 'active';

export function PrescriptionRowActions({
  prescription: p,
  actions,
}: {
  prescription: Prescription;
  actions: PrescriptionActions;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <RecordAction
        icon={Download}
        label={`Download PDF of prescription for ${patientOf(p)}`}
        text="PDF"
        onClick={() => actions.onDownload(p)}
      />
      {canEdit(p, actions) && (
        <RecordAction
          icon={Pencil}
          label={`Edit prescription for ${patientOf(p)}`}
          onClick={() => actions.onEdit?.(p)}
        />
      )}
    </div>
  );
}

export function PrescriptionCard({
  prescription: p,
  actions,
}: {
  prescription: Prescription;
  actions: PrescriptionActions;
}) {
  return (
    <RecordCard
      testId={`prescription-card-${p.id}`}
      icon={FileText}
      name={patientOf(p)}
      code={numberOf(p)}
      codeLabel="prescription number"
      sub={patientSubOf(p)}
      badge={<PrescriptionStatusPill prescription={p} />}
      details={[
        { label: 'Doctor', value: doctorOf(p), sub: specialtyOf(p) },
        { label: 'Diagnosis', value: diagnosisOf(p) },
        { label: 'Medicines', value: medicinesLabel(p), sub: labsLabel(p) },
        { label: 'Follow-up', value: followUpOf(p) ?? 'None' },
      ]}
      footer={`Prescribed ${formatDate(prescribedOn(p))}`}
      actions={
        <>
          <PrescriptionRowActions prescription={p} actions={actions} />
          {/* The table's rows get View from the list; a card needs its own. */}
          <RecordAction
            icon={Eye}
            label={`View prescription for ${patientOf(p)}`}
            onClick={() => actions.onOpen(p)}
          />
        </>
      }
      onOpen={() => actions.onOpen(p)}
    />
  );
}

/* ── Sections ── */

export type PrescriptionSection = 'list' | 'templates';

const SECTIONS: { id: PrescriptionSection; label: string; icon: LucideIcon }[] = [
  { id: 'list', label: 'Prescriptions List', icon: FileText },
  { id: 'templates', label: 'Template & Layout', icon: Settings },
];

/** The two parts of the page, in the row under the title. */
export function PrescriptionsNav({
  active,
  onChange,
}: {
  active: PrescriptionSection;
  onChange: (section: PrescriptionSection) => void;
}) {
  const activeButton = useRef<HTMLButtonElement>(null);
  // The page starts afresh on a switch: keep the keyboard focus on the tabs.
  useEffect(() => {
    if (document.activeElement === document.body) activeButton.current?.focus();
  }, []);
  return (
    <div
      role="group"
      aria-label="Prescription sections"
      className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-100 px-2.5"
    >
      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          ref={active === id ? activeButton : undefined}
          type="button"
          aria-pressed={active === id}
          onClick={() => onChange(id)}
          className={cx(
            'ui-tap inline-flex h-9 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            active === id
              ? 'border-blue-600 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
