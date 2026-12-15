import {
  Button,
  ConfigProvider,
  DatePicker,
  Form,
  Input,
  message,
  Popconfirm,
  Select,
  Tabs,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import {
  Activity,
  Calendar,
  Download,
  FileText,
  Loader2,
  MapPin,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Stethoscope,
  Trash2,
  Upload as UploadIcon,
  User,
  UserPen,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import {
  type CreatePreviousVisitPayload,
  type ExistingPatientDetailResponse,
  existingPatientsApi,
  type PatientMedicalDocument,
  type PatientPreviousVisit,
} from '../api/existingPatientsApi';
import { formatDate, formatPatientAge, titleCase } from '../lib/format';
import { ExistingPatientFields } from './ExistingPatientFields';
import { DEPARTMENTS, DOCUMENT_TYPES, FORM_THEME, requiredMark } from './existingPatientForm';
import { StatusPill } from './ui/CommonTable';
import { FormDrawerSection, FormDrawerTitle } from './ui/FormDrawerParts';
import { Modal } from './ui/Modal';
import { Badge } from './ui/primitives';

export interface ExistingPatientDrawerProps {
  patientId: string | null;
  open: boolean;
  onClose: () => void;
  onRefreshList?: () => void;
  mode?: 'view' | 'edit';
  initialTab?: 'basic' | 'visits';
  autoOpenAddVisit?: boolean;
}

const iconButton =
  'ui-tap inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors disabled:cursor-not-allowed disabled:opacity-60';

/** Label over value, two per line; what is missing reads as a dash. */
function Details({ items }: { items: [label: string, value: string | null | undefined][] }) {
  return (
    <dl className="row-view-list">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ? value : <span className="ui-muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function DocumentRow({
  doc,
  downloading,
  onDownload,
  onDelete,
}: {
  doc: PatientMedicalDocument;
  downloading: boolean;
  onDownload: () => void;
  onDelete: () => Promise<void>;
}) {
  const name = doc.title || doc.file_name;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
      <FileText size={14} className="shrink-0 text-blue-600" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold text-slate-900" title={name}>
          {name}
        </div>
        <div className="truncate text-[11px] text-slate-500">
          {[doc.document_type, doc.document_date && formatDate(doc.document_date)]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      <button
        type="button"
        className={`${iconButton} hover:bg-blue-50 hover:text-blue-600`}
        disabled={downloading}
        onClick={onDownload}
        aria-label={`Download ${name}`}
        title="Download"
      >
        {downloading ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <Download size={13} aria-hidden="true" />
        )}
      </button>
      <Popconfirm
        title="Delete this medical document?"
        onConfirm={onDelete}
        okText="Delete"
        okButtonProps={{ danger: true }}
      >
        <button
          type="button"
          className={`${iconButton} hover:bg-rose-50 hover:text-rose-600`}
          aria-label={`Delete ${name}`}
          title="Delete"
        >
          <Trash2 size={13} aria-hidden="true" />
        </button>
      </Popconfirm>
    </div>
  );
}

function VisitItem({
  visit: v,
  number,
  isLatest,
  documents,
  onEdit,
  onDelete,
}: {
  visit: PatientPreviousVisit;
  /** 1 for the oldest visit. */
  number: number;
  isLatest: boolean;
  documents: ReactNode[] | undefined;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const date = formatDate(v.visit_date);
  const notes = (
    [
      ['Diagnosis', v.diagnosis],
      ['Symptoms / Complaints', v.symptoms],
      ['Treatment Details', v.treatment_details],
      ['Consultation Notes', v.consultation_notes],
    ] as [string, string | null][]
  ).filter(([, value]) => value);
  return (
    <li className={isLatest ? 'is-latest' : undefined}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-[13px] font-semibold text-slate-900">{date}</strong>
            {isLatest ? (
              <StatusPill label="Most recent" tone="green" />
            ) : (
              <span className="text-[11px] text-slate-500">Visit #{number}</span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>
              {v.doctor_name
                ? `Dr. ${titleCase(v.doctor_name.replace(/^Dr\.?\s*/i, ''))}`
                : 'Doctor not specified'}
            </span>
            {v.department && <Badge tone="neutral">{v.department}</Badge>}
          </div>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className={`${iconButton} hover:bg-blue-50 hover:text-blue-600`}
            onClick={onEdit}
            aria-label={`Edit the visit of ${date}`}
            title="Edit visit"
          >
            <Pencil size={13} aria-hidden="true" />
          </button>
          <Popconfirm
            title="Delete visit record?"
            description="Are you sure you want to delete this historical visit?"
            onConfirm={onDelete}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <button
              type="button"
              className={`${iconButton} hover:bg-rose-50 hover:text-rose-600`}
              aria-label={`Delete the visit of ${date}`}
              title="Delete visit"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </Popconfirm>
        </div>
      </div>
      {notes.length > 0 && (
        <div className="mt-2.5 border-t border-slate-100 pt-2.5">
          <Details items={notes} />
        </div>
      )}
      {documents && documents.length > 0 && <div className="mt-2.5 space-y-1.5">{documents}</div>}
    </li>
  );
}

export function ExistingPatientDrawer({
  patientId,
  open,
  onClose,
  onRefreshList,
  mode = 'view',
  initialTab = 'basic',
  autoOpenAddVisit = false,
}: ExistingPatientDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ExistingPatientDetailResponse | null>(null);

  // Active Tab state: 'basic' (Basic Details), 'visits' (Previous Visit), 'documents' (Medical History)
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [isEditing, setIsEditing] = useState<boolean>(mode === 'edit');

  // Edit Patient Form
  const [patientForm] = Form.useForm();
  const [isUpdatingPatient, setIsUpdatingPatient] = useState(false);

  // Add / Edit Visit Modal with embedded document upload
  const [isVisitModalOpen, setIsVisitModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState<PatientPreviousVisit | null>(null);
  const [visitForm] = Form.useForm();
  const [isSubmittingVisit, setIsSubmittingVisit] = useState(false);
  const [uploadDocType, setUploadDocType] = useState('Previous Prescription');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const fillPatientForm = (patient: ExistingPatientDetailResponse['patient']) => {
    const dob = patient.date_of_birth ? dayjs(patient.date_of_birth) : null;
    patientForm.setFieldsValue({
      ...patient,
      date_of_birth: dob,
      age: dob ? dayjs().diff(dob, 'year') : null,
    });
  };

  const startEditing = () => {
    setIsEditing(true);
    setActiveTab('basic');
  };
  /** Back to the details, dropping what was typed. */
  const cancelEditing = () => {
    if (data) fillPatientForm(data.patient);
    setIsEditing(false);
  };

  const loadPatientData = async (id: string, shouldOpenVisitModal = false) => {
    setLoading(true);
    try {
      const res = await existingPatientsApi.getById(id);
      // Sort visits chronologically descending (newest visit first)
      const sortedVisits = [...(res.previous_visits || [])].sort(
        (a, b) => dayjs(b.visit_date).valueOf() - dayjs(a.visit_date).valueOf(),
      );
      setData({ ...res, previous_visits: sortedVisits });

      fillPatientForm(res.patient);

      if (shouldOpenVisitModal) {
        setEditingVisit(null);
        visitForm.resetFields();
        visitForm.setFieldsValue({ visit_date: dayjs() });
        setIsVisitModalOpen(true);
      }
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to load patient details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (patientId && open) {
      setIsEditing(mode === 'edit');
      setActiveTab(initialTab);
      void loadPatientData(patientId, autoOpenAddVisit);
    } else {
      setData(null);
    }
  }, [patientId, open, mode, initialTab, autoOpenAddVisit]);

  // Update Patient Basic Details
  const handleUpdatePatient = async () => {
    if (!patientId) return;
    try {
      const values = await patientForm.validateFields();
      setIsUpdatingPatient(true);
      // Every field is sent: an emptied field goes as null so the stored value
      // is cleared (undefined would be dropped from the JSON and change nothing).
      await existingPatientsApi.update(patientId, {
        name: values.name.trim(),
        phone: values.phone?.trim() || null,
        email: values.email?.trim() || null,
        date_of_birth: values.date_of_birth ? values.date_of_birth.format('YYYY-MM-DD') : null,
        gender: values.gender || null,
        blood_group: values.blood_group || null,
        address:
          [values.address_line_1, values.address_line_2, values.city].filter(Boolean).join(', ') ||
          null,
        address_line_1: values.address_line_1?.trim() || null,
        address_line_2: values.address_line_2?.trim() || null,
        city: values.city?.trim() || null,
        state: values.state?.trim() || null,
        pincode: values.pincode?.trim() || null,
      });
      message.success('Patient details updated successfully');
      setIsEditing(false);
      void loadPatientData(patientId);
      onRefreshList?.();
    } catch (err: any) {
      // Missing fields are marked in the form itself.
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || 'Failed to update patient');
    } finally {
      setIsUpdatingPatient(false);
    }
  };

  const visits = data?.previous_visits || [];

  // Determine if adding or editing a First Visit vs a Second/Subsequent Visit
  const isFirstVisit = editingVisit
    ? Boolean(
        editingVisit.diagnosis ||
        editingVisit.symptoms ||
        editingVisit.treatment_details ||
        editingVisit.consultation_notes ||
        editingVisit.department ||
        (visits.length > 0 && editingVisit.id === visits[visits.length - 1]?.id),
      )
    : visits.length === 0;

  // Add / Edit Previous Visit
  const handleOpenVisitModal = (visit?: PatientPreviousVisit) => {
    setUploadFile(null);
    setUploadDocType('Previous Prescription');
    if (visit) {
      setEditingVisit(visit);
      visitForm.setFieldsValue({
        visit_date: visit.visit_date ? dayjs(visit.visit_date) : dayjs(),
        doctor_name: visit.doctor_name,
        department: visit.department,
        diagnosis: visit.diagnosis,
        symptoms: visit.symptoms,
        treatment_details: visit.treatment_details,
        consultation_notes: visit.consultation_notes,
      });
    } else {
      setEditingVisit(null);
      visitForm.resetFields();
      visitForm.setFieldsValue({ visit_date: dayjs() });
    }
    setIsVisitModalOpen(true);
  };

  const handleSaveVisit = async () => {
    if (!patientId) return;
    try {
      const values = await visitForm.validateFields();
      setIsSubmittingVisit(true);
      const visitDateStr = values.visit_date
        ? values.visit_date.format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD');

      const payload: CreatePreviousVisitPayload = {
        visit_date: visitDateStr,
        doctor_name: values.doctor_name ? values.doctor_name.trim() : null,
        department: isFirstVisit ? values.department || null : null,
        diagnosis: isFirstVisit ? (values.diagnosis ? values.diagnosis.trim() : null) : null,
        symptoms: isFirstVisit ? (values.symptoms ? values.symptoms.trim() : null) : null,
        treatment_details: isFirstVisit
          ? values.treatment_details
            ? values.treatment_details.trim()
            : null
          : null,
        consultation_notes: isFirstVisit
          ? values.consultation_notes
            ? values.consultation_notes.trim()
            : null
          : null,
      };

      let targetVisitId: string | undefined = editingVisit?.id;
      if (editingVisit) {
        await existingPatientsApi.updateVisit(patientId, editingVisit.id, payload);
        message.success('Visit record updated successfully');
      } else {
        const createRes = await existingPatientsApi.addVisit(patientId, payload);
        targetVisitId = createRes?.id;
        message.success(
          isFirstVisit ? 'First visit added successfully' : 'Subsequent visit added successfully',
        );
      }

      // If a document was attached in the visit section, upload it directly with this visit
      if (uploadFile) {
        try {
          const formData = new FormData();
          formData.append('file', uploadFile);
          formData.append('document_type', uploadDocType);
          formData.append('document_date', visitDateStr);
          formData.append('title', uploadFile.name);
          if (targetVisitId) formData.append('previous_visit_id', targetVisitId);
          await existingPatientsApi.uploadDocument(patientId, formData);
          message.success('Medical document attached and uploaded successfully');
        } catch (uploadErr: unknown) {
          console.error('Failed to upload document with visit:', uploadErr);
          // The visit is saved; say plainly that its document is not.
          const reason = (uploadErr as { response?: { data?: { error?: string } } })?.response?.data
            ?.error;
          message.warning(
            `Visit saved, but the document "${uploadFile.name}" could not be uploaded${
              reason ? `: ${reason}` : ''
            }. Please attach it again.`,
          );
        }
      }

      setIsVisitModalOpen(false);
      setUploadFile(null);
      void loadPatientData(patientId);
      onRefreshList?.();
    } catch (err: any) {
      // Missing fields are marked in the form itself.
      if (err?.errorFields) return;
      message.error(err?.response?.data?.error || 'Failed to save visit record');
    } finally {
      setIsSubmittingVisit(false);
    }
  };

  const handleDeleteVisit = async (visitId: string) => {
    if (!patientId) return;
    try {
      await existingPatientsApi.deleteVisit(patientId, visitId);
      message.success('Visit record deleted');
      void loadPatientData(patientId);
      onRefreshList?.();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to delete visit record');
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!patientId) return;
    try {
      await existingPatientsApi.deleteDocument(patientId, docId);
      message.success('Document deleted');
      void loadPatientData(patientId);
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to delete document');
    }
  };

  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const handleDownloadDocument = async (doc: {
    id: string;
    patient_id?: string;
    file_url?: string;
    file_name?: string;
    title?: string;
  }) => {
    try {
      setDownloadingDocId(doc.id);
      message.loading({
        content: `Downloading ${doc.file_name || doc.title || 'document'}...`,
        key: `download-${doc.id}`,
        duration: 2,
      });
      await existingPatientsApi.downloadDocument(doc, patientId || undefined);
      message.success({
        content: `${doc.file_name || doc.title || 'Document'} downloaded successfully`,
        key: `download-${doc.id}`,
      });
    } catch (err: any) {
      console.error('Download error:', err);
      message.error({
        content: err?.message || 'Failed to download document',
        key: `download-${doc.id}`,
      });
    } finally {
      setDownloadingDocId(null);
    }
  };

  const p = data?.patient;
  const docs = data?.medical_documents || [];
  const looseDocs = docs.filter(
    (doc) => !visits.some((v) => v.documents?.some((vd) => vd.id === doc.id)),
  );
  const lastVisit = visits[0];
  const visitKind = isFirstVisit ? 'First Visit' : 'Subsequent Visit';
  const documentRow = (doc: PatientMedicalDocument) => (
    <DocumentRow
      key={doc.id}
      doc={doc}
      downloading={downloadingDocId === doc.id}
      onDownload={() => void handleDownloadDocument(doc)}
      onDelete={() => handleDeleteDocument(doc.id)}
    />
  );

  return (
    <>
      <Modal
        open={open}
        // Escape must close only the visit drawer while that one is on top.
        onClose={isUpdatingPatient || isVisitModalOpen ? () => undefined : onClose}
        variant="drawer"
        size="lg"
        className="ui-form-drawer"
        title={
          <FormDrawerTitle
            icon={isEditing ? <UserPen size={19} /> : <User size={19} />}
            title={isEditing ? 'Edit Existing Patient' : 'Existing Patient'}
            subtitle={p ? `${p.name} · ${p.patient_id}` : 'Loading the patient…'}
          />
        }
      >
        <ConfigProvider theme={FORM_THEME} form={{ requiredMark }}>
          <div className="ui-modal-form">
            {loading || !p ? (
              <div className="ui-modal-body" role="status">
                <p className="m-0 py-16 text-center text-xs font-medium text-slate-500">
                  <Loader2 size={22} className="mx-auto mb-2 animate-spin text-blue-600" />
                  Loading existing patient records…
                </p>
              </div>
            ) : (
              <Tabs
                activeKey={activeTab}
                onChange={setActiveTab}
                items={[
                  {
                    key: 'basic',
                    label: (
                      <span className="ui-form-tab">
                        <User size={14} aria-hidden="true" /> Basic Details
                      </span>
                    ),
                    children: isEditing ? (
                      <Form form={patientForm} layout="vertical" className="ui-form-stack">
                        <ExistingPatientFields form={patientForm} />
                      </Form>
                    ) : (
                      <div className="ui-form-stack">
                        <FormDrawerSection icon={<User size={13} />} title="Personal Details">
                          <Details
                            items={[
                              ['Full Name', p.name],
                              ['Patient ID', p.patient_id],
                              ['Gender', p.gender && titleCase(p.gender)],
                              ['Blood Group', p.blood_group],
                              ['Date of Birth', p.date_of_birth && formatDate(p.date_of_birth)],
                              ['Age', p.date_of_birth && formatPatientAge(p.date_of_birth)],
                              ['Added on', p.created_at && formatDate(p.created_at)],
                              ['Previous Visits', String(visits.length)],
                            ]}
                          />
                        </FormDrawerSection>
                        <FormDrawerSection icon={<Phone size={13} />} title="Contact Information">
                          <Details
                            items={[
                              ['Phone Number', p.phone],
                              ['Email Address', p.email],
                            ]}
                          />
                        </FormDrawerSection>
                        <FormDrawerSection icon={<MapPin size={13} />} title="Residential Address">
                          <Details
                            items={[
                              ['Address Line 1', p.address_line_1],
                              ['Address Line 2', p.address_line_2],
                              ['City', p.city],
                              ['State', p.state],
                              ['Pincode', p.pincode],
                            ]}
                          />
                        </FormDrawerSection>
                      </div>
                    ),
                  },
                  {
                    key: 'visits',
                    label: (
                      <span className="ui-form-tab">
                        <Calendar size={14} aria-hidden="true" /> Previous Visit
                      </span>
                    ),
                    children: (
                      <div className="ui-form-stack">
                        <FormDrawerSection
                          icon={<Calendar size={13} />}
                          title={`Previous Visits (${visits.length})`}
                          extra={
                            <button
                              type="button"
                              className="ui-btn ui-btn-soft"
                              onClick={() => handleOpenVisitModal()}
                            >
                              <Plus size={14} aria-hidden="true" />
                              {visits.length === 0 ? 'Add First Visit' : 'Add Visit'}
                            </button>
                          }
                        >
                          {lastVisit ? (
                            <ol className="visit-history">
                              {visits.map((v, idx) => (
                                <VisitItem
                                  key={v.id}
                                  visit={v}
                                  number={visits.length - idx}
                                  isLatest={idx === 0}
                                  documents={v.documents?.map(documentRow)}
                                  onEdit={() => handleOpenVisitModal(v)}
                                  onDelete={() => handleDeleteVisit(v.id)}
                                />
                              ))}
                            </ol>
                          ) : (
                            <p className="m-0 py-4 text-center text-xs text-slate-500">
                              No previous visits recorded for this patient yet.
                            </p>
                          )}
                        </FormDrawerSection>
                        {looseDocs.length > 0 && (
                          <FormDrawerSection
                            icon={<Paperclip size={13} />}
                            title={`Other Documents (${looseDocs.length})`}
                          >
                            <div className="space-y-1.5">{looseDocs.map(documentRow)}</div>
                          </FormDrawerSection>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            )}

            <div className="ui-modal-foot">
              <div className="ui-form-foot-note">
                {p && (
                  <>
                    Last visit:{' '}
                    <strong className="text-slate-900">
                      {lastVisit ? formatDate(lastVisit.visit_date) : 'None'}
                    </strong>
                    {' · '}Documents: <strong className="text-slate-900">{docs.length}</strong>
                  </>
                )}
              </div>
              <div className="ui-form-foot-actions">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      className="ui-btn ui-btn-neutral"
                      onClick={cancelEditing}
                      disabled={isUpdatingPatient}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="ui-btn ui-btn-primary"
                      onClick={() => void handleUpdatePatient()}
                      disabled={isUpdatingPatient || !p}
                    >
                      {isUpdatingPatient && (
                        <Loader2 size={14} className="is-spinning" aria-hidden="true" />
                      )}
                      {isUpdatingPatient ? 'Saving…' : 'Save Changes'}
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
                      Close
                    </button>
                    <button
                      type="button"
                      className="ui-btn ui-btn-primary"
                      onClick={startEditing}
                      disabled={!p}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      Edit Patient
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </ConfigProvider>
      </Modal>

      <Modal
        open={open && isVisitModalOpen}
        onClose={isSubmittingVisit ? () => undefined : () => setIsVisitModalOpen(false)}
        variant="drawer"
        size="lg"
        className="ui-form-drawer"
        title={
          <FormDrawerTitle
            icon={<Stethoscope size={19} />}
            title={`${editingVisit ? 'Edit' : 'Add'} ${visitKind}`}
            subtitle={
              p
                ? `${p.name} · ${
                    isFirstVisit
                      ? 'date, doctor, clinical details and a document'
                      : 'date, doctor and a document'
                  }`
                : ''
            }
          />
        }
      >
        <ConfigProvider theme={FORM_THEME} form={{ requiredMark }}>
          <Form
            form={visitForm}
            layout="vertical"
            className="ui-modal-form"
            onFinish={() => void handleSaveVisit()}
          >
            <div className="ui-modal-body">
              <FormDrawerSection icon={<Stethoscope size={13} />} title="Visit Details">
                <div className={isFirstVisit ? 'ui-form-grid is-3' : 'ui-form-grid'}>
                  <Form.Item
                    label="Visit Date"
                    name="visit_date"
                    rules={[{ required: true, message: 'Please select visit date' }]}
                  >
                    <DatePicker
                      style={{ width: '100%' }}
                      format="YYYY-MM-DD"
                      disabledDate={(d) => d.isAfter(dayjs())}
                    />
                  </Form.Item>
                  <Form.Item
                    label="Doctor"
                    name="doctor_name"
                    rules={[{ required: true, message: 'Please enter doctor name' }]}
                  >
                    <Input placeholder="e.g. Dr. S. Narendran" />
                  </Form.Item>
                  {isFirstVisit && (
                    <Form.Item label="Department (Optional)" name="department">
                      <Select
                        placeholder="Select department"
                        showSearch
                        allowClear
                        options={DEPARTMENTS.map((d) => ({ label: d, value: d }))}
                      />
                    </Form.Item>
                  )}
                </div>
              </FormDrawerSection>

              {/* Clinical fields only on the first visit */}
              {isFirstVisit && (
                <FormDrawerSection icon={<Activity size={13} />} title="Clinical Details">
                  <div className="ui-form-grid">
                    <Form.Item label="Diagnosis (Optional)" name="diagnosis">
                      <Input placeholder="e.g. Hypertension, Gastritis" />
                    </Form.Item>
                    <Form.Item label="Symptoms / Complaints (Optional)" name="symptoms">
                      <Input placeholder="e.g. Chest tightness, dizziness" />
                    </Form.Item>
                    <Form.Item label="Treatment Details (Optional)" name="treatment_details">
                      <Input.TextArea
                        rows={3}
                        placeholder="Medications, procedures or therapy given"
                      />
                    </Form.Item>
                    <Form.Item label="Consultation Notes (Optional)" name="consultation_notes">
                      <Input.TextArea
                        rows={3}
                        placeholder="Doctor remarks or follow-up instructions"
                      />
                    </Form.Item>
                  </div>
                </FormDrawerSection>
              )}

              <FormDrawerSection
                icon={<Paperclip size={13} />}
                title="Attach Medical Document (Optional)"
              >
                <div className="ui-form-grid">
                  <div>
                    <label className="ui-form-label" htmlFor="existing-visit-document-type">
                      Document Type
                    </label>
                    <Select
                      id="existing-visit-document-type"
                      style={{ width: '100%' }}
                      value={uploadDocType}
                      onChange={setUploadDocType}
                      options={DOCUMENT_TYPES.map((t) => ({ label: t, value: t }))}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="ui-form-label">Document</div>
                    <Upload
                      beforeUpload={(file) => {
                        setUploadFile(file);
                        return false;
                      }}
                      maxCount={1}
                      fileList={
                        uploadFile ? [{ uid: '-1', name: uploadFile.name, status: 'done' }] : []
                      }
                      onRemove={() => setUploadFile(null)}
                    >
                      <Button icon={<UploadIcon size={14} />}>
                        {uploadFile ? 'Change Document' : 'Select Document from Computer'}
                      </Button>
                    </Upload>
                  </div>
                </div>
              </FormDrawerSection>
            </div>

            <div className="ui-modal-foot">
              <span className="ui-form-foot-note">Fields marked * are required.</span>
              <div className="ui-form-foot-actions">
                <button
                  type="button"
                  className="ui-btn ui-btn-neutral"
                  onClick={() => setIsVisitModalOpen(false)}
                  disabled={isSubmittingVisit}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ui-btn ui-btn-primary"
                  disabled={isSubmittingVisit}
                >
                  {isSubmittingVisit && (
                    <Loader2 size={14} className="is-spinning" aria-hidden="true" />
                  )}
                  {isSubmittingVisit ? 'Saving…' : 'Save Visit'}
                </button>
              </div>
            </div>
          </Form>
        </ConfigProvider>
      </Modal>
    </>
  );
}
