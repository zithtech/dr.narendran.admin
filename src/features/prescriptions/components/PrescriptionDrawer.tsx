import {
  Activity,
  ClipboardList,
  Download,
  FileText,
  FlaskConical,
  Pencil,
  Pill,
  Printer,
  Send,
  User,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { CopyableCode } from '../../../components/ui/CopyableCode';
import { phoneRow, type ProfileRowData } from '../../../components/ui/ProfileDrawer';
import { type AttentionItem, SectionDrawer } from '../../../components/ui/SectionDrawer';
import { filled, formatDate, titleCase } from '../../../lib/format';
import { REFERRAL_URGENCY_LABELS } from '../../patient_referrals/api/patientReferralsApi';
import type { Prescription } from '../api/prescriptionsApi';
import { followUpDue } from '../lib/prescriptionStats';
import {
  doctorOf,
  numberOf,
  patientOf,
  prescribedOn,
  prescriptionStatusOf,
  PrescriptionStatusPill,
} from './PrescriptionListParts';
import {
  PrescriptionLetterheadPreview,
  usePrescriptionDocumentPreview,
} from './ViewPrescriptionModal';

const join = (...parts: (string | null | undefined)[]) =>
  parts
    .map((p) => filled(p ?? undefined))
    .filter(Boolean)
    .join(' · ');

/** The width the letterhead is laid out for, as in the full preview. */
const PAGE_WIDTH = 820;

/** Shrinks the A4 letterhead to the card's width, so none of the page is cut off. */
function FitToWidth({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? PAGE_WIDTH;
      setScale(Math.min(1, width / PAGE_WIDTH));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="w-full overflow-hidden">
      <div style={{ width: PAGE_WIDTH, zoom: scale }}>{children}</div>
    </div>
  );
}

/** "120/80" and the like, or nothing; numbers get their unit. */
const withUnit = (value: number | string | null | undefined, unit: string) =>
  value === null || value === undefined || value === '' ? undefined : `${value} ${unit}`;

/**
 * A prescription of the Prescriptions page: details, patient, vitals, what was prescribed and
 * the letterhead as it prints. The full prescription loads when it opens.
 */
export function PrescriptionDrawer({
  prescription,
  onClose,
  onEdit,
}: {
  prescription: Prescription;
  onClose: () => void;
  /** Left out when the user may not edit prescriptions. */
  onEdit?: ((p: Prescription) => void) | undefined;
}) {
  const {
    activeRx,
    renderedHtml,
    downloadingPdf,
    iframeHeight,
    iframeRef,
    handleDownloadPdf,
    handlePrint,
    handleIframeLoad,
  } = usePrescriptionDocumentPreview(prescription, true);
  const rx = activeRx ?? prescription;

  const medicines = rx.medicines ?? [];
  const labs = rx.lab_tests ?? [];
  const referrals = (rx.referrals ?? []).filter((r) => r.status !== 'CANCELLED');
  const v = rx.vitals ?? {};
  const vitals: ProfileRowData[] = [
    {
      label: 'Blood pressure',
      value: filled(v.blood_pressure ?? rx.patient_blood_pressure ?? undefined),
    },
    { label: 'Blood sugar', value: filled(v.blood_sugar ?? rx.patient_blood_sugar ?? undefined) },
    {
      label: 'Temperature',
      value: filled(v.body_temperature ?? rx.patient_body_temperature ?? undefined),
    },
    { label: 'Height', value: withUnit(v.height_cm ?? rx.patient_height_cm, 'cm') },
    { label: 'Weight', value: withUnit(v.weight_kg ?? rx.patient_weight_kg, 'kg') },
    { label: 'BMI', value: filled(v.bmi ?? undefined) },
    { label: 'Blood group', value: filled(v.blood_group ?? rx.patient_blood_group ?? undefined) },
  ].map((row) => ({ ...row, empty: 'Not recorded' }));
  const recorded = vitals.filter((row) => row.value !== undefined).length;
  const isActive = (rx.status || '').toLowerCase() === 'active';
  const canEdit = isActive && onEdit;
  const edit = canEdit ? () => onEdit(rx) : undefined;
  const isUpload = (rx.prescription_type ?? '').toLowerCase() === 'upload';
  const due = followUpDue(rx);

  const attention: AttentionItem[] = [];
  if (due === 'overdue') attention.push({ label: 'Follow-up is overdue' });
  if (due === 'soon') attention.push({ label: 'Follow-up is due this week' });
  if (!isUpload && medicines.length === 0 && labs.length === 0)
    attention.push({
      label: 'Nothing prescribed',
      action: edit && { label: 'Add medicines', onClick: edit },
    });
  if (!filled(rx.diagnosis))
    attention.push({
      label: 'No diagnosis',
      action: edit && { label: 'Add diagnosis', onClick: edit },
    });
  if (recorded === 0)
    attention.push({
      label: 'No vitals recorded',
      action: edit && { label: 'Add vitals', onClick: edit },
    });

  return (
    <SectionDrawer
      onClose={onClose}
      label="Prescription"
      name={patientOf(rx)}
      status={{ label: prescriptionStatusOf(rx), active: isActive }}
      facts={[
        <CopyableCode key="number" code={numberOf(rx)} label="prescription number" />,
        formatDate(prescribedOn(rx)),
        doctorOf(rx),
      ]}
      actions={
        <>
          {edit && (
            <button type="button" className="sd-btn is-primary" onClick={edit}>
              <Pencil size={15} aria-hidden="true" />
              Edit prescription
            </button>
          )}
          <button
            type="button"
            className={edit ? 'sd-btn' : 'sd-btn is-primary'}
            disabled={downloadingPdf}
            onClick={() => {
              void handleDownloadPdf();
            }}
          >
            <Download size={15} aria-hidden="true" />
            {downloadingPdf ? 'Downloading…' : 'Download PDF'}
          </button>
          <button type="button" className="sd-btn" onClick={handlePrint}>
            <Printer size={15} aria-hidden="true" />
            Print
          </button>
        </>
      }
      summary={{
        title: patientOf(rx),
        lines: [
          `${numberOf(rx)} · ${prescriptionStatusOf(rx)}`,
          `${medicines.length} ${medicines.length === 1 ? 'medicine' : 'medicines'}${
            labs.length ? ` · ${labs.length} ${labs.length === 1 ? 'lab test' : 'lab tests'}` : ''
          }`,
        ],
      }}
      attention={attention}
      sections={[
        {
          id: 'overview',
          nav: 'Overview',
          title: 'Prescription details',
          icon: FileText,
          rows: [
            { label: 'Number', value: numberOf(rx) },
            { label: 'Date', value: formatDate(prescribedOn(rx)) },
            { label: 'Status', value: <PrescriptionStatusPill prescription={rx} /> },
            {
              label: 'Doctor',
              value: doctorOf(rx),
              sub: filled(rx.doctor?.specialization ?? rx.doctor?.specialty),
            },
            { label: 'Type', value: isUpload ? 'Uploaded prescription' : 'Written in the app' },
            { label: 'Appointment', value: rx.appointment_id ? 'Linked to a visit' : 'Not linked' },
          ],
        },
        {
          id: 'patient',
          nav: 'Patient',
          title: 'Patient',
          icon: User,
          rows: [
            { label: 'Name', value: patientOf(rx) },
            { label: 'Patient ID', value: filled(rx.patient_code) },
            phoneRow(rx.patient_phone),
            { label: 'Gender', value: rx.patient_gender && titleCase(rx.patient_gender) },
            { label: 'Date of birth', value: rx.patient_dob && formatDate(rx.patient_dob) },
          ],
        },
        {
          id: 'vitals',
          nav: 'Vitals',
          title: 'Vitals',
          icon: Activity,
          count: recorded,
          rows: vitals,
        },
        {
          id: 'diagnosis',
          nav: 'Diagnosis',
          title: 'Diagnosis & follow-up',
          icon: ClipboardList,
          rows: [
            { label: 'Diagnosis', value: filled(rx.diagnosis), empty: 'No diagnosis' },
            { label: 'Notes', value: filled(rx.additional_notes), empty: 'No notes' },
            {
              label: 'Follow-up',
              value: rx.follow_up_date ? formatDate(rx.follow_up_date) : undefined,
              empty: 'No follow-up',
              sub:
                due === 'overdue'
                  ? 'Overdue'
                  : due === 'soon'
                    ? 'Due this week'
                    : rx.follow_up_days
                      ? `In ${rx.follow_up_days} days`
                      : undefined,
            },
          ],
        },
        {
          id: 'medicines',
          nav: 'Medicines',
          title: `Medicines (${medicines.length})`,
          icon: Pill,
          count: medicines.length,
          rows: medicines.map((m) => ({
            label: join(m.medicine_name, m.strength),
            value: join(m.dosage, m.frequency, m.duration) || undefined,
            empty: 'No dosage given',
            sub:
              join(m.food_instruction && titleCase(m.food_instruction), m.instructions) ||
              undefined,
          })),
          children:
            medicines.length === 0 ? (
              <p className="m-0">
                {isUpload
                  ? 'The medicines are on the uploaded prescription.'
                  : 'No medicines prescribed.'}
              </p>
            ) : undefined,
        },
        {
          id: 'labs',
          nav: 'Lab tests',
          title: `Lab tests (${labs.length})`,
          icon: FlaskConical,
          count: labs.length,
          rows: labs.map((l) => ({
            label: l.test_name,
            value: filled(l.lab_name),
            empty: 'Any lab',
            sub: join(l.lab_city, l.instructions) || undefined,
          })),
          children: labs.length === 0 ? <p className="m-0">No lab tests prescribed.</p> : undefined,
        },
        ...(referrals.length > 0
          ? [
              {
                id: 'referrals',
                nav: 'Referrals',
                title: `Referrals (${referrals.length})`,
                icon: Send,
                count: referrals.length,
                rows: referrals.map((r) => ({
                  label: r.target_name,
                  value: REFERRAL_URGENCY_LABELS[r.urgency],
                  sub: join(r.specialty, r.reason) || undefined,
                })),
              },
            ]
          : []),
        {
          id: 'letterhead',
          nav: 'Letterhead',
          title: 'Letterhead',
          icon: FileText,
          children: (
            <FitToWidth>
              <PrescriptionLetterheadPreview
                renderedHtml={renderedHtml}
                downloadingPdf={downloadingPdf}
                iframeHeight={iframeHeight}
                iframeRef={iframeRef}
                onPrint={handlePrint}
                onDownloadPdf={handleDownloadPdf}
                onIframeLoad={handleIframeLoad}
                showRibbon={false}
              />
            </FitToWidth>
          ),
        },
      ]}
    />
  );
}
