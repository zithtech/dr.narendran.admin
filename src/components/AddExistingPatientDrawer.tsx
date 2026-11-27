import {
  CalendarOutlined,
  DeleteOutlined,
  EnvironmentOutlined,
  PaperClipOutlined,
  PhoneOutlined,
  PlusOutlined,
  UploadOutlined,
  UserOutlined,
} from '@ant-design/icons';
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
  Tag,
  Timeline,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';

import {
  type CreatePreviousVisitPayload,
  existingPatientsApi,
} from '../api/existingPatientsApi';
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

  // Documents state (attached directly inside Previous Visit form)
  const [documentsList, setDocumentsList] = useState<LocalDocumentItem[]>([]);
  const [visitFile, setVisitFile] = useState<File | null>(null);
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
      if (visitFile) {
        const item: LocalDocumentItem = {
          uid: `${Date.now()}_${Math.random()}`,
          file: visitFile,
          document_type: visitDocType,
          document_date: visitDateStr,
          title: visitFile.name,
        };
        setDocumentsList((prev) => [...prev, item]);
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

  const handleFinalSubmit = async () => {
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

        if (visitFile) {
          const item: LocalDocumentItem = {
            uid: `${Date.now()}_${Math.random()}`,
            file: visitFile,
            document_type: visitDocType,
            document_date: visitDateStr,
            title: visitFile.name,
          };
          documentsList.push(item);
        }

        finalVisits = [
          {
            visit_date: visitDateStr,
            doctor_name: currentVisit.doctor_name?.trim() || null,
            department: isFirst ? (currentVisit.department || null) : null,
            diagnosis: isFirst ? (currentVisit.diagnosis?.trim() || null) : null,
            symptoms: isFirst ? (currentVisit.symptoms?.trim() || null) : null,
            treatment_details: isFirst ? (currentVisit.treatment_details?.trim() || null) : null,
            consultation_notes: isFirst ? (currentVisit.consultation_notes?.trim() || null) : null,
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
        previous_visits: finalVisits,
      };

      // 1. Create Patient & Previous Visits
      const createRes = await existingPatientsApi.create(payload);
      const patientId = createRes.patient.id;

      // 2. Upload any documents attached in previous visits
      if (documentsList.length > 0) {
        message.loading({ content: `Uploading ${documentsList.length} documents...`, key: 'doc-upload' });
        for (const doc of documentsList) {
          const formData = new FormData();
          formData.append('file', doc.file);
          formData.append('document_type', doc.document_type);
          formData.append('document_date', doc.document_date);
          formData.append('title', doc.title);
          if (doc.notes) formData.append('notes', doc.notes);
          try {
            await existingPatientsApi.uploadDocument(patientId, formData);
          } catch (uploadErr) {
            console.error('Failed to upload document:', doc.title, uploadErr);
          }
        }
        message.success({ content: 'All documents uploaded successfully!', key: 'doc-upload' });
      }

      message.success('Existing patient saved successfully!');
      form.resetFields();
      visitForm.resetFields();
      setVisitsList([]);
      setDocumentsList([]);
      setVisitFile(null);
      setActiveTab('basic');
      onSuccess();
      onClose();
    } catch (err: any) {
      message.error(err?.response?.data?.error || err?.message || 'Failed to save existing patient');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="xl"
      width={840}
      label={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#2563eb', fontWeight: 600, fontSize: 11.5 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb' }} />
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
            <span>Documents: <strong style={{ color: '#0f172a' }}>{documentsList.length}</strong></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={onClose}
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
                background: '#2563eb',
                color: '#ffffff',
                border: '1px solid #2563eb',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 600,
                boxShadow: '0 1px 3px rgba(37, 99, 235, 0.24)',
                cursor: 'pointer',
              }}
            >
              <PlusOutlined style={{ fontSize: 13 }} />
              <span>{isSubmitting ? 'Saving Patient…' : 'Save Patient Details'}</span>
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
                      <UserOutlined style={{ color: '#2563eb', fontSize: 14 }} />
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
                      <PhoneOutlined style={{ color: '#2563eb', fontSize: 14 }} />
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
                      <EnvironmentOutlined style={{ color: '#2563eb', fontSize: 14 }} />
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
                      background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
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
                    background: '#eff6ff',
                    borderRadius: 8,
                    border: '1px solid #bfdbfe',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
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
                      style={{ background: '#2563eb' }}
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
                        background: visitsList.length === 0 ? '#eff6ff' : '#f0fdf4',
                        borderRadius: 6,
                        border: `1px solid ${visitsList.length === 0 ? '#bfdbfe' : '#bbf7d0'}`,
                        fontSize: 12,
                        color: '#334155',
                      }}
                    >
                      {visitsList.length === 0 ? (
                        <span>
                          <strong style={{ color: '#1d4ed8' }}>First Visit:</strong> All existing clinical fields and document upload are available.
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
                          <PaperClipOutlined style={{ color: '#2563eb' }} />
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
                          style={{ background: '#2563eb' }}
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
                    No previous visits added yet. Click &ldquo;+ Add Visit&rdquo; above to record historical visits with their documents.
                  </div>
                ) : (
                  <div style={{ marginTop: 12, paddingLeft: 4 }}>
                    <Timeline
                      mode="left"
                      items={visitsList.map((v, idx) => ({
                        color: idx === 0 ? '#2563eb' : '#64748b',
                        dot: (
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: '50%',
                              background: idx === 0 ? '#2563eb' : '#eff6ff',
                              color: idx === 0 ? '#ffffff' : '#2563eb',
                              border: `2px solid ${idx === 0 ? '#2563eb' : '#93c5fd'}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 12,
                            }}
                          >
                            <CalendarOutlined />
                          </div>
                        ),
                        children: (
                          <Card
                            size="small"
                            style={{
                              marginBottom: 12,
                              borderRadius: 8,
                              borderColor: '#e2e8f0',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                              marginLeft: 6,
                            }}
                            title={
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                                  📅 {v.visit_date}
                                </Tag>
                                {idx === 0 && (
                                  <Tag color="green" style={{ fontSize: 11, fontWeight: 600 }}>
                                    Most Recent
                                  </Tag>
                                )}
                                <span style={{ fontWeight: 600, color: '#0f172a' }}>
                                  👨‍⚕️ {v.doctor_name || 'Doctor not specified'}
                                </span>
                                {v.department && <Tag color="cyan">{v.department}</Tag>}
                              </div>
                            }
                            extra={
                              <Button
                                type="text"
                                danger
                                size="small"
                                icon={<DeleteOutlined />}
                                onClick={() => handleRemoveVisit(idx)}
                              >
                                Remove
                              </Button>
                            }
                          >
                            <div style={{ fontSize: 13, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}>
                              {v.diagnosis && (
                                <div>
                                  <strong style={{ color: '#475569' }}>Diagnosis: </strong>
                                  <span>{v.diagnosis}</span>
                                </div>
                              )}
                              {v.symptoms && (
                                <div>
                                  <strong style={{ color: '#475569' }}>Symptoms: </strong>
                                  <span>{v.symptoms}</span>
                                </div>
                              )}
                              {v.treatment_details && (
                                <div style={{ gridColumn: '1 / -1' }}>
                                  <strong style={{ color: '#475569' }}>Treatment: </strong>
                                  <span>{v.treatment_details}</span>
                                </div>
                              )}
                              {v.consultation_notes && (
                                <div style={{ gridColumn: '1 / -1', color: '#64748b', fontStyle: 'italic' }}>
                                  Notes: {v.consultation_notes}
                                </div>
                              )}
                            </div>

                            {/* Attached Document inside this visit */}
                            {v.attached_doc && (
                              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed #e2e8f0' }}>
                                <Tag color="purple" style={{ fontSize: 11, padding: '3px 8px' }}>
                                  <PaperClipOutlined /> {v.attached_doc.name} ({v.attached_doc.type})
                                </Tag>
                              </div>
                            )}
                          </Card>
                        ),
                      }))}
                    />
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
                    style={{ background: '#2563eb' }}
                  >
                    Save Patient Details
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
