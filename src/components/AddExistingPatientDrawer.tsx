import {
  Button,
  ConfigProvider,
  DatePicker,
  Form,
  Input,
  message,
  Select,
  Tabs,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  FileText,
  Loader2,
  Paperclip,
  Pill,
  Plus,
  Stethoscope,
  Trash2,
  Upload as UploadIcon,
  User,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';

import { type CreatePreviousVisitPayload, existingPatientsApi } from '../api/existingPatientsApi';
import { titleCase } from '../lib/format';
import { DEPARTMENTS, DOCUMENT_TYPES, FORM_THEME, requiredMark } from './existingPatientForm';
import { ExistingPatientFields } from './ExistingPatientFields';
import { FormDrawerSection, FormDrawerTitle } from './ui/FormDrawerParts';
import { Modal } from './ui/Modal';

export interface AddExistingPatientDrawerProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface LocalDocumentItem {
  uid: string;
  file: File;
  document_type: string;
  document_date: string;
  title: string;
  notes?: string | undefined;
}

export interface VisitRecordWithDoc extends CreatePreviousVisitPayload {
  attached_doc?:
    | {
        name: string;
        type: string;
      }
    | undefined;
  /** The document queued with this visit; removed together with the visit. */
  attached_file?: LocalDocumentItem | undefined;
}

/** A document whose upload failed after the patient was created. */
interface FailedUpload {
  doc: LocalDocumentItem;
  visitId: string | null;
  error: string;
}

function uploadErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error ?? e?.message ?? 'Upload failed';
}

export function AddExistingPatientDrawer({
  open,
  onClose,
  onSuccess,
}: AddExistingPatientDrawerProps) {
  const [form] = Form.useForm();
  const [activeTab, setActiveTab] = useState<'basic' | 'visits'>('basic');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Previous Visits state
  const [visitsList, setVisitsList] = useState<VisitRecordWithDoc[]>([]);
  const [visitForm] = Form.useForm();
  const [isAddingVisit, setIsAddingVisit] = useState(true);

  // Document attached in the Previous Visit form (queued on the visit it belongs to)
  const [visitFile, setVisitFile] = useState<File | null>(null);
  const documentsCount = visitsList.filter((v) => v.attached_file).length;

  // Set once the patient is created, if some documents failed to upload:
  // the drawer stays open so they can be retried against the same patient.
  const [createdPatientId, setCreatedPatientId] = useState<string | null>(null);
  const [failedUploads, setFailedUploads] = useState<FailedUpload[]>([]);
  const [visitDocType, setVisitDocType] = useState<string>('Previous Prescription');

  const handleAddVisitRecord = async () => {
    try {
      const values = await visitForm.validateFields();
      const isFirst = visitsList.length === 0;
      const visitDateStr = values.visit_date
        ? values.visit_date.format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD');

      let attachedDocInfo: { name: string; type: string } | undefined;
      let attachedFile: LocalDocumentItem | undefined;
      if (visitFile) {
        attachedFile = {
          uid: `${Date.now()}_${Math.random()}`,
          file: visitFile,
          document_type: visitDocType,
          document_date: visitDateStr,
          title: visitFile.name,
        };
        attachedDocInfo = { name: visitFile.name, type: visitDocType };
      }

      const newVisit: VisitRecordWithDoc = {
        visit_date: visitDateStr,
        doctor_name: values.doctor_name?.trim() || null,
        department: isFirst ? values.department || null : null,
        diagnosis: isFirst ? values.diagnosis?.trim() || null : null,
        symptoms: isFirst ? values.symptoms?.trim() || null : null,
        treatment_details: isFirst ? values.treatment_details?.trim() || null : null,
        consultation_notes: isFirst ? values.consultation_notes?.trim() || null : null,
        attached_doc: attachedDocInfo,
        attached_file: attachedFile,
      };

      setVisitsList((prev) => [newVisit, ...prev]);
      visitForm.resetFields();
      setVisitFile(null);
      setVisitDocType('Previous Prescription');
      setIsAddingVisit(false);
      message.success(isFirst ? 'First visit added to list' : 'Subsequent visit added to list');
    } catch {
      // validation error
    }
  };

  const handleRemoveVisit = (index: number) => {
    setVisitsList((prev) => prev.filter((_, i) => i !== index));
  };

  const resetAll = () => {
    form.resetFields();
    visitForm.resetFields();
    setVisitsList([]);
    setVisitFile(null);
    setVisitDocType('Previous Prescription');
    setCreatedPatientId(null);
    setFailedUploads([]);
    setActiveTab('basic');
  };

  const handleClose = () => {
    // A created patient stays created; just clear the draft before closing.
    if (createdPatientId) resetAll();
    onClose();
  };

  /** Uploads each document against its visit; returns the ones that failed. */
  const uploadDocuments = async (
    patientId: string,
    items: { doc: LocalDocumentItem; visitId: string | null }[],
  ): Promise<FailedUpload[]> => {
    const failed: FailedUpload[] = [];
    if (items.length === 0) return failed;
    message.loading({ content: `Uploading ${items.length} document(s)...`, key: 'doc-upload' });
    for (const { doc, visitId } of items) {
      const formData = new FormData();
      formData.append('file', doc.file);
      formData.append('document_type', doc.document_type);
      formData.append('document_date', doc.document_date);
      formData.append('title', doc.title);
      if (doc.notes) formData.append('notes', doc.notes);
      if (visitId) formData.append('previous_visit_id', visitId);
      try {
        await existingPatientsApi.uploadDocument(patientId, formData);
      } catch (uploadErr) {
        console.error('Failed to upload document:', doc.title, uploadErr);
        failed.push({ doc, visitId, error: uploadErrorMessage(uploadErr) });
      }
    }
    message.destroy('doc-upload');
    return failed;
  };

  const finishUploads = (failed: FailedUpload[], uploadedCount: number) => {
    if (failed.length === 0) {
      if (uploadedCount > 0) message.success('All documents uploaded successfully!');
      message.success('Existing patient saved successfully!');
      resetAll();
      onSuccess();
      onClose();
      return;
    }
    // Patient (and visits) exist; keep the failed files so they can be retried.
    setFailedUploads(failed);
    setActiveTab('visits');
    message.error(
      `Patient saved, but ${failed.length} of ${uploadedCount} document(s) failed to upload: ${failed
        .map((f) => `${f.doc.title} (${f.error})`)
        .join('; ')}. Use "Retry Failed Uploads" to try again.`,
      8,
    );
    onSuccess();
  };

  const handleRetryFailedUploads = async () => {
    if (!createdPatientId || failedUploads.length === 0) return;
    setIsSubmitting(true);
    try {
      const failed = await uploadDocuments(createdPatientId, failedUploads);
      finishUploads(failed, failedUploads.length);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (createdPatientId) {
      // The patient already exists: only the failed documents are left to send.
      await handleRetryFailedUploads();
      return;
    }
    try {
      const basicValues = await form.validateFields();
      setIsSubmitting(true);

      let finalVisits = [...visitsList];
      const currentVisit = visitForm.getFieldsValue();
      const isFirst = finalVisits.length === 0;
      if (currentVisit.doctor_name && currentVisit.doctor_name.trim()) {
        const visitDateStr = currentVisit.visit_date
          ? currentVisit.visit_date.format('YYYY-MM-DD')
          : dayjs().format('YYYY-MM-DD');

        const attachedFile: LocalDocumentItem | undefined = visitFile
          ? {
              uid: `${Date.now()}_${Math.random()}`,
              file: visitFile,
              document_type: visitDocType,
              document_date: visitDateStr,
              title: visitFile.name,
            }
          : undefined;

        finalVisits = [
          {
            visit_date: visitDateStr,
            doctor_name: currentVisit.doctor_name?.trim() || null,
            department: isFirst ? currentVisit.department || null : null,
            diagnosis: isFirst ? currentVisit.diagnosis?.trim() || null : null,
            symptoms: isFirst ? currentVisit.symptoms?.trim() || null : null,
            treatment_details: isFirst ? currentVisit.treatment_details?.trim() || null : null,
            consultation_notes: isFirst ? currentVisit.consultation_notes?.trim() || null : null,
            attached_file: attachedFile,
          },
          ...finalVisits,
        ];
      }

      const payload = {
        name: basicValues.name.trim(),
        phone: basicValues.phone?.trim() || undefined,
        email: basicValues.email?.trim() || undefined,
        date_of_birth: basicValues.date_of_birth
          ? basicValues.date_of_birth.format('YYYY-MM-DD')
          : undefined,
        gender: basicValues.gender || undefined,
        blood_group: basicValues.blood_group || undefined,
        address: [basicValues.address_line_1, basicValues.address_line_2, basicValues.city]
          .filter(Boolean)
          .join(', '),
        address_line_1: basicValues.address_line_1?.trim() || undefined,
        address_line_2: basicValues.address_line_2?.trim() || undefined,
        city: basicValues.city?.trim() || undefined,
        state: basicValues.state?.trim() || undefined,
        pincode: basicValues.pincode?.trim() || undefined,
        // Local-only fields (the queued file) are not sent with the visits.
        previous_visits: finalVisits.map(
          ({ attached_doc: _d, attached_file: _f, ...visit }) => visit,
        ),
      };

      // 1. Create Patient & Previous Visits
      const createRes = await existingPatientsApi.create(payload);
      const patientId = String(createRes.patient.id);

      // 2. Upload each visit's document, linked to the visit just created.
      //    The API returns the visits in the order they were sent.
      const createdVisits: { id?: string }[] = Array.isArray(createRes.previous_visits)
        ? createRes.previous_visits
        : [];
      const items = finalVisits.flatMap((v, i) =>
        v.attached_file
          ? [
              {
                doc: v.attached_file,
                visitId:
                  createdVisits.length === finalVisits.length
                    ? (createdVisits[i]?.id ?? null)
                    : null,
              },
            ]
          : [],
      );

      setCreatedPatientId(patientId);
      const failed = await uploadDocuments(patientId, items);
      finishUploads(failed, items.length);
    } catch (err: any) {
      if (err?.errorFields) {
        // Saving from the visits tab: show the field that is missing.
        setActiveTab('basic');
        message.error('Please enter the required patient details.');
        return;
      }
      message.error(
        err?.response?.data?.error || err?.message || 'Failed to save existing patient',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFirstVisit = visitsList.length === 0;

  return (
    <Modal
      open={open}
      onClose={isSubmitting ? () => undefined : handleClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer"
      title={
        <FormDrawerTitle
          icon={<UserPlus size={19} />}
          title="Add Existing Patient"
          subtitle="Onboard an existing hospital patient with their details and previous visits"
        />
      }
    >
      <ConfigProvider theme={FORM_THEME} form={{ requiredMark }}>
        <div className="ui-modal-form">
          <Tabs
            activeKey={activeTab}
            onChange={(key) => setActiveTab(key as 'basic' | 'visits')}
            items={[
              {
                key: 'basic',
                label: (
                  <span className="ui-form-tab">
                    <User size={14} aria-hidden="true" /> Basic Details
                  </span>
                ),
                children: (
                  <Form form={form} layout="vertical" className="ui-form-stack">
                    <ExistingPatientFields form={form} />
                  </Form>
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
                    {isAddingVisit && (
                      <FormDrawerSection
                        icon={<Stethoscope size={13} />}
                        title={
                          isFirstVisit
                            ? 'First Visit Details'
                            : `Visit #${visitsList.length + 1} Details`
                        }
                      >
                        <Form form={visitForm} layout="vertical" className="ui-form-stack">
                          {!isFirstVisit && (
                            <p className="m-0 text-xs text-slate-500">
                              Further visits record only the date, doctor and a document.
                            </p>
                          )}
                          <div className={isFirstVisit ? 'ui-form-grid is-3' : 'ui-form-grid'}>
                            <Form.Item
                              name="visit_date"
                              label="Previous Visit Date"
                              rules={[{ required: true, message: 'Please select visit date' }]}
                              initialValue={dayjs()}
                            >
                              <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
                            </Form.Item>
                            <Form.Item
                              name="doctor_name"
                              label="Doctor Name"
                              rules={[{ required: true, message: 'Please enter doctor name' }]}
                            >
                              <Input placeholder="e.g. Dr. Narendran" />
                            </Form.Item>
                            {isFirstVisit && (
                              <Form.Item name="department" label="Department (Optional)">
                                <Select
                                  showSearch
                                  allowClear
                                  placeholder="Select department"
                                  options={DEPARTMENTS.map((d) => ({ label: d, value: d }))}
                                />
                              </Form.Item>
                            )}
                          </div>

                          {/* Clinical fields only on the first visit */}
                          {isFirstVisit && (
                            <div className="ui-form-grid">
                              <Form.Item name="diagnosis" label="Diagnosis (Optional)">
                                <Input placeholder="e.g. Type 2 Diabetes, Hypertension" />
                              </Form.Item>
                              <Form.Item name="symptoms" label="Symptoms / Complaints (Optional)">
                                <Input placeholder="e.g. Chronic cough, chest pain" />
                              </Form.Item>
                              <Form.Item
                                name="treatment_details"
                                label="Treatment Details (Optional)"
                              >
                                <Input.TextArea
                                  rows={2}
                                  placeholder="Prescribed medicines, dietary advice, lifestyle changes..."
                                />
                              </Form.Item>
                              <Form.Item
                                name="consultation_notes"
                                label="Consultation Notes (Optional)"
                              >
                                <Input.TextArea
                                  rows={2}
                                  placeholder="Doctor notes, observation, followup remarks..."
                                />
                              </Form.Item>
                            </div>
                          )}

                          <div className="ui-form-grid">
                            <div>
                              <label className="ui-form-label" htmlFor="visit-document-type">
                                Document Type
                              </label>
                              <Select
                                id="visit-document-type"
                                style={{ width: '100%' }}
                                value={visitDocType}
                                onChange={setVisitDocType}
                                options={DOCUMENT_TYPES.map((t) => ({ label: t, value: t }))}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="ui-form-label">Medical Document (Optional)</div>
                              <Upload
                                beforeUpload={(file) => {
                                  setVisitFile(file);
                                  return false;
                                }}
                                maxCount={1}
                                fileList={
                                  visitFile
                                    ? [{ uid: '-1', name: visitFile.name, status: 'done' }]
                                    : []
                                }
                                onRemove={() => setVisitFile(null)}
                              >
                                <Button icon={<UploadIcon size={14} />}>
                                  {visitFile ? 'Change Document' : 'Select Document from Computer'}
                                </Button>
                              </Upload>
                            </div>
                          </div>

                          <div className="ui-form-foot-actions justify-end">
                            {!isFirstVisit && (
                              <button
                                type="button"
                                className="ui-btn ui-btn-neutral"
                                onClick={() => setIsAddingVisit(false)}
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              className="ui-btn ui-btn-soft"
                              onClick={() => void handleAddVisitRecord()}
                            >
                              <Plus size={14} aria-hidden="true" />
                              Add to Visit List
                            </button>
                          </div>
                        </Form>
                      </FormDrawerSection>
                    )}

                    {(!isFirstVisit || !isAddingVisit) && (
                      <FormDrawerSection
                        icon={<Calendar size={13} />}
                        title={`Previous Visits (${visitsList.length})`}
                        extra={
                          !isAddingVisit && (
                            <button
                              type="button"
                              className="ui-btn ui-btn-soft"
                              onClick={() => setIsAddingVisit(true)}
                            >
                              <Plus size={14} aria-hidden="true" />
                              Add Visit
                            </button>
                          )
                        }
                      >
                        {isFirstVisit ? (
                          <p className="m-0 py-4 text-center text-xs text-slate-500">
                            No previous visits added yet.
                          </p>
                        ) : (
                          <div style={{ position: 'relative', paddingLeft: 44, marginTop: 0 }}>
                            {/* Continuous Vertical Rail Line passing directly through the center of every node */}
                            <div
                              style={{
                                position: 'absolute',
                                left: 17,
                                top: 26,
                                bottom: 26,
                                width: 2,
                                background: '#e2e8f0',
                                zIndex: 1,
                              }}
                            />

                            {visitsList.map((v, idx) => (
                              <div key={idx} style={{ position: 'relative', marginBottom: 18 }}>
                                {/* Timeline Node Dot Marker: Guaranteed 100% round circle */}
                                <div
                                  style={{
                                    position: 'absolute',
                                    left: -42,
                                    top: 12,
                                    width: 32,
                                    height: 32,
                                    minWidth: 32,
                                    minHeight: 32,
                                    borderRadius: '50%',
                                    background: idx === 0 ? 'var(--color-blue-600)' : '#ffffff',
                                    color: idx === 0 ? '#ffffff' : '#64748b',
                                    border:
                                      idx === 0
                                        ? '2px solid var(--color-blue-700)'
                                        : '2px solid #94a3b8',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    boxShadow:
                                      idx === 0
                                        ? '0 2px 8px rgba(15, 118, 110, 0.35)'
                                        : '0 1px 3px rgba(0,0,0,0.06)',
                                    zIndex: 2,
                                    outline: '3px solid #ffffff',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  <Calendar
                                    className={`h-3.5 w-3.5 ${idx === 0 ? 'text-white' : 'text-slate-500'}`}
                                  />
                                </div>

                                <div
                                  style={{
                                    background: '#ffffff',
                                    border:
                                      idx === 0
                                        ? '1px solid var(--color-blue-200)'
                                        : '1px solid #e2e8f0',
                                    borderRadius: 12,
                                    padding: '16px 18px',
                                    boxShadow:
                                      idx === 0
                                        ? '0 2px 8px rgba(15, 118, 110, 0.06)'
                                        : '0 1px 3px rgba(0,0,0,0.03)',
                                  }}
                                >
                                  {/* Card Header: Visit Date, Doctor, Actions */}
                                  <div
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'flex-start',
                                      gap: 12,
                                      paddingBottom: 10,
                                      borderBottom: '1px solid #f1f5f9',
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <div>
                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          flexWrap: 'wrap',
                                        }}
                                      >
                                        <span
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 6,
                                            padding: '3px 10px',
                                            borderRadius: 6,
                                            fontSize: 12,
                                            fontWeight: 700,
                                            background: 'var(--color-blue-50)',
                                            color: 'var(--color-blue-700)',
                                            border: '1px solid var(--color-blue-200)',
                                            fontFamily: 'monospace',
                                          }}
                                        >
                                          <Calendar className="h-3.5 w-3.5 text-blue-600" />
                                          {v.visit_date}
                                        </span>
                                        {idx === 0 ? (
                                          <span
                                            style={{
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: 5,
                                              padding: '2px 9px',
                                              borderRadius: 12,
                                              fontSize: 11,
                                              fontWeight: 600,
                                              background: '#ecfdf5',
                                              color: '#047857',
                                              border: '1px solid #a7f3d0',
                                            }}
                                          >
                                            <span
                                              style={{
                                                width: 6,
                                                height: 6,
                                                borderRadius: '50%',
                                                background: '#10b981',
                                              }}
                                            />
                                            Most Recent
                                          </span>
                                        ) : (
                                          <span
                                            style={{
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              padding: '2px 8px',
                                              borderRadius: 12,
                                              fontSize: 11,
                                              fontWeight: 500,
                                              background: '#f8fafc',
                                              color: '#64748b',
                                              border: '1px solid #e2e8f0',
                                            }}
                                          >
                                            Visit #{visitsList.length - idx}
                                          </span>
                                        )}
                                      </div>

                                      {/* Doctor and Department */}
                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          marginTop: 8,
                                          flexWrap: 'wrap',
                                        }}
                                      >
                                        <div
                                          style={{
                                            width: 26,
                                            height: 26,
                                            borderRadius: '50%',
                                            background: 'var(--color-blue-50)',
                                            border: '1px solid var(--color-blue-200)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: 'var(--color-blue-600)',
                                            flexShrink: 0,
                                          }}
                                        >
                                          <Stethoscope className="h-3.5 w-3.5" />
                                        </div>
                                        <span
                                          style={{
                                            fontSize: 13.5,
                                            fontWeight: 700,
                                            color: '#0f172a',
                                          }}
                                        >
                                          Dr.{' '}
                                          {titleCase(
                                            (v.doctor_name || 'Doctor not specified').replace(
                                              /^Dr\.?\s*/i,
                                              '',
                                            ),
                                          )}
                                        </span>
                                        {v.department && (
                                          <span
                                            style={{
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              gap: 4,
                                              padding: '2px 8px',
                                              borderRadius: 6,
                                              fontSize: 11,
                                              fontWeight: 500,
                                              background: '#f1f5f9',
                                              color: '#334155',
                                              border: '1px solid #e2e8f0',
                                            }}
                                          >
                                            <Building2 className="h-3 w-3 text-slate-400" />
                                            {v.department}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleRemoveVisit(idx)}
                                      style={{
                                        width: 30,
                                        height: 30,
                                        borderRadius: 6,
                                        border: '1px solid #e2e8f0',
                                        background: '#ffffff',
                                        color: '#ef4444',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease',
                                      }}
                                      onMouseEnter={(e) => {
                                        e.currentTarget.style.background = '#fee2e2';
                                        e.currentTarget.style.borderColor = '#fecaca';
                                      }}
                                      onMouseLeave={(e) => {
                                        e.currentTarget.style.background = '#ffffff';
                                        e.currentTarget.style.borderColor = '#e2e8f0';
                                      }}
                                      title="Remove Visit"
                                      aria-label={`Remove visit of ${v.visit_date}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>

                                  {/* Clinical Details */}
                                  {(v.diagnosis ||
                                    v.symptoms ||
                                    v.treatment_details ||
                                    v.consultation_notes) && (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                                        gap: 8,
                                        marginTop: 10,
                                      }}
                                    >
                                      {v.diagnosis && (
                                        <div
                                          style={{
                                            background: '#fffbeb',
                                            border: '1px solid #fef3c7',
                                            borderRadius: 6,
                                            padding: '6px 10px',
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 5,
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: '#b45309',
                                              textTransform: 'uppercase',
                                            }}
                                          >
                                            <Activity className="h-3 w-3 text-amber-600" />
                                            Diagnosis
                                          </div>
                                          <div
                                            style={{
                                              marginTop: 2,
                                              fontWeight: 600,
                                              color: '#1e293b',
                                              fontSize: 12.5,
                                            }}
                                          >
                                            {v.diagnosis}
                                          </div>
                                        </div>
                                      )}
                                      {v.symptoms && (
                                        <div
                                          style={{
                                            background: '#f8fafc',
                                            border: '1px solid #f1f5f9',
                                            borderRadius: 6,
                                            padding: '6px 10px',
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 5,
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: '#64748b',
                                              textTransform: 'uppercase',
                                            }}
                                          >
                                            <AlertCircle className="h-3 w-3 text-slate-500" />
                                            Symptoms
                                          </div>
                                          <div
                                            style={{
                                              marginTop: 2,
                                              color: '#334155',
                                              fontSize: 12.5,
                                            }}
                                          >
                                            {v.symptoms}
                                          </div>
                                        </div>
                                      )}
                                      {v.treatment_details && (
                                        <div
                                          style={{
                                            gridColumn: '1 / -1',
                                            background: '#f0fdf4',
                                            border: '1px solid #dcfce7',
                                            borderRadius: 6,
                                            padding: '6px 10px',
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 5,
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: '#15803d',
                                              textTransform: 'uppercase',
                                            }}
                                          >
                                            <Pill className="h-3 w-3 text-emerald-600" />
                                            Treatment
                                          </div>
                                          <div
                                            style={{
                                              marginTop: 2,
                                              color: '#1e293b',
                                              fontSize: 12.5,
                                            }}
                                          >
                                            {v.treatment_details}
                                          </div>
                                        </div>
                                      )}
                                      {v.consultation_notes && (
                                        <div
                                          style={{
                                            gridColumn: '1 / -1',
                                            background: '#f8fafc',
                                            border: '1px solid #e2e8f0',
                                            borderRadius: 6,
                                            padding: '6px 10px',
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: 5,
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: '#475569',
                                              textTransform: 'uppercase',
                                            }}
                                          >
                                            <FileText className="h-3 w-3 text-blue-500" />
                                            Notes
                                          </div>
                                          <div
                                            style={{ marginTop: 2, color: '#475569', fontSize: 12 }}
                                          >
                                            {v.consultation_notes}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Attached Document inside this visit */}
                                  {v.attached_doc && (
                                    <div
                                      style={{
                                        marginTop: 10,
                                        paddingTop: 8,
                                        borderTop: '1px dashed #e2e8f0',
                                      }}
                                    >
                                      <span
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 6,
                                          padding: '4px 10px',
                                          borderRadius: 6,
                                          background: 'var(--color-blue-50)',
                                          border: '1px solid var(--color-blue-200)',
                                          color: 'var(--color-blue-700)',
                                          fontSize: 12,
                                          fontWeight: 500,
                                        }}
                                      >
                                        <Paperclip className="h-3.5 w-3.5 text-blue-600" />
                                        <span>{v.attached_doc.name}</span>
                                        <span
                                          style={{
                                            fontSize: 11,
                                            color: 'var(--color-blue-600)',
                                            fontWeight: 600,
                                          }}
                                        >
                                          ({v.attached_doc.type})
                                        </span>
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </FormDrawerSection>
                    )}
                  </div>
                ),
              },
            ]}
          />

          <div className="ui-modal-foot">
            <div className="ui-form-foot-note">
              Visits: <strong className="text-slate-900">{visitsList.length}</strong>
              {' · '}Documents: <strong className="text-slate-900">{documentsCount}</strong>
              {failedUploads.length > 0 && (
                <div role="alert" className="font-semibold text-red-600">
                  {failedUploads.length} upload(s) failed:{' '}
                  {failedUploads.map((f) => f.doc.title).join(', ')}
                </div>
              )}
            </div>
            <div className="ui-form-foot-actions">
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-neutral"
                onClick={() => setActiveTab(activeTab === 'basic' ? 'visits' : 'basic')}
              >
                {activeTab === 'basic' ? 'Next' : 'Back'}
              </button>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => void handleFinalSubmit()}
                disabled={isSubmitting}
              >
                {isSubmitting && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
                {isSubmitting
                  ? createdPatientId
                    ? 'Uploading…'
                    : 'Saving Patient…'
                  : createdPatientId
                    ? 'Retry Failed Uploads'
                    : 'Save Patient Details'}
              </button>
            </div>
          </div>
        </div>
      </ConfigProvider>
    </Modal>
  );
}

export const AddExistingPatientModal = AddExistingPatientDrawer;
