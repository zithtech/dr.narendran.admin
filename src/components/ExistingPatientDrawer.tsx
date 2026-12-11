import {
  CalendarOutlined,
  EditOutlined,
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
  Download,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Pill,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import {
  Button,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';

import {
  type CreatePreviousVisitPayload,
  type ExistingPatientDetailResponse,
  existingPatientsApi,
  type PatientPreviousVisit,
} from '../api/existingPatientsApi';
import { formatPatientAge, titleCase } from '../lib/format';
import { Drawer } from './ui/Drawer';

export interface ExistingPatientDrawerProps {
  patientId: string | null;
  open: boolean;
  onClose: () => void;
  onRefreshList?: () => void;
  mode?: 'view' | 'edit';
  initialTab?: 'basic' | 'visits';
  autoOpenAddVisit?: boolean;
}

const DOCUMENT_TYPES = [
  'Previous Prescription',
  'Lab Report',
  'Scan Report',
  'X-Ray Report',
  'Discharge Summary',
  'Other Medical Document',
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

  // Calculate age from date of birth
  const handleDobChange = (date: dayjs.Dayjs | null) => {
    if (date) {
      const years = dayjs().diff(date, 'year');
      patientForm.setFieldsValue({ age: years });
    }
  };

  // Calculate approximate date of birth from age
  const handleAgeChange = (age: number | null) => {
    if (age && age > 0) {
      const approxDob = dayjs().subtract(age, 'year').startOf('year');
      patientForm.setFieldsValue({ date_of_birth: approxDob });
    }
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

      const dob = res.patient.date_of_birth ? dayjs(res.patient.date_of_birth) : null;
      const ageVal = dob ? dayjs().diff(dob, 'year') : null;
      patientForm.setFieldsValue({
        name: res.patient.name,
        phone: res.patient.phone,
        email: res.patient.email,
        date_of_birth: dob,
        age: ageVal,
        gender: res.patient.gender,
        blood_group: res.patient.blood_group,
        address_line_1: res.patient.address_line_1,
        address_line_2: res.patient.address_line_2,
        city: res.patient.city,
        state: res.patient.state,
        pincode: res.patient.pincode,
      });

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
        address: [values.address_line_1, values.address_line_2, values.city].filter(Boolean).join(', ') || null,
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
        department: isFirstVisit ? (values.department || null) : null,
        diagnosis: isFirstVisit ? (values.diagnosis ? values.diagnosis.trim() : null) : null,
        symptoms: isFirstVisit ? (values.symptoms ? values.symptoms.trim() : null) : null,
        treatment_details: isFirstVisit ? (values.treatment_details ? values.treatment_details.trim() : null) : null,
        consultation_notes: isFirstVisit ? (values.consultation_notes ? values.consultation_notes.trim() : null) : null,
      };

      let targetVisitId: string | undefined = editingVisit?.id;
      if (editingVisit) {
        await existingPatientsApi.updateVisit(patientId, editingVisit.id, payload);
        message.success('Visit record updated successfully');
      } else {
        const createRes = await existingPatientsApi.addVisit(patientId, payload);
        targetVisitId = createRes?.id;
        message.success(isFirstVisit ? 'First visit added successfully' : 'Subsequent visit added successfully');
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
          const reason = (uploadErr as { response?: { data?: { error?: string } } })?.response?.data?.error;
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
  const previousVisitDate = visits.length > 0 && visits[0]?.visit_date ? visits[0].visit_date : null;

  return (
    <>
      <Drawer
        className="ui-theme-teal"
        open={open}
        onClose={onClose}
        width={820}
        size="xl"
        label={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--color-blue-600)', fontWeight: 600, fontSize: 11.5 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-blue-600)' }} />
            {isEditing ? 'Edit Existing Patient' : 'Existing Patient Profile'}
          </span>
        }
        headerActions={
          !isEditing ? (
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => {
                setIsEditing(true);
                setActiveTab('basic');
              }}
              style={{ fontSize: 12, borderColor: 'var(--color-blue-200)', color: 'var(--color-blue-700)', background: 'var(--color-blue-50)' }}
            >
              Edit
            </Button>
          ) : (
            <Button
              size="small"
              onClick={() => setIsEditing(false)}
              style={{ fontSize: 12 }}
            >
              Cancel Edit
            </Button>
          )
        }
        hero={
          p ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 18,
                  boxShadow: '0 2px 8px rgba(15, 118, 110, 0.25)',
                  flexShrink: 0,
                }}
              >
                {p.name.slice(0, 2).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                    {p.name}
                  </h2>
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontWeight: 700,
                      fontSize: 12,
                      color: '#0284c7',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    {p.patient_id}
                  </span>
                  {p.blood_group && <Tag color="volcano" style={{ fontWeight: 600 }}>{p.blood_group}</Tag>}
                  {p.gender && <Tag color="blue">{p.gender}</Tag>}
                  {p.date_of_birth && (
                    <span style={{ fontSize: 12, color: '#64748b' }}>
                      {formatPatientAge(p.date_of_birth)}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  {p.phone && <span>{p.phone} · </span>}
                  {p.email && <span>{p.email} · </span>}
                  <span>Added {p.created_at ? dayjs(p.created_at).format('MMM D, YYYY') : 'Recently'}</span>
                </div>
              </div>
            </div>
          ) : undefined
        }
        stats={
          p ? [
            { label: 'Previous Visits', value: visits.length, icon: <CalendarOutlined style={{ color: 'var(--color-blue-600)', fontSize: 12 }} /> },
            { label: 'Previous Visit Date', value: previousVisitDate || 'None', icon: <CalendarOutlined style={{ color: '#059669', fontSize: 12 }} /> },
            { label: 'Attached Documents', value: `${docs.length} files`, icon: <PaperClipOutlined style={{ color: '#7c3aed', fontSize: 12 }} /> },
          ] : undefined
        }
        loading={loading}
        loadingText="Loading existing patient records..."
        footer={
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              width: '100%',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              {isEditing ? (
                <span style={{ fontSize: 12, color: '#d97706', fontWeight: 600 }}>
                  Editing Basic Details
                </span>
              ) : (
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Patient ID: <strong style={{ color: '#0284c7', fontFamily: 'monospace' }}>{p?.patient_id || '—'}</strong>
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {isEditing ? (
                <>
                  <button
                    type="button"
                    className="ui-btn ui-btn-neutral"
                    onClick={() => setIsEditing(false)}
                    disabled={isUpdatingPatient}
                    style={{ fontSize: 12.5, height: 35, padding: '0 14px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="ui-btn"
                    onClick={handleUpdatePatient}
                    disabled={isUpdatingPatient}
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
                    <EditOutlined style={{ fontSize: 14 }} />
                    <span>{isUpdatingPatient ? 'Saving…' : 'Save Changes'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="ui-btn ui-btn-neutral"
                    onClick={onClose}
                    style={{ fontSize: 12.5, height: 35, padding: '0 14px' }}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="ui-btn ui-btn-neutral"
                    onClick={() => handleOpenVisitModal()}
                    style={{
                      fontSize: 12.5,
                      height: 35,
                      padding: '0 14px',
                      color: 'var(--color-blue-700)',
                      background: 'var(--color-blue-50)',
                      border: '1px solid var(--color-blue-100)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                    title="Add Subsequent Visit"
                  >
                    <CalendarOutlined style={{ fontSize: 14 }} />
                    <span>Add Visit</span>
                  </button>
                  <button
                    type="button"
                    className="ui-btn"
                    onClick={() => {
                      setIsEditing(true);
                      setActiveTab('basic');
                    }}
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
                    title="Edit Patient Details"
                  >
                    <EditOutlined style={{ fontSize: 14 }} />
                    <span>Edit Patient</span>
                  </button>
                </>
              )}
            </div>
          </div>
        }
      >
        {loading || !p ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
            Loading existing patient records...
          </div>
        ) : (
          /* Tab Sequence: 1. Basic Details, 2. Previous Visit, 3. Medical History */
          <Tabs
            activeKey={activeTab}
            onChange={(key) => setActiveTab(key)}
            items={[
              /* 1. Basic Details (Keep all existing fields) */
              {
                key: 'basic',
                label: (
                  <span>
                    <UserOutlined /> Basic Details
                  </span>
                ),
                children: (
                  <div>
                    {!isEditing ? (
                      /* Read-Only View Mode */
                      <div style={{ marginTop: 12 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 16,
                            paddingBottom: 12,
                            borderBottom: '1px solid #e2e8f0',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 14 }}>
                              Patient Personal & Contact Information
                            </div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              Registered demographics and address details.
                            </div>
                          </div>
                          <Button
                            type="primary"
                            icon={<EditOutlined />}
                            onClick={() => setIsEditing(true)}
                            style={{ background: 'var(--color-blue-600)' }}
                          >
                            Edit Basic Details
                          </Button>
                        </div>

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

                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                              gap: 14,
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Full Name
                              </div>
                              <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                                {p.name}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Patient ID
                              </div>
                              <div style={{ fontSize: 13, fontFamily: 'monospace', fontWeight: 700, color: '#0284c7', marginTop: 2 }}>
                                {p.patient_id}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Date of Birth / Age
                              </div>
                              <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>
                                {p.date_of_birth ? `${p.date_of_birth} (${formatPatientAge(p.date_of_birth)})` : 'Not specified'}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Gender
                              </div>
                              <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>
                                {p.gender ? titleCase(p.gender) : 'Not specified'}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Blood Group
                              </div>
                              <div style={{ fontSize: 13, fontWeight: 600, color: '#dc2626', marginTop: 2 }}>
                                {p.blood_group || 'Not specified'}
                              </div>
                            </div>
                          </div>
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

                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                              gap: 14,
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Phone Number
                              </div>
                              <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>
                                {p.phone || 'No phone number'}
                              </div>
                            </div>

                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                                Email Address
                              </div>
                              <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>
                                {p.email || 'No email address'}
                              </div>
                            </div>
                          </div>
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

                          <div>
                            <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                              Address
                            </div>
                            <div style={{ fontSize: 13, color: '#1e293b', marginTop: 2 }}>
                              {[p.address_line_1, p.address_line_2, p.city, p.state, p.pincode].filter(Boolean).join(', ') || 'No address provided'}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Editable Form Mode (Keep all existing fields) */
                      <div style={{ marginTop: 12 }}>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 16,
                            paddingBottom: 12,
                            borderBottom: '1px solid #e2e8f0',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a', fontSize: 14 }}>
                              Edit Patient Basic Details
                            </div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              Update demographic, contact, and address details.
                            </div>
                          </div>
                          <Button onClick={() => setIsEditing(false)}>
                            Cancel Edit
                          </Button>
                        </div>

                        <Form form={patientForm} layout="vertical">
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
                                  label="Patient Name"
                                  name="name"
                                  rules={[{ required: true, message: 'Please enter patient name' }]}
                                >
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={6}>
                                <Form.Item label="Gender" name="gender">
                                  <Select
                                    size="large"
                                    options={[
                                      { label: 'Male', value: 'MALE' },
                                      { label: 'Female', value: 'FEMALE' },
                                      { label: 'Other', value: 'OTHER' },
                                    ]}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={6}>
                                <Form.Item label="Blood Group" name="blood_group">
                                  <Select
                                    size="large"
                                    allowClear
                                    options={['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(
                                      (g) => ({ label: g, value: g }),
                                    )}
                                  />
                                </Form.Item>
                              </Col>
                            </Row>
                            <Row gutter={16}>
                              <Col xs={24} sm={12}>
                                <Form.Item label="Date of Birth" name="date_of_birth">
                                  <DatePicker
                                    style={{ width: '100%' }}
                                    size="large"
                                    format="YYYY-MM-DD"
                                    onChange={handleDobChange}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={12}>
                                <Form.Item label="Age (Years)" name="age">
                                  <InputNumber
                                    style={{ width: '100%' }}
                                    size="large"
                                    min={0}
                                    max={130}
                                    placeholder="Age in years"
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
                                <Form.Item label="Phone Number" name="phone">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={12}>
                                <Form.Item label="Email Address" name="email">
                                  <Input size="large" />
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
                                <Form.Item label="Address Line 1" name="address_line_1">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={12}>
                                <Form.Item label="Address Line 2" name="address_line_2">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                            </Row>
                            <Row gutter={16}>
                              <Col xs={24} sm={8}>
                                <Form.Item label="City" name="city">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={8}>
                                <Form.Item label="State" name="state">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                              <Col xs={24} sm={8}>
                                <Form.Item label="Pincode" name="pincode">
                                  <Input size="large" />
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                            <Button onClick={() => setIsEditing(false)}>
                              Cancel
                            </Button>
                            <Button
                              type="primary"
                              onClick={handleUpdatePatient}
                              loading={isUpdatingPatient}
                              style={{ background: 'var(--color-blue-600)' }}
                            >
                              Save Patient Changes
                            </Button>
                          </div>
                        </Form>
                      </div>
                    )}
                  </div>
                ),
              },

              /* 2. Previous Visit (Includes Document Type and Document Upload fields inside it) */
              {
                key: 'visits',
                label: (
                  <span>
                    <CalendarOutlined /> Previous Visit
                  </span>
                ),
                children: (
                  <div style={{ marginTop: 12 }}>
                    {/* Previous Visit Date Highlight Banner */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 18,
                        padding: '14px 18px',
                        background: 'var(--color-blue-50)',
                        borderRadius: 10,
                        border: '1px solid var(--color-blue-200)',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 10,
                            background: 'var(--color-blue-600)',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: '0 2px 6px rgba(15, 118, 110, 0.25)',
                          }}
                        >
                          <Calendar className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-blue-700)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Previous Visit Date
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 1 }}>
                            {previousVisitDate ? (
                              <span>
                                {previousVisitDate}
                                {visits[0]?.doctor_name && (
                                  <span style={{ fontSize: 13, fontWeight: 500, color: '#475569', marginLeft: 8 }}>
                                    (with Dr. {titleCase(visits[0].doctor_name.replace(/^Dr\.?\s*/i, ''))})
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span style={{ color: '#64748b', fontSize: 13, fontWeight: 400 }}>
                                No previous visits recorded
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => handleOpenVisitModal()}
                        style={{ background: 'var(--color-blue-600)', boxShadow: '0 2px 6px rgba(15, 118, 110, 0.28)' }}
                      >
                        {visits.length === 0 ? '+ Add First Visit' : '+ Add Subsequent Visit'}
                      </Button>
                    </div>

                    {/* Visit History Timeline UI */}
                    {visits.length === 0 ? (
                      <div
                        style={{
                          padding: 36,
                          textAlign: 'center',
                          background: '#f8fafc',
                          borderRadius: 10,
                          border: '1px dashed #cbd5e1',
                        }}
                      >
                        <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                        <p style={{ color: '#64748b', marginBottom: 14, fontSize: 13 }}>
                          No previous visits recorded for this patient yet.
                        </p>
                        <Button
                          type="primary"
                          icon={<PlusOutlined />}
                          onClick={() => handleOpenVisitModal()}
                          style={{ background: 'var(--color-blue-600)' }}
                        >
                          Add First Visit
                        </Button>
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

                        {visits.map((v, idx) => (
                          <div key={v.id} style={{ position: 'relative', marginBottom: 18 }}>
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
                                {/* Timeline Node Header: Visit Date & Doctor Details */}
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start',
                                    gap: 12,
                                    paddingBottom: 12,
                                    borderBottom: '1px solid #f1f5f9',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <div>
                                    {/* Date & Tag */}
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
                                          Most Recent Visit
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
                                          Visit #{visits.length - idx}
                                        </span>
                                      )}
                                    </div>

                                    {/* Doctor Details */}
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

                                  {/* Actions */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <Tooltip title="Edit Visit Details">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenVisitModal(v)}
                                        style={{
                                          width: 30,
                                          height: 30,
                                          borderRadius: 6,
                                          border: '1px solid #e2e8f0',
                                          background: '#ffffff',
                                          color: '#d97706',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          cursor: 'pointer',
                                          transition: 'all 0.15s ease',
                                        }}
                                        onMouseEnter={(e) => {
                                          e.currentTarget.style.background = '#fef3c7';
                                          e.currentTarget.style.borderColor = '#fde68a';
                                        }}
                                        onMouseLeave={(e) => {
                                          e.currentTarget.style.background = '#ffffff';
                                          e.currentTarget.style.borderColor = '#e2e8f0';
                                        }}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                    </Tooltip>
                                    <Popconfirm
                                      title="Delete visit record?"
                                      description="Are you sure you want to delete this historical visit?"
                                      onConfirm={() => handleDeleteVisit(v.id)}
                                      okText="Delete"
                                      okButtonProps={{ danger: true }}
                                    >
                                      <Tooltip title="Delete Visit">
                                        <button
                                          type="button"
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
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </Tooltip>
                                    </Popconfirm>
                                  </div>
                                </div>

                                {/* Visit Clinical Details Grid */}
                                {(v.diagnosis || v.symptoms || v.treatment_details || v.consultation_notes) && (
                                  <div
                                    style={{
                                      display: 'grid',
                                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                                      gap: 10,
                                      marginTop: 12,
                                    }}
                                  >
                                    {v.diagnosis && (
                                      <div
                                        style={{
                                          background: '#fffbeb',
                                          border: '1px solid #fef3c7',
                                          borderRadius: 8,
                                          padding: '8px 12px',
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
                                            letterSpacing: '0.03em',
                                          }}
                                        >
                                          <Activity className="w-3.5 h-3.5 text-amber-600" />
                                          Diagnosis
                                        </div>
                                        <div style={{ marginTop: 3, fontWeight: 600, color: '#1e293b', fontSize: 13 }}>
                                          {v.diagnosis}
                                        </div>
                                      </div>
                                    )}

                                    {v.symptoms && (
                                      <div
                                        style={{
                                          background: '#f8fafc',
                                          border: '1px solid #f1f5f9',
                                          borderRadius: 8,
                                          padding: '8px 12px',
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
                                            letterSpacing: '0.03em',
                                          }}
                                        >
                                          <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
                                          Symptoms / Complaints
                                        </div>
                                        <div style={{ marginTop: 3, color: '#334155', fontSize: 13 }}>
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
                                          borderRadius: 8,
                                          padding: '8px 12px',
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
                                            letterSpacing: '0.03em',
                                          }}
                                        >
                                          <Pill className="w-3.5 h-3.5 text-emerald-600" />
                                          Treatment Details
                                        </div>
                                        <div style={{ marginTop: 3, color: '#1e293b', fontSize: 13 }}>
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
                                          borderRadius: 8,
                                          padding: '8px 12px',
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
                                            letterSpacing: '0.03em',
                                          }}
                                        >
                                          <FileText className="w-3.5 h-3.5 text-blue-500" />
                                          Consultation Notes
                                        </div>
                                        <div style={{ marginTop: 3, color: '#475569', fontSize: 12.5, lineHeight: 1.5 }}>
                                          {v.consultation_notes}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Attached Medical Documents for this visit */}
                                {v.documents && v.documents.length > 0 && (
                                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}>
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        color: '#64748b',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.03em',
                                        marginBottom: 8,
                                      }}
                                    >
                                      <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                                      Attached Documents ({v.documents.length})
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                      {v.documents.map((doc) => (
                                        <div
                                          key={doc.id}
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: '7px 12px',
                                            background: '#f8fafc',
                                            border: '1px solid #e2e8f0',
                                            borderRadius: 8,
                                          }}
                                        >
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                                            <div
                                              style={{
                                                width: 26,
                                                height: 26,
                                                borderRadius: 6,
                                                background: 'var(--color-blue-50)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                color: 'var(--color-blue-600)',
                                                flexShrink: 0,
                                              }}
                                            >
                                              <FileText className="w-3.5 h-3.5" />
                                            </div>
                                            <span
                                              style={{
                                                fontSize: 12.5,
                                                fontWeight: 600,
                                                color: '#0f172a',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                              }}
                                            >
                                              {doc.title || doc.file_name}
                                            </span>
                                            <Tag color="purple" style={{ fontSize: 10.5, borderRadius: 4, margin: 0 }}>
                                              {doc.document_type}
                                            </Tag>
                                            {doc.document_date && (
                                              <span style={{ fontSize: 11, color: '#64748b' }}>Dated: {doc.document_date}</span>
                                            )}
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                            <Tooltip title="Download Document">
                                              <button
                                                type="button"
                                                disabled={downloadingDocId === doc.id}
                                                onClick={() => void handleDownloadDocument(doc)}
                                                style={{
                                                  width: 26,
                                                  height: 26,
                                                  borderRadius: 6,
                                                  border: '1px solid #e2e8f0',
                                                  background: '#ffffff',
                                                  color: '#0284c7',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center',
                                                  cursor: downloadingDocId === doc.id ? 'not-allowed' : 'pointer',
                                                  opacity: downloadingDocId === doc.id ? 0.6 : 1,
                                                }}
                                              >
                                                {downloadingDocId === doc.id ? (
                                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                                                ) : (
                                                  <Download className="w-3.5 h-3.5" />
                                                )}
                                              </button>
                                            </Tooltip>
                                            <Popconfirm
                                              title="Delete this medical document?"
                                              onConfirm={() => handleDeleteDocument(doc.id)}
                                              okText="Delete"
                                              okButtonProps={{ danger: true }}
                                            >
                                              <Tooltip title="Delete Document">
                                                <button
                                                  type="button"
                                                  style={{
                                                    width: 26,
                                                    height: 26,
                                                    borderRadius: 6,
                                                    border: '1px solid #e2e8f0',
                                                    background: '#ffffff',
                                                    color: '#ef4444',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    cursor: 'pointer',
                                                  }}
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </Tooltip>
                                            </Popconfirm>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                    {/* Any other unassigned patient documents if present */}
                    {docs.filter((doc) => !visits.some((v) => v.documents?.some((vd) => vd.id === doc.id))).length > 0 && (
                      <div
                        style={{
                          marginTop: 18,
                          padding: '14px 18px',
                          background: '#ffffff',
                          borderRadius: 10,
                          border: '1px solid #e2e8f0',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: '#475569',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                            marginBottom: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Paperclip className="w-4 h-4 text-blue-600" />
                            <span>Other Attached Documents</span>
                          </div>
                          <Tag color="default" style={{ fontSize: 11, borderRadius: 10, margin: 0 }}>
                            {docs.filter((doc) => !visits.some((v) => v.documents?.some((vd) => vd.id === doc.id))).length}
                          </Tag>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {docs
                            .filter((doc) => !visits.some((v) => v.documents?.some((vd) => vd.id === doc.id)))
                            .map((doc) => (
                              <div
                                key={doc.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '7px 12px',
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: 8,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                                  <div
                                    style={{
                                      width: 26,
                                      height: 26,
                                      borderRadius: 6,
                                      background: 'var(--color-blue-50)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: 'var(--color-blue-600)',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                  </div>
                                  <span
                                    style={{
                                      fontSize: 12.5,
                                      fontWeight: 600,
                                      color: '#0f172a',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {doc.title || doc.file_name}
                                  </span>
                                  <Tag color="purple" style={{ fontSize: 10.5, borderRadius: 4, margin: 0 }}>
                                    {doc.document_type}
                                  </Tag>
                                  {doc.document_date && (
                                    <span style={{ fontSize: 11, color: '#64748b' }}>Dated: {doc.document_date}</span>
                                  )}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                  <Tooltip title="Download Document">
                                    <button
                                      type="button"
                                      disabled={downloadingDocId === doc.id}
                                      onClick={() => void handleDownloadDocument(doc)}
                                      style={{
                                        width: 26,
                                        height: 26,
                                        borderRadius: 6,
                                        border: '1px solid #e2e8f0',
                                        background: '#ffffff',
                                        color: '#0284c7',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: downloadingDocId === doc.id ? 'not-allowed' : 'pointer',
                                        opacity: downloadingDocId === doc.id ? 0.6 : 1,
                                      }}
                                    >
                                      {downloadingDocId === doc.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                                      ) : (
                                        <Download className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </Tooltip>
                                  <Popconfirm
                                    title="Delete this medical document?"
                                    onConfirm={() => handleDeleteDocument(doc.id)}
                                    okText="Delete"
                                    okButtonProps={{ danger: true }}
                                  >
                                    <Tooltip title="Delete Document">
                                      <button
                                        type="button"
                                        style={{
                                          width: 26,
                                          height: 26,
                                          borderRadius: 6,
                                          border: '1px solid #e2e8f0',
                                          background: '#ffffff',
                                          color: '#ef4444',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          cursor: 'pointer',
                                        }}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </Tooltip>
                                  </Popconfirm>
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Drawer>

      {/* Add / Edit Visit Modal with Embedded Document Type & Upload Fields */}
      <Modal
        className="ui-theme-teal"
        title={
          editingVisit
            ? isFirstVisit
              ? 'Edit First Visit Record'
              : 'Edit Subsequent Visit'
            : isFirstVisit
            ? 'Add First Visit'
            : 'Add Subsequent Visit'
        }
        open={isVisitModalOpen}
        onCancel={() => setIsVisitModalOpen(false)}
        footer={null}
        width={620}
      >
        <div
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            background: isFirstVisit ? 'var(--color-blue-50)' : '#f0fdf4',
            borderRadius: 8,
            border: `1px solid ${isFirstVisit ? 'var(--color-blue-200)' : '#bbf7d0'}`,
            fontSize: 12.5,
            color: '#334155',
          }}
        >
          {isFirstVisit ? (
            <div>
              <span style={{ fontWeight: 700, color: 'var(--color-blue-700)' }}>First Visit:</span> Recording initial visit for{' '}
              <strong style={{ color: '#0f172a' }}>{p?.name}</strong> ({p?.patient_id}). All medical history and document upload fields are available.
            </div>
          ) : (
            <div>
              <span style={{ fontWeight: 700, color: '#15803d' }}>Subsequent Visit:</span> Recording new visit for existing patient{' '}
              <strong style={{ color: '#0f172a' }}>{p?.name}</strong> ({p?.patient_id}). Showing only Visit Date, Doctor, and document upload fields.
            </div>
          )}
        </div>

        <Form form={visitForm} layout="vertical" onFinish={handleSaveVisit}>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Visit Date"
                name="visit_date"
                rules={[{ required: true, message: 'Please select visit date' }]}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  format="YYYY-MM-DD"
                  disabledDate={(d) => d && d.isAfter(dayjs())}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Doctor"
                name="doctor_name"
                rules={[{ required: true, message: 'Please enter doctor name' }]}
              >
                <Input placeholder="e.g. Dr. S. Narendran" />
              </Form.Item>
            </Col>
          </Row>

          {/* Conditional Field Display: Only display remaining fields on First Visit */}
          {isFirstVisit && (
            <>
              <Form.Item label="Department (Optional)" name="department">
                <Select
                  placeholder="Select department (Optional)"
                  showSearch
                  allowClear
                  options={DEPARTMENTS.map((d) => ({ label: d, value: d }))}
                />
              </Form.Item>

              <Form.Item label="Diagnosis (Optional)" name="diagnosis">
                <Input placeholder="e.g. Hypertension, Gastritis (Optional)" />
              </Form.Item>

              <Form.Item label="Symptoms / Complaints (Optional)" name="symptoms">
                <Input placeholder="e.g. Chest tightness, dizziness (Optional)" />
              </Form.Item>

              <Form.Item label="Treatment Details (Optional)" name="treatment_details">
                <Input.TextArea rows={2} placeholder="Medications, procedures, or therapy given (Optional)" />
              </Form.Item>

              <Form.Item label="Consultation Notes (Optional)" name="consultation_notes">
                <Input.TextArea rows={2} placeholder="Any doctor remarks or follow-up instructions (Optional)" />
              </Form.Item>
            </>
          )}

          {/* Document Type & Document Upload directly inside the Previous Visit section */}
          <div
            style={{
              marginTop: 10,
              marginBottom: 16,
              padding: '12px 14px',
              background: '#f8fafc',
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
              Attach Medical Document (Optional)
            </div>
            <Row gutter={12}>
              <Col xs={24} sm={10}>
                <div style={{ marginBottom: 4, fontWeight: 500, fontSize: 12, color: '#475569' }}>
                  Document Type
                </div>
                <Select
                  value={uploadDocType}
                  onChange={setUploadDocType}
                  style={{ width: '100%' }}
                  options={DOCUMENT_TYPES.map((t) => ({ label: t, value: t }))}
                />
              </Col>
              <Col xs={24} sm={14}>
                <div style={{ marginBottom: 4, fontWeight: 500, fontSize: 12, color: '#475569' }}>
                  Document Upload (from Local Computer)
                </div>
                <Upload
                  beforeUpload={(file) => {
                    setUploadFile(file);
                    return false;
                  }}
                  maxCount={1}
                  fileList={uploadFile ? [{ uid: '-1', name: uploadFile.name, status: 'done' }] : []}
                  onRemove={() => setUploadFile(null)}
                >
                  <Button icon={<UploadOutlined />}>
                    {uploadFile ? `Selected: ${uploadFile.name}` : 'Select Document from Computer'}
                  </Button>
                </Upload>
              </Col>
            </Row>
          </div>

          <div style={{ textAlign: 'right', marginTop: 16 }}>
            <Space>
              <Button onClick={() => setIsVisitModalOpen(false)}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={isSubmittingVisit} style={{ background: 'var(--color-blue-600)' }}>
                Save Visit
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>
    </>
  );
}
