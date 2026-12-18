import { App } from 'antd';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  FlaskConical,
  Pill,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { patientPortalApi } from '../../api/patientPortalApi';
import { StatusPill } from '../../components/ui/CommonTable';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { Badge } from '../../components/ui/primitives';
import { ProfileSection } from '../../components/ui/ProfileDrawer';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import {
  type Prescription,
  prescriptionsApi,
} from '../../features/prescriptions/api/prescriptionsApi';
import ViewPrescriptionModal from '../../features/prescriptions/components/ViewPrescriptionModal';
import { usePortalList } from '../../hooks/usePortalList';
import { titleCase } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

function getStatusTone(status: string): 'green' | 'blue' | 'red' | 'gray' {
  const s = (status || '').toLowerCase();
  if (s === 'active') return 'green';
  if (s === 'completed') return 'blue';
  if (s === 'cancelled') return 'red';
  return 'gray';
}

const numberOf = (r: Prescription) =>
  [r.prescription_number].find(Boolean) ?? r.id.slice(0, 8).toUpperCase();
const doctorOf = (r: Prescription) => r.doctor?.name || 'Dr. Narendran';
const specialtyOf = (r: Prescription) =>
  [r.doctor?.specialization, r.doctor?.specialty].find(Boolean) ?? 'General Medicine';
const diagnosisOf = (r: Prescription) =>
  [r.diagnosis, r.additional_notes].find(Boolean) ?? 'General Consultation';
const medicineCount = (r: Prescription) => r.medicines?.length || r.medicines_count || 0;
const labCount = (r: Prescription) => Math.max(r.lab_tests?.length ?? 0, r.lab_tests_count ?? 0);
const statusOf = (r: Prescription) => (r.status || '').toLowerCase();

const FACETS: Facet<Prescription>[] = [
  {
    id: 'status',
    label: 'Statuses',
    allLabel: 'All statuses',
    quick: true,
    value: statusOf,
    optionLabel: titleCase,
  },
  { id: 'doctor', label: 'Doctors', allLabel: 'All doctors', value: doctorOf },
];

/** The figures above the list. They cover every prescription, whatever is filtered. */
function prescriptionStats(list: Prescription[]): StatItem[] {
  const today = new Date().toISOString().slice(0, 10);
  const followUps = list
    .filter((r) => statusOf(r) === 'active' && r.follow_up_date && r.follow_up_date >= today)
    .map((r) => String(r.follow_up_date))
    .sort();
  return [
    {
      id: 'total',
      label: 'Prescriptions',
      value: list.length,
      note: 'Issued for you by your doctors',
      icon: FileText,
    },
    {
      id: 'active',
      label: 'Active',
      value: list.filter((r) => statusOf(r) === 'active').length,
      note: 'Treatment in progress',
      icon: CheckCircle2,
    },
    {
      id: 'completed',
      label: 'Completed',
      value: list.filter((r) => statusOf(r) === 'completed').length,
      note: 'Courses you have finished',
      icon: ClipboardCheck,
    },
    {
      id: 'medicines',
      label: 'Medicines',
      value: list.reduce((sum, r) => sum + medicineCount(r), 0),
      note: 'Across all prescriptions',
      icon: Pill,
    },
    {
      id: 'labs',
      label: 'Lab tests',
      value: list.reduce((sum, r) => sum + labCount(r), 0),
      note: 'Ordered by your doctors',
      icon: FlaskConical,
    },
    {
      id: 'followups',
      label: 'Follow-ups due',
      value: followUps.length,
      note: followUps[0] ? `Next on ${followUps[0]}` : 'No follow-up booked',
      icon: CalendarClock,
      tone: followUps.length > 0 ? 'attention' : 'accent',
    },
  ];
}

export default function PatientPrescriptionsPage() {
  const { message } = App.useApp();
  const [viewingPrescription, setViewingPrescription] = useState<Prescription | null>(null);

  const loadPrescriptions = useCallback(() => patientPortalApi.getMyPrescriptions(), []);
  const resource = usePortalList(loadPrescriptions, 'your prescriptions');
  const stats = useMemo(() => prescriptionStats(resource.items), [resource.items]);

  const handleDownload = useCallback(
    async (id: string) => {
      const hideLoading = message.loading('Downloading prescription PDF...', 0);
      try {
        await prescriptionsApi.downloadPdf(id);
      } catch (err: unknown) {
        void message.error(getErrorMessage(err, 'Failed to download prescription PDF.'));
      } finally {
        hideLoading();
      }
    },
    [message],
  );

  const columns: Column<Prescription>[] = [
    {
      id: 'number',
      header: 'Prescription',
      hideable: false,
      sort: (r) => r.prescription_date || r.created_at || r.id,
      exportAs: [
        { header: 'Prescription', value: numberOf },
        { header: 'Date', value: (r) => r.prescription_date },
      ],
      cell: (r) => (
        <div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewingPrescription(r);
            }}
            className="cursor-pointer font-mono text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline"
          >
            #{numberOf(r)}
          </button>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
            <Calendar size={11} className="text-slate-400" aria-hidden="true" />
            <span>{r.prescription_date}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'doctor',
      header: 'Doctor',
      sort: (r) => doctorOf(r).toLowerCase(),
      exportAs: [
        { header: 'Doctor', value: doctorOf },
        { header: 'Specialty', value: specialtyOf },
      ],
      cell: (r) => (
        <div>
          <div className="font-medium text-slate-900">{doctorOf(r)}</div>
          <div className="ui-cell-sub">{specialtyOf(r)}</div>
        </div>
      ),
    },
    {
      id: 'diagnosis',
      header: 'Diagnosis & medicines',
      sort: (r) => diagnosisOf(r).toLowerCase(),
      exportAs: [
        { header: 'Diagnosis', value: diagnosisOf },
        { header: 'Medicines', value: medicineCount },
        { header: 'Lab tests', value: labCount },
      ],
      cell: (r) => (
        <div>
          <div className="max-w-[280px] truncate font-medium text-slate-800" title={diagnosisOf(r)}>
            {diagnosisOf(r)}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <Badge tone="blue">
              <span className="inline-flex items-center gap-1">
                <Pill size={11} aria-hidden="true" />
                {medicineCount(r)} {medicineCount(r) === 1 ? 'medicine' : 'medicines'}
              </span>
            </Badge>
            {labCount(r) > 0 && (
              <Badge tone="neutral">
                {labCount(r)} {labCount(r) === 1 ? 'lab test' : 'lab tests'}
              </Badge>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'followup',
      header: 'Follow-up',
      hideBelow: 'lg',
      sort: (r) => r.follow_up_date ?? '',
      exportValue: (r) => r.follow_up_date,
      cell: (r) =>
        r.follow_up_date ? (
          <span className="text-xs text-slate-700">{r.follow_up_date}</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      id: 'status',
      header: 'Status',
      sort: (r) => r.status,
      exportValue: (r) => titleCase(r.status),
      cell: (r) => <StatusPill label={titleCase(r.status)} tone={getStatusTone(r.status)} />,
    },
  ];

  return (
    <>
      <DataView<Prescription>
        prefsKey="patient-prescriptions"
        layout="workspace"
        accent="teal"
        summary={
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Prescription summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="My Prescriptions"
        subtitle="View your prescriptions, prescribed medicines, lab tests, and download official PDFs."
        icon={FileText}
        noun="prescription"
        nounPlural="prescriptions"
        resource={resource}
        searchPlaceholder="Search prescription #, doctor, diagnosis, or medicine…"
        searchFields={(r) => [
          r.id,
          r.prescription_number,
          doctorOf(r),
          specialtyOf(r),
          r.diagnosis,
          r.additional_notes,
          ...(r.medicines ?? []).flatMap((m) => [m.medicine_name, m.generic_name]),
        ]}
        facets={FACETS}
        dateOf={(r) => r.prescription_date || r.created_at}
        dateLabel="Issued"
        columns={columns}
        canCreate={false}
        canUpdate={false}
        canDelete={false}
        nameOf={(r) => `#${numberOf(r)}`}
        // The Client Portals look; the letterhead opens from the drawer or the number.
        view="drawer"
        viewProfile={(r) => ({
          name: `#${numberOf(r)}`,
          sub: `${doctorOf(r)} · ${r.prescription_date}`,
          status: { label: titleCase(r.status), active: statusOf(r) === 'active' },
        })}
        viewOpenLabel="View Prescription"
        viewExtra={(r) => (
          <ProfileSection
            title="Medicines"
            extra={
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => {
                  void handleDownload(r.id);
                }}
              >
                <Download size={12} aria-hidden="true" /> Download PDF
              </button>
            }
            rows={(r.medicines ?? []).map((m, i) => ({
              label: [m.medicine_name, m.generic_name].find(Boolean) ?? `Medicine ${i + 1}`,
              mark: 'Rx',
              value: [m.dosage, m.frequency, m.duration].filter(Boolean).join(' · '),
              empty: 'As directed',
            }))}
          >
            {(r.medicines ?? []).length === 0 && (
              <p className="m-0 text-xs text-slate-500">No medicines on this prescription.</p>
            )}
          </ProfileSection>
        )}
        onRowClick={setViewingPrescription}
        emptyTitle="No prescriptions yet"
        emptyHint="Prescriptions issued for you by your doctor will appear here."
        rowActions={(r) => (
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-100"
              onClick={(e) => {
                e.stopPropagation();
                void handleDownload(r.id);
              }}
              title="Download PDF"
              aria-label="Download PDF"
            >
              <Download size={12} aria-hidden="true" /> PDF
            </button>
          </div>
        )}
        minTableWidth={760}
      />

      {/* The Create Prescription module's own view and letterhead template */}
      <ViewPrescriptionModal
        prescription={viewingPrescription}
        open={Boolean(viewingPrescription)}
        onClose={() => setViewingPrescription(null)}
      />
    </>
  );
}
