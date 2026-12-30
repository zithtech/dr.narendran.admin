import { App } from 'antd';
import {
  CalendarDays,
  CheckCircle2,
  FileText,
  FileUp,
  FlaskConical,
  Loader2,
  StickyNote,
  TestTube,
  Trash2,
  TriangleAlert,
  UploadCloud,
  UserRound,
} from 'lucide-react';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert, cx } from '../../../components/ui/primitives';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { getUploadSizeError, MAX_UPLOAD_SIZE_MB } from '../../../utils/uploadLimits';
import { medicalRecordsApi } from '../services/medicalRecordsApi';
import type {
  MedicalRecord,
  PrescribedPendingTest,
  RecordListChange,
  RecordListParams,
  UploadMedicalRecordPayload,
} from '../types/medicalRecords';

export interface UploadMedicalRecordModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (newRecord: MedicalRecord & RecordListChange) => void;
  /** Sent with the upload, so its answer brings the list's page and figures. */
  listParams?: RecordListParams | undefined;
  defaultPatient?: { id: string; name: string } | null;
  defaultPrescribedTest?: PrescribedPendingTest | null;
  /** Kept for the callers: every form drawer is teal. */
  teal?: boolean;
}

type Category = 'EXTERNAL' | 'PRESCRIBED';
type Field = 'patient' | 'test' | 'name' | 'date' | 'file';
type PatientOption = Awaited<ReturnType<typeof medicalRecordsApi.searchPatients>>[number];

const CATEGORIES = [
  {
    id: 'EXTERNAL',
    label: 'Medical document',
    text: 'A report, scan or summary from anywhere.',
    icon: FileText,
  },
  {
    id: 'PRESCRIBED',
    label: 'Prescribed lab test',
    text: 'The report of a test a doctor ordered.',
    icon: FlaskConical,
  },
] as const;

const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

function fileProblem(file: File): string | undefined {
  if (!FILE_TYPES.includes(file.type)) return 'Choose a PDF, PNG or JPG file.';
  return getUploadSizeError(file) ?? undefined;
}

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** Today as YYYY-MM-DD in local time. */
const todayDay = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
};

/** Reason and kind of a failed upload; the API sends `error`, older answers `message`. */
function uploadFailure(err: unknown): { text: string | undefined; duplicate: boolean } {
  const response = (
    err as { response?: { status?: number; data?: Record<string, string | undefined> } } | null
  )?.response;
  const text = response?.data?.error ?? response?.data?.message;
  return {
    text,
    duplicate:
      response?.status === 409 ||
      response?.data?.code === 'CONFLICT' ||
      (text ?? '').toLowerCase().includes('duplicate'),
  };
}

/** Mounted afresh each time it opens, so the form always starts empty. */
export const UploadMedicalRecordModal: React.FC<UploadMedicalRecordModalProps> = ({
  open,
  ...props
}) => (open ? <UploadMedicalRecordForm {...props} /> : null);

function UploadMedicalRecordForm({
  onClose,
  onSuccess,
  listParams,
  defaultPatient = null,
  defaultPrescribedTest = null,
}: Omit<UploadMedicalRecordModalProps, 'open' | 'teal'>) {
  const { message } = App.useApp();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(!defaultPatient);
  const [patientId, setPatientId] = useState(defaultPatient?.id ?? '');
  const [category, setCategory] = useState<Category>(
    defaultPrescribedTest ? 'PRESCRIBED' : 'EXTERNAL',
  );
  // The prescribed tests, and whose they are: until they match the patient they are loading.
  const [loadedTests, setLoadedTests] = useState<{
    forId: string;
    items: PrescribedPendingTest[];
  } | null>(null);
  const [testId, setTestId] = useState(defaultPrescribedTest?.id ?? '');
  const [testName, setTestName] = useState(defaultPrescribedTest?.testName ?? '');
  const [reportDate, setReportDate] = useState(todayDay);
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Field errors show after the first try to save, then follow what is typed. */
  const [showErrors, setShowErrors] = useState(false);

  const addPatients = useCallback((found: PatientOption[]) => {
    setPatients((prev) => [
      ...new Map([...prev, ...found].map((p) => [p.id, p] as const)).values(),
    ]);
  }, []);

  const pickAnyPatient = !defaultPatient;
  useEffect(() => {
    if (!pickAnyPatient) return undefined;
    let isCurrent = true;
    void medicalRecordsApi.getAllPatients().then((all) => {
      if (!isCurrent) return;
      addPatients(all);
      setLoadingPatients(false);
    });
    return () => {
      isCurrent = false;
    };
  }, [pickAnyPatient, addPatients]);

  // The first list holds only some patients: typing also looks for others.
  const [patientSearch, setPatientSearch] = useState('');
  useEffect(() => {
    const text = patientSearch.trim();
    if (!text) return undefined;
    const timer = window.setTimeout(() => {
      void medicalRecordsApi.searchPatients(text).then(addPatients, () => undefined);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [patientSearch, addPatients]);

  useEffect(() => {
    if (!patientId) return undefined;
    let isCurrent = true;
    const keep = (items: PrescribedPendingTest[]) => {
      if (isCurrent) setLoadedTests({ forId: patientId, items });
    };
    medicalRecordsApi.getPatientDossier(patientId).then(
      (d) => keep(d.pendingPrescribedTests),
      () => keep([]),
    );
    return () => {
      isCurrent = false;
    };
  }, [patientId]);

  const testsReady = loadedTests?.forId === patientId;
  const loaded = testsReady ? loadedTests.items : [];
  const tests =
    defaultPrescribedTest &&
    patientId === defaultPatient?.id &&
    !loaded.some((t) => t.id === defaultPrescribedTest.id)
      ? [defaultPrescribedTest, ...loaded]
      : loaded;

  const problems: Partial<Record<Field, string>> = {
    ...(patientId ? {} : { patient: 'Choose the patient.' }),
    ...(category === 'PRESCRIBED' && !testId ? { test: 'Choose the prescribed test.' } : {}),
    ...(testName.trim() ? {} : { name: 'Record / test name is required.' }),
    ...(reportDate ? {} : { date: 'Report date is required.' }),
    ...(file ? {} : { file: 'Choose the document to upload.' }),
  };
  const errorOf = (field: Field) =>
    (field === 'file' ? fileError : undefined) ?? (showErrors ? problems[field] : undefined);

  /** A changed record is checked for duplicates again. */
  const clearDuplicate = () => {
    setDuplicate(null);
    setAllowDuplicate(false);
  };

  const chooseFile = (next: File | undefined) => {
    if (!next) return;
    const problem = fileProblem(next);
    setFileError(problem);
    if (!problem) {
      setFile(next);
      clearDuplicate();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const first = (['patient', 'test', 'name', 'date', 'file'] as const).find((f) => problems[f]);
    if (first || !file) {
      setShowErrors(true);
      const field = formRef.current?.querySelector(`[data-field="${first ?? 'file'}"]`);
      field?.scrollIntoView?.({ block: 'center' });
      field
        ?.querySelector<HTMLElement>('button, input:not([type="file"]), select')
        ?.focus({ preventScroll: true });
      return;
    }
    const payload: UploadMedicalRecordPayload = {
      file,
      patientId,
      testName: testName.trim(),
      reportDate,
      isExternal: category === 'EXTERNAL',
      allowDuplicate,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(category === 'PRESCRIBED' ? { prescriptionLabTestId: testId } : {}),
    };
    setSaving(true);
    setError(null);
    try {
      const created = await medicalRecordsApi.uploadMedicalRecord(payload, listParams);
      void message.success(`Medical record for "${created.testName}" uploaded successfully`);
      onSuccess(created);
      onClose();
    } catch (err: unknown) {
      const failure = uploadFailure(err);
      if (failure.duplicate) {
        setDuplicate(
          failure.text ??
            'A document with the same file or test name already exists for this patient.',
        );
      } else {
        setError(failure.text ?? 'Failed to upload medical record');
      }
      formRef.current?.querySelector('.ui-modal-body')?.scrollTo?.({ top: 0 });
    } finally {
      setSaving(false);
    }
  };

  const uploadAnyway = duplicate !== null && allowDuplicate;

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer"
      title={
        <FormDrawerTitle
          icon={<UploadCloud size={19} />}
          title="Upload Medical Record"
          subtitle={
            defaultPatient
              ? `${defaultPatient.name} · add a report or document`
              : "Add a report or document to a patient's records"
          }
        />
      }
    >
      <form
        ref={formRef}
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
      >
        <div className="ui-modal-body">
          {error && <Alert>{error}</Alert>}
          {duplicate && (
            <div className="ui-form-warning" role="alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <div>
                <strong>This record may already exist</strong>
                <p>{duplicate}</p>
                <label>
                  <input
                    type="checkbox"
                    className="ui-checkbox"
                    checked={allowDuplicate}
                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                  />
                  Upload it anyway, as a copy or a revised record
                </label>
              </div>
            </div>
          )}

          <FormDrawerSection icon={<UserRound size={13} />} title="Patient and category">
            {defaultPatient ? (
              <div className="ui-form-file">
                <UserRound size={14} aria-hidden="true" />
                <span>Patient</span>
                <strong title={defaultPatient.name}>{defaultPatient.name}</strong>
              </div>
            ) : (
              <div data-field="patient">
                <FormDrawerField
                  label="Patient"
                  htmlFor={`${uid}-patient`}
                  required
                  error={errorOf('patient')}
                >
                  <SearchableSelect
                    id={`${uid}-patient`}
                    aria-label="Patient"
                    isSet={false}
                    value={patientId}
                    onChange={(id) => {
                      setPatientId(id);
                      setTestId('');
                      clearDuplicate();
                    }}
                    onSearchChange={setPatientSearch}
                    options={patients.map((p) => ({
                      value: p.id,
                      label: p.name,
                      sublabel: p.phone ?? undefined,
                      extraSearchTerms: p.email ? [p.email] : undefined,
                    }))}
                    loading={loadingPatients}
                    placeholder="Select a patient"
                    searchPlaceholder="Search name or phone…"
                    emptyText="No patients found"
                  />
                </FormDrawerField>
              </div>
            )}
            <div className="ui-form-grid" role="group" aria-label="Record category">
              {CATEGORIES.map(({ id, label, text, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className="ui-form-status"
                  aria-pressed={category === id}
                  onClick={() => {
                    setCategory(id);
                    if (id === 'EXTERNAL') setTestId('');
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>
                    <strong>{label}</strong>
                    <span>{text}</span>
                  </span>
                  {category === id && <CheckCircle2 size={16} aria-hidden="true" />}
                </button>
              ))}
            </div>
            {category === 'PRESCRIBED' && (
              <div data-field="test">
                <FormDrawerField
                  label="Prescribed test"
                  htmlFor={`${uid}-test`}
                  required
                  error={errorOf('test')}
                  hint={
                    !patientId
                      ? 'Choose the patient first.'
                      : testsReady && tests.length === 0
                        ? 'No lab tests are prescribed for this patient.'
                        : undefined
                  }
                >
                  <SearchableSelect
                    id={`${uid}-test`}
                    aria-label="Prescribed test"
                    isSet={false}
                    value={testId}
                    onChange={(id) => {
                      setTestId(id);
                      const test = tests.find((t) => t.id === id);
                      if (test) setTestName(test.testName);
                      clearDuplicate();
                    }}
                    options={tests.map((t) => ({
                      value: t.id,
                      label: t.testName,
                      sublabel: [
                        t.status === 'Uploaded' ? 'Already uploaded' : 'Pending upload',
                        t.doctorName,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    }))}
                    disabled={!patientId}
                    loading={Boolean(patientId) && !testsReady}
                    placeholder="Select a prescribed test"
                    searchPlaceholder="Search tests…"
                    emptyText="No prescribed tests"
                  />
                </FormDrawerField>
              </div>
            )}
          </FormDrawerSection>

          <FormDrawerSection icon={<FileText size={13} />} title="Document information">
            <div className="ui-form-grid">
              <div data-field="name">
                <FormDrawerField
                  label="Record / test name"
                  htmlFor={`${uid}-name`}
                  required
                  icon={<TestTube size={15} />}
                  error={errorOf('name')}
                >
                  <input
                    id={`${uid}-name`}
                    type="text"
                    className="ui-input"
                    aria-required="true"
                    aria-invalid={Boolean(errorOf('name'))}
                    aria-describedby={errorOf('name') && `${uid}-name-note`}
                    placeholder="e.g. Complete Blood Count (CBC)"
                    value={testName}
                    onChange={(e) => {
                      setTestName(e.target.value);
                      clearDuplicate();
                    }}
                    maxLength={255}
                  />
                </FormDrawerField>
              </div>
              <div data-field="date">
                <FormDrawerField
                  label="Clinical / report date"
                  htmlFor={`${uid}-date`}
                  required
                  icon={<CalendarDays size={15} />}
                  hint="When the test or examination was done."
                  error={errorOf('date')}
                >
                  <input
                    id={`${uid}-date`}
                    type="date"
                    className="ui-input"
                    aria-required="true"
                    aria-invalid={Boolean(errorOf('date'))}
                    aria-describedby={`${uid}-date-note`}
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                  />
                </FormDrawerField>
              </div>
            </div>

            <div data-field="file">
              <FormDrawerField
                label="Document file"
                htmlFor={`${uid}-file`}
                required
                error={errorOf('file')}
              >
                <input
                  ref={fileInputRef}
                  id={`${uid}-file`}
                  type="file"
                  hidden
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    chooseFile(e.target.files?.[0]);
                    // So that choosing the same file again is noticed.
                    e.target.value = '';
                  }}
                />
                {file ? (
                  <div className="ui-form-file">
                    <FileText size={14} aria-hidden="true" />
                    <strong className="ml-0! flex-1" title={file.name}>
                      {file.name}
                    </strong>
                    <span>{fileSize(file.size)}</span>
                    <button
                      type="button"
                      className="ui-tap inline-flex cursor-pointer items-center rounded-md p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      onClick={() => {
                        setFile(null);
                        clearDuplicate();
                      }}
                      aria-label={`Remove ${file.name}`}
                      title="Remove file"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={cx('ui-form-drop', dragging && 'is-over')}
                    aria-describedby={errorOf('file') && `${uid}-file-note`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      chooseFile(e.dataTransfer.files[0]);
                    }}
                  >
                    <FileUp size={20} aria-hidden="true" />
                    <strong>Click to choose a file, or drop it here</strong>
                    <span>PDF, PNG or JPG, up to {MAX_UPLOAD_SIZE_MB} MB</span>
                  </button>
                )}
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<StickyNote size={13} />} title="Clinical notes">
            <FormDrawerField
              label="Notes / remarks"
              htmlFor={`${uid}-notes`}
              icon={<StickyNote size={15} />}
              hint="Optional observations or impressions."
            >
              <textarea
                id={`${uid}-notes`}
                rows={3}
                className="ui-textarea"
                aria-describedby={`${uid}-notes-note`}
                placeholder="Enter clinical notes or remarks…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FormDrawerField>
          </FormDrawerSection>
        </div>

        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">Fields marked * are required.</span>
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
              {saving ? 'Uploading…' : uploadAnyway ? 'Upload anyway' : 'Upload record'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export const UploadMedicalRecordDrawer = UploadMedicalRecordModal;
