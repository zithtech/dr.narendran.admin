import {
  CalendarOutlined,
  EnvironmentOutlined,
  PaperClipOutlined,
  PhoneOutlined,
  PlusOutlined,
  UploadOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  FileText,
  Paperclip,
  Pill,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  message,
  Row,
  Select,
  Tabs,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';

import {
  type CreatePreviousVisitPayload,
  existingPatientsApi,
} from '../api/existingPatientsApi';
import { titleCase } from '../lib/format';
import { Drawer } from './ui/Drawer';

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
  attached_doc?: {
    name: string;
    type: string;
  } | undefined;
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

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = [
  { label: 'Male', value: 'MALE' },
  { label: 'Female', value: 'FEMALE' },
  { label: 'Other', value: 'OTHER' },
];

const DEPARTMENTS = [
  'General Medicine',
  'Cardiology',
  'Oncology',
  'Orthopedics',
  'Pediatrics',
  'Gynecology & Obstetrics',
  'Dermatology',
  'Neurology',
  'ENT',
  'Ophthalmology',
  'Urology',
  'General Surgery',
  'Dental',
];

const DOCUMENT_TYPES = [
  'Previous Prescription',
  'Lab Report',
  'Scan Report',
  'X-Ray Report',
  'Discharge Summary',
  'Other Medical Document',
];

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

  // Calculate age from date of birth
  const handleDobChange = (date: dayjs.Dayjs | null) => {
    if (date) {
      const years = dayjs().diff(date, 'year');
      form.setFieldsValue({ age: years });
    }
  };

  // Calculate approximate date of birth from age
  const handleAgeChange = (age: number | null) => {
    if (age && age > 0) {
      const approxDob = dayjs().subtract(age, 'year').startOf('year');
      form.setFieldsValue({ date_of_birth: approxDob });
    }
  };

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
        department: isFirst ? (values.department || null) : null,
        diagnosis: isFirst ? (values.diagnosis?.trim() || null) : null,
        symptoms: isFirst ? (values.symptoms?.trim() || null) : null,
        treatment_details: isFirst ? (values.treatment_details?.trim() || null) : null,
        consultation_notes: isFirst ? (values.consultation_notes?.trim() || null) : null,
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
            department: isFirst ? (currentVisit.department || null) : null,
            diagnosis: isFirst ? (currentVisit.diagnosis?.trim() || null) : null,
            symptoms: isFirst ? (currentVisit.symptoms?.trim() || null) : null,
            treatment_details: isFirst ? (currentVisit.treatment_details?.trim() || null) : null,
            consultation_notes: isFirst ? (currentVisit.consultation_notes?.trim() || null) : null,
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
        previous_visits: finalVisits.map(({ attached_doc: _d, attached_file: _f, ...visit }) => visit),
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
          ? [{ doc: v.attached_file, visitId: createdVisits.length === finalVisits.length ? createdVisits[i]?.id ?? null : null }]
          : [],
      );

      setCreatedPatientId(patientId);
      const failed = await uploadDocuments(patientId, items);
      finishUploads(failed, items.length);
    } catch (err: any) {
      message.error(err?.response?.data?.error || err?.message || 'Failed to save existing patient');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Drawer
      className="ui-theme-teal"
      open={open}
      onClose={handleClose}
      size="xl"
      width={840}
      label={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--color-blue-600)', fontWeight: 600, fontSize: 11.5 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-blue-600)' }} />
          Existing Patient Onboarding
        </span>
      }
      title="Add Existing Patient"
      subtitle="Onboard an existing hospital patient with their personal details and previous visit records."
      icon={<UserOutlined style={{ fontSize: 20 }} />}
      footer={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#64748b' }}>
            <span>Visits: <strong style={{ color: '#0f172a' }}>{visitsList.length}</strong></span>
            <span>•</span>
            <span>Documents: <strong style={{ color: '#0f172a' }}>{documentsCount}</strong></span>
            {failedUploads.length > 0 && (
              <span style={{ color: '#dc2626', fontWeight: 600 }}>
                • {failedUploads.length} upload(s) failed: {failedUploads.map((f) => f.doc.title).join(', ')}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={handleClose}
              disabled={isSubmitting}
              style={{ fontSize: 12.5, height: 35, padding: '0 14px' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={handleFinalSubmit}
              disabled={isSubmitting}
              style={{
                fontSize: 12.5,
                height: 35,
                padding: '0 16px',
                background: 'var(--color-blue-600)',
                color: '#ffffff',
                border: '1px solid var(--color-blue-600)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 600,
                boxShadow: '0 1px 3px rgba(15, 118, 110, 0.24)',
                cursor: 'pointer',
              }}
            >
              <PlusOutlined style={{ fontSize: 13 }} />
              <span>
                {isSubmitting
                  ? (createdPatientId ? 'Uploading…' : 'Saving Patient…')
                  : createdPatientId
                    ? 'Retry Failed Uploads'
                    : 'Save Patient Details'}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as any)}
        items={[
          /* Tab 1: Basic Details */
          {
            key: 'basic',
            label: (
              <span>
                <UserOutlined /> Basic Details
              </span>
            ),
            children: (
              <div style={{ marginTop: 8 }}>
                <Form form={form} layout="vertical">
                  {/* Card 1: Personal Details */}
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '16px 18px',
                      marginBottom: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                      <UserOutlined style={{ color: 'var(--color-blue-600)', fontSize: 14 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Personal Details
                      </span>
                    </div>

                    <Row gutter={16}>
                      <Col xs={24} sm={12}>
                        <Form.Item
                          name="name"
                          label="Patient Name"
                          rules={[{ required: true, message: 'Please enter patient full name' }]}
                        >
                          <Input placeholder="e.g. John Doe" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={6}>
                        <Form.Item name="gender" label="Gender">
                          <Select options={GENDERS} placeholder="Select gender" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={6}>
                        <Form.Item name="blood_group" label="Blood Group">
                          <Select
                            options={BLOOD_GROUPS.map((bg) => ({ label: bg, value: bg }))}
                            placeholder="Select"
                            size="large"
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} sm={12}>
                        <Form.Item name="date_of_birth" label="Date of Birth">
                          <DatePicker
                            style={{ width: '100%' }}
                            size="large"
                            placeholder="Select DOB"
                            format="YYYY-MM-DD"
                            onChange={handleDobChange}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12}>
                        <Form.Item name="age" label="Age (Years)">
                          <InputNumber
                            style={{ width: '100%' }}
                            size="large"
                            min={0}
                            max={130}
                            placeholder="Auto-calculated or enter age"
                            onChange={handleAgeChange}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>

                  {/* Card 2: Contact Information */}
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '16px 18px',
                      marginBottom: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                      <PhoneOutlined style={{ color: 'var(--color-blue-600)', fontSize: 14 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Contact Information
                      </span>
                    </div>

                    <Row gutter={16}>
                      <Col xs={24} sm={12}>
                        <Form.Item name="phone" label="Phone Number">
                          <Input placeholder="e.g. 9876543210" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12}>
                        <Form.Item name="email" label="Email Address">
                          <Input placeholder="e.g. patient@example.com" size="large" />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>

                  {/* Card 3: Residential Address */}
                  <div
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '16px 18px',
                      marginBottom: 14,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                      <EnvironmentOutlined style={{ color: 'var(--color-blue-600)', fontSize: 14 }} />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Residential Address
                      </span>
                    </div>

                    <Row gutter={16}>
                      <Col xs={24} sm={12}>
                        <Form.Item name="address_line_1" label="Address Line 1">
                          <Input placeholder="Street, Door No." size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12}>
                        <Form.Item name="address_line_2" label="Address Line 2">
                          <Input placeholder="Area, Landmark" size="large" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} sm={8}>
                        <Form.Item name="city" label="City">
                          <Input placeholder="e.g. Chennai" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={8}>
                        <Form.Item name="state" label="State">
                          <Input placeholder="e.g. Tamil Nadu" size="large" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={8}>
                        <Form.Item name="pincode" label="Pincode">
                          <Input placeholder="e.g. 600001" size="large" />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>
                </Form>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                  <Button
                    type="primary"
                    size="large"
                    onClick={() => setActiveTab('visits')}
                    style={{
                      background: 'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontWeight: 600,
                    }}
                  >
                    <span>Next: Previous Visit</span>
                    <span>→</span>
                  </Button>
                </div>
              </div>
            ),
          },

          /* Tab 2: Previous Visit (Includes Document Type and Document Upload fields inside it) */
          {
            key: 'visits',
            label: (
              <span>
                <CalendarOutlined /> Previous Visit
              </span>
            ),
            children: (
              <div style={{ marginTop: 8 }}>
                {/* Previous Visit Date Display Banner */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 16,
                    padding: '12px 16px',
                    background: 'var(--color-blue-50)',
                    borderRadius: 8,
                    border: '1px solid var(--color-blue-200)',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-blue-700)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Previous Visit Date
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 1 }}>
                      {visitsList.length > 0 && visitsList[0] ? (
                        <span>
                          {visitsList[0].visit_date}
                          {visitsList[0].doctor_name && (
                            <span style={{ fontSize: 13, fontWeight: 500, color: '#475569', marginLeft: 8 }}>
                              (with {visitsList[0].doctor_name})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span style={{ fontSize: 13, color: '#64748b', fontWeight: 400 }}>
                          No previous visit entered yet
                        </span>
                      )}
                    </div>
                  </div>
                  {!isAddingVisit && (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setIsAddingVisit(true)}
                      style={{ background: 'var(--color-blue-600)' }}
                    >
                      + Add Visit
                    </Button>
                  )}
                </div>

                {/* Form to record visit with Document Type & Upload fields directly inside it */}
                {isAddingVisit && (
                  <Card
                    title={
                      visitsList.length === 0
                        ? 'New First Visit Details'
                        : `New Subsequent Visit Details (Visit #${visitsList.length + 1})`
                    }
                    size="small"
                    style={{
                      background: '#f8fafc',
                      borderColor: '#cbd5e1',
                      marginBottom: 16,
                      borderRadius: 8,
                    }}
                    extra={
                      <Button size="small" onClick={() => setIsAddingVisit(false)}>
                        Cancel
                      </Button>
                    }
                  >
                    <div
                      style={{
                        marginBottom: 12,
                        padding: '8px 12px',
                        background: visitsList.length === 0 ? 'var(--color-blue-50)' : '#f0fdf4',
                        borderRadius: 6,
                        border: `1px solid ${visitsList.length === 0 ? 'var(--color-blue-200)' : '#bbf7d0'}`,
                        fontSize: 12,
                        color: '#334155',
                      }}
                    >
                      {visitsList.length === 0 ? (
                        <span>
                          <strong style={{ color: 'var(--color-blue-700)' }}>First Visit:</strong> All existing clinical fields and document upload are available.
                        </span>
                      ) : (
                        <span>
                          <strong style={{ color: '#15803d' }}>Subsequent Visit:</strong> Showing only Visit Date, Doctor, and document upload fields.
                        </span>
                      )}
                    </div>

                    <Form form={visitForm} layout="vertical">
                      <Row gutter={16}>
                        <Col xs={24} sm={visitsList.length === 0 ? 8 : 12}>
                          <Form.Item
                            name="visit_date"
                            label="Previous Visit Date"
                            rules={[{ required: true, message: 'Please select visit date' }]}
                            initialValue={dayjs()}
                          >
                            <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} sm={visitsList.length === 0 ? 8 : 12}>
                          <Form.Item
                            name="doctor_name"
                            label="Doctor Name"
                            rules={[{ required: true, message: 'Please enter doctor name' }]}
                          >
                            <Input placeholder="e.g. Dr. Narendran" />
                          </Form.Item>
                        </Col>
                        {visitsList.length === 0 && (
                          <Col xs={24} sm={8}>
                            <Form.Item name="department" label="Department (Optional)">
                              <Select
                                showSearch
                                allowClear
                                placeholder="Select or enter department"
                                options={DEPARTMENTS.map((d) => ({ label: d, value: d }))}
                              />
                            </Form.Item>
                          </Col>
                        )}
                      </Row>

                      {/* Clinical fields only on First Visit */}
                      {visitsList.length === 0 && (
                        <>
                          <Row gutter={16}>
                            <Col xs={24} sm={12}>
                              <Form.Item name="diagnosis" label="Diagnosis (Optional)">
                                <Input placeholder="e.g. Type 2 Diabetes, Hypertension" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} sm={12}>
                              <Form.Item name="symptoms" label="Symptoms / Complaints (Optional)">
                                <Input placeholder="e.g. Chronic cough, chest pain" />
                              </Form.Item>
                            </Col>
                          </Row>

                          <Row gutter={16}>
                            <Col xs={24} sm={12}>
                              <Form.Item name="treatment_details" label="Treatment Details (Optional)">
                                <Input.TextArea
                                  rows={2}
                                  placeholder="Prescribed medicines, dietary advice, lifestyle changes..."
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} sm={12}>
                              <Form.Item name="consultation_notes" label="Consultation Notes (Optional)">
                                <Input.TextArea
                                  rows={2}
                                  placeholder="Doctor notes, observation, followup remarks..."
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </>
                      )}

                      {/* Document Type & Document Upload directly inside the Previous Visit section */}
                      <div
                        style={{
                          marginTop: 8,
                          marginBottom: 16,
                          padding: '12px 14px',
                          background: '#ffffff',
                          borderRadius: 8,
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 12.5,
                            color: '#1e293b',
                            marginBottom: 10,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <PaperClipOutlined style={{ color: 'var(--color-blue-600)' }} />
                          Attach Medical Document for this Visit (Optional)
                        </div>
                        <Row gutter={16}>
                          <Col xs={24} sm={10}>
                            <div style={{ marginBottom: 4, fontWeight: 500, fontSize: 12, color: '#475569' }}>
                              Document Type
                            </div>
                            <Select
                              style={{ width: '100%' }}
                              value={visitDocType}
                              onChange={setVisitDocType}
                              options={DOCUMENT_TYPES.map((t) => ({ label: t, value: t }))}
                            />
                          </Col>
                          <Col xs={24} sm={14}>
                            <div style={{ marginBottom: 4, fontWeight: 500, fontSize: 12, color: '#475569' }}>
                              Document Upload (from Local Computer)
                            </div>
                            <Upload
                              beforeUpload={(file) => {
                                setVisitFile(file);
                                return false;
                              }}
                              maxCount={1}
                              fileList={visitFile ? [{ uid: '-1', name: visitFile.name, status: 'done' }] : []}
                              onRemove={() => setVisitFile(null)}
                            >
                              <Button icon={<UploadOutlined />}>
                                {visitFile ? `Selected: ${visitFile.name}` : 'Select Document from Computer'}
                              </Button>
                            </Upload>
                          </Col>
                        </Row>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <Button onClick={() => setIsAddingVisit(false)}>Cancel</Button>
                        <Button
                          type="primary"
                          onClick={handleAddVisitRecord}
                          style={{ background: 'var(--color-blue-600)' }}
                        >
                          Add to Visit List
                        </Button>
                      </div>
                    </Form>
                  </Card>
                )}

                {/* List of recorded visits in Timeline format with attached documents */}
                {visitsList.length === 0 ? (
                  <div
                    style={{
                      padding: '32px 16px',
                      textAlign: 'center',
                      background: '#f8fafc',
                      borderRadius: 8,
                      border: '1px dashed #cbd5e1',
                      color: '#64748b',
                    }}
                  >
                    <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                    No previous visits added yet. Click &ldquo;+ Add Visit&rdquo; above to record historical visits with their documents.
                  </div>
                ) : (
                  <div style={{ position: 'relative', paddingLeft: 44, marginTop: 16 }}>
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
                            border: idx === 0 ? '2px solid var(--color-blue-700)' : '2px solid #94a3b8',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: idx === 0 ? '0 2px 8px rgba(15, 118, 110, 0.35)' : '0 1px 3px rgba(0,0,0,0.06)',
                            zIndex: 2,
                            outline: '3px solid #ffffff',
                            boxSizing: 'border-box',
                          }}
                        >
                          <Calendar className={`w-3.5 h-3.5 ${idx === 0 ? 'text-white' : 'text-slate-500'}`} />
                        </div>

                        <div
                          style={{
                            background: '#ffffff',
                            border: idx === 0 ? '1px solid var(--color-blue-200)' : '1px solid #e2e8f0',
                            borderRadius: 12,
                            padding: '16px 18px',
                            boxShadow: idx === 0 ? '0 2px 8px rgba(15, 118, 110, 0.06)' : '0 1px 3px rgba(0,0,0,0.03)',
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
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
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
                                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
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
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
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
                                    <Stethoscope className="w-3.5 h-3.5" />
                                  </div>
                                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                                    Dr. {titleCase((v.doctor_name || 'Doctor not specified').replace(/^Dr\.?\s*/i, ''))}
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
                                      <Building2 className="w-3 h-3 text-slate-400" />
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
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Clinical Details */}
                            {(v.diagnosis || v.symptoms || v.treatment_details || v.consultation_notes) && (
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
                                      <Activity className="w-3 h-3 text-amber-600" />
                                      Diagnosis
                                    </div>
                                    <div style={{ marginTop: 2, fontWeight: 600, color: '#1e293b', fontSize: 12.5 }}>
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
                                      <AlertCircle className="w-3 h-3 text-slate-500" />
                                      Symptoms
                                    </div>
                                    <div style={{ marginTop: 2, color: '#334155', fontSize: 12.5 }}>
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
                                      <Pill className="w-3 h-3 text-emerald-600" />
                                      Treatment
                                    </div>
                                    <div style={{ marginTop: 2, color: '#1e293b', fontSize: 12.5 }}>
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
                                      <FileText className="w-3 h-3 text-blue-500" />
                                      Notes
                                    </div>
                                    <div style={{ marginTop: 2, color: '#475569', fontSize: 12 }}>
                                      {v.consultation_notes}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Attached Document inside this visit */}
                            {v.attached_doc && (
                              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed #e2e8f0' }}>
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    background: '#faf5ff',
                                    border: '1px solid #e9d5ff',
                                    color: '#7e22ce',
                                    fontSize: 12,
                                    fontWeight: 500,
                                  }}
                                >
                                  <Paperclip className="w-3.5 h-3.5 text-purple-600" />
                                  <span>{v.attached_doc.name}</span>
                                  <span style={{ fontSize: 11, color: '#9333ea', fontWeight: 600 }}>({v.attached_doc.type})</span>
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Bottom Navigation */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 24,
                    paddingTop: 16,
                    borderTop: '1px solid #e2e8f0',
                  }}
                >
                  <Button onClick={() => setActiveTab('basic')}>← Back to Basic Details</Button>
                  <Button
                    type="primary"
                    onClick={handleFinalSubmit}
                    loading={isSubmitting}
                    style={{ background: 'var(--color-blue-600)' }}
                  >
                    {createdPatientId ? 'Retry Failed Uploads' : 'Save Patient Details'}
                  </Button>
                </div>
              </div>
            ),
          },
        ]}
      />
    </Drawer>
  );
}

export const AddExistingPatientModal = AddExistingPatientDrawer;
