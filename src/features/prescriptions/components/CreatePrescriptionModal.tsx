import { App, AutoComplete, Drawer, Dropdown, Select, Spin, Tag, Tooltip } from 'antd';
import dayjs from 'dayjs';
import {
  Building2,
  Calendar,
  ChevronDown,
  Clock,
  Droplet,
  Eye,
  FlaskConical,
  HeartPulse,
  MapPin,
  Package,
  Phone,
  Pill,
  Plus,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Thermometer,
  Trash2,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { medicinePackagesApi } from '../../../api/medicinePackagesApi';
import MedicineModal from '../../../components/MedicineModal';
import { SearchableSelect, type SearchableSelectOption } from '../../../components/ui/SearchableSelect';
import { isDoctorRole, usePermission } from '../../../context/PermissionContext';
import { loadRecent } from '../../../lib/recentLoads';
import type { Medicine, MedicinePackage } from '../../../types/pharmacy';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import {
  type CreatePrescriptionPayload,
  type Prescription,
  prescriptionsApi,
} from '../api/prescriptionsApi';
import { prescriptionTemplatesApi } from '../services/prescriptionTemplatesApi';
import type { LetterPadDataContext, PrescriptionTemplate } from '../types/template';
import { PrescriptionPreviewModal } from './PrescriptionPreviewModal';
import { formatPatientDisplayName } from '../../../lib/format';

interface PatientOption {
  id: string;
  patient_id?: string | null | undefined;
  name: string;
  phone?: string | undefined;
  gender?: string | undefined;
  date_of_birth?: string | undefined;
  blood_group?: string | null | undefined;
  height_cm?: number | null | undefined;
  weight_kg?: number | null | undefined;
  blood_pressure?: string | null | undefined;
  blood_sugar?: string | null | undefined;
  body_temperature?: string | null | undefined;
  custom_vitals?: any;
}

interface DoctorOption {
  id: string;
  name: string;
  specialization?: string | undefined;
}

export interface LinkedLabItem {
  id: string;
  name: string;
  phone?: string | null | undefined;
  email?: string | null | undefined;
  address_line_1?: string | null | undefined;
  address_line_2?: string | null | undefined;
  city?: string | null | undefined;
  state?: string | null | undefined;
  pincode?: string | null | undefined;
  start_time?: string | null | undefined;
  end_time?: string | null | undefined;
  map_link?: string | null | undefined;
  services?: { id: string; name: string }[] | undefined;
  status?: string | undefined;
}

export interface PharmacyMedicineVariant {
  id: string;
  strength: string;
  strength_unit?: string | null | undefined;
  dosage_form: string;
  available_quantity?: number | null | undefined;
  mrp?: number | null | undefined;
  final_price?: number | null | undefined;
  variant_code?: string | null | undefined;
  status?: string | undefined;
}

export interface MedicineRow {
  key: string;
  medicineId?: string | undefined;
  name: string;
  // Pharmacy module populated fields
  genericName?: string | undefined;
  dosageForm?: string | undefined;
  strength: string;
  dosage: string;
  therapeuticCategory?: string | undefined;
  subCategory?: string | undefined;
  manufacturer?: string | undefined;
  prescriptionRequired?: boolean | undefined;
  mrp?: number | null | undefined;
  finalPrice?: number | null | undefined;
  availableStock?: number | null | undefined;
  variants?: PharmacyMedicineVariant[] | undefined;
  selectedVariantId?: string | undefined;
  // Prescription clinical fields
  frequency: string;
  duration: string;
  mealTiming: string;
  instructions: string;
  prescribedQuantity: number;
}

export interface LabRow {
  key: string;
  labTestId?: string | undefined;
  testName: string;
  instructions: string;
  labId?: string | undefined;
  selectedLab?: LinkedLabItem | null | undefined;
}

interface CreatePrescriptionModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (prescription: Prescription) => void;
  /** If creating for a specific patient */
  preselectedPatient?: {
    id: string;
    patient_id?: string | null | undefined;
    name: string;
    phone?: string | undefined;
    gender?: string | undefined;
    date_of_birth?: string | undefined;
  } | undefined;
  /** Initial diagnosis passed from Plan of Management */
  initialDiagnosis?: string | undefined;
  /** Initial lab investigations ordered from Plan of Management */
  initialLabTests?: string[] | undefined;
  /** If creating for a specific appointment/consultation */
  appointmentId?: string | undefined;
  appointmentToken?: string | number | undefined;
  appointmentDoctorId?: string | undefined;
  /** If editing an existing prescription */
  editingPrescription?: Prescription | null | undefined;
  zIndex?: number | undefined;
}

const COMMON_DIAGNOSES = [
  'General Consultation',
  'Hypertension',
  'Type 2 Diabetes Mellitus',
  'Upper Respiratory Infection',
  'Acute Gastritis',
  'Viral Fever',
  'Migraine / Headache',
  'Allergic Rhinitis',
  'Musculoskeletal Pain',
  'Dyslipidemia',
];

/** Controls a blocked Save / Preview can move focus to (not hidden native selects). */
const FOCUSABLE_CONTROL = 'input:not([disabled]):not([tabindex="-1"]), button:not([disabled]), [tabindex="0"]';

const COMMON_FREQUENCIES = [
  { label: '1-0-1 (Twice daily)', value: '1-0-1' },
  { label: '1-0-0 (Morning)', value: '1-0-0' },
  { label: '0-0-1 (Night)', value: '0-0-1' },
  { label: '1-1-1 (Thrice daily)', value: '1-1-1' },
  { label: '1-1-1-1 (4 times daily)', value: '1-1-1-1' },
  { label: 'SOS (As needed)', value: 'SOS' },
];

const COMMON_MEAL_TIMINGS = ['After Food', 'Before Food', 'With Food', 'Empty Stomach'];

const COMMON_DURATIONS = ['3 Days', '5 Days', '7 Days', '10 Days', '14 Days', '1 Month'];

const COMMON_LAB_INVESTIGATIONS = [
  'Complete Blood Count (CBC)',
  'Fasting Blood Sugar (FBS)',
  'Post-Prandial Blood Sugar (PPBS)',
  'HbA1c (Glycated Hemoglobin)',
  'Lipid Profile',
  'Liver Function Test (LFT)',
  'Renal / Kidney Function Test (KFT)',
  'Thyroid Profile (T3, T4, TSH)',
  'Urine Routine & Microscopic',
  'Serum Creatinine & Urea',
  'Serum Electrolytes',
  'Serum Uric Acid',
  'Vitamin D3 (25-OH)',
  'Vitamin B12',
  'C-Reactive Protein (CRP)',
  'Chest X-Ray (PA View)',
  '12-Lead Electrocardiogram (ECG)',
  'Ultrasound Abdomen & Pelvis (USG)',
];

const COMMON_LAB_PREPARATIONS = [
  'Fasting 10-12 hrs',
  'Post-prandial (2 hrs after food)',
  'Morning first mid-stream urine',
  'Random / No special prep',
  'Avoid iron / medication 24h prior',
];

export default function CreatePrescriptionModal({
  open,
  onClose,
  onSuccess,
  preselectedPatient,
  initialDiagnosis,
  initialLabTests,
  appointmentId,
  appointmentToken,
  appointmentDoctorId,
  editingPrescription,
  zIndex,
}: CreatePrescriptionModalProps) {
  const { message } = App.useApp();
  const { canCreate, roleName } = usePermission();
  const isDoctorUser = isDoctorRole(roleName);
  const canAddPharmacyMedicine = canCreate('PHARMACY') || canCreate('PRESCRIPTIONS');

  const [isAddMedicineModalOpen, setIsAddMedicineModalOpen] = useState(false);
  const [medicineModalInitialName, setMedicineModalInitialName] = useState('');
  const [medicineModalTargetRowIndex, setMedicineModalTargetRowIndex] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [patientSearchLoading, setPatientSearchLoading] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);

  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');

  const [diagnosis, setDiagnosis] = useState('');
  const [generalInstructions, setGeneralInstructions] = useState('');
  const [followUpDate, setFollowUpDate] = useState<string>('');
  const [followUpDays, setFollowUpDays] = useState<number | undefined>(undefined);
  const [markCompleted, setMarkCompleted] = useState(true);

  // Physical Vitals & Metrics state
  const [patientVitals, setPatientVitals] = useState<{
    bloodPressure: string;
    bloodSugar: string;
    bodyTemperature: string;
    heightCm: string;
    weightKg: string;
    bloodGroup: string;
    customVitals: Array<{ id: string; label: string; value: string }>;
  }>({
    bloodPressure: '',
    bloodSugar: '',
    bodyTemperature: '',
    heightCm: '',
    weightKg: '',
    bloodGroup: '',
    customVitals: [],
  });
  const [vitalsLoading, setVitalsLoading] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  // Which action last checked the required fields: null until Save or Preview is clicked.
  const [validationScope, setValidationScope] = useState<'save' | 'preview' | null>(null);
  // Blocks a second save while one is in flight (set before React re-renders the button).
  const submittingRef = useRef(false);
  // The hospital's active letterhead template, loaded the first time Preview opens.
  const [activeTemplate, setActiveTemplate] = useState<PrescriptionTemplate | null>(null);
  const activeTemplateRequested = useRef(false);

  const handleAddCustomVital = () => {
    setPatientVitals((prev) => ({
      ...prev,
      customVitals: [
        ...prev.customVitals,
        {
          id: `vital_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          label: '',
          value: '',
        },
      ],
    }));
  };

  const handleUpdateCustomVital = (id: string, field: 'label' | 'value', text: string) => {
    setPatientVitals((prev) => ({
      ...prev,
      customVitals: prev.customVitals.map((item) =>
        item.id === id ? { ...item, [field]: text } : item
      ),
    }));
  };

  const handleRemoveCustomVital = (id: string) => {
    setPatientVitals((prev) => ({
      ...prev,
      customVitals: prev.customVitals.filter((item) => item.id !== id),
    }));
  };

  // Pharmacy catalog options for autocomplete
  const [medicineOptions, setMedicineOptions] = useState<
    { key: string; value: string; label: React.ReactNode; raw: any; searchKey: string }[]
  >([]);
  const [medicineSearching, setMedicineSearching] = useState(false);
  const medicinesMapRef = useRef<Map<string, any>>(new Map());
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSearchQueryRef = useRef<string>('');

  // Linked Labs & Lab Services catalog
  const [availableLabs, setAvailableLabs] = useState<LinkedLabItem[]>([]);
  const [labsLoading, setLabsLoading] = useState(false);
  const [systemLabServices, setSystemLabServices] = useState<{ id: string; name: string }[]>([]);

  const [medicines, setMedicines] = useState<MedicineRow[]>([
    {
      key: 'med-1',
      name: '',
      strength: '',
      dosage: '1 Tablet',
      dosageForm: 'Tablet',
      frequency: '1-0-1',
      duration: '5 Days',
      mealTiming: 'After Food',
      instructions: '',
      prescribedQuantity: 10,
    },
  ]);

  const [labTests, setLabTests] = useState<LabRow[]>([]);
  const [profileDob, setProfileDob] = useState<{ patientId: string; dob?: string | undefined } | null>(null);

  // Available medicine packages for quick application
  const [availablePackages, setAvailablePackages] = useState<MedicinePackage[]>([]);
  const [packagesLoading, setPackagesLoading] = useState(false);

  // Fetch registered patients
  const fetchPatients = useCallback(async (query?: string) => {
    setPatientSearchLoading(true);
    try {
      // A search always asks the server; the full list is reused for a moment.
      const res = query?.trim()
        ? await api.get<PatientOption[]>('patients', { params: { search: query.trim() } })
        : await loadRecent('prescription-form:patients', () =>
            api.get<PatientOption[]>('patients', { params: undefined }),
          );
      const rawPatients = Array.isArray(res.data)
        ? res.data
        : (res.data as any)?.data || [];
      const patientsList: PatientOption[] = rawPatients.map((p: any) => ({
        id: p.id,
        patient_id: p.patient_id ?? undefined,
        name: p.name || 'Unnamed Patient',
        phone: p.phone ?? undefined,
        gender: p.gender ?? undefined,
        date_of_birth: p.date_of_birth ?? undefined,
        blood_group: p.blood_group ?? undefined,
        height_cm: p.height_cm ?? undefined,
        weight_kg: p.weight_kg ?? undefined,
        blood_pressure: p.blood_pressure ?? undefined,
        blood_sugar: p.blood_sugar ?? undefined,
        body_temperature: p.body_temperature ?? undefined,
        custom_vitals: p.custom_vitals ?? undefined,
      }));
      setPatients(patientsList);
      return patientsList;
    } catch (err: unknown) {
      console.error('Failed to load patients list:', err);
      message.error(getErrorMessage(err, 'Failed to load patients list'));
      return [];
    } finally {
      setPatientSearchLoading(false);
    }
  }, [message]);

  // Map patient list to SearchableSelect options
  const patientOptions = useMemo<SearchableSelectOption[]>(() => {
    return patients.map((p) => {
      const details = [p.patient_id, p.phone, p.gender].filter(Boolean).join(' • ');
      return {
        value: p.id,
        label: formatPatientDisplayName(p.name, p.patient_id),
        sublabel: details || undefined,
        badge: p.gender ? p.gender.toUpperCase() : undefined,
        badgeTone: p.gender?.toLowerCase() === 'female' ? 'violet' : 'blue',
        extraSearchTerms: [p.patient_id || '', p.phone || '', p.gender || '', p.id],
      };
    });
  }, [patients]);

  // Load doctors, linked labs, lab services, patients & medicine packages on modal open
  useEffect(() => {
    if (!open) return;

    void fetchMedicines('');
    void fetchPatients();

    void (async () => {
      setLabsLoading(true);
      setPackagesLoading(true);
      try {
        const [docsRes, labsRes, servicesRes, packagesRes, meRes] = await Promise.all([
          // Reused when the form was opened a moment ago (lib/recentLoads).
          loadRecent('prescription-form:doctors', () =>
            api.get('doctors', { params: { status: 'ACTIVE' } }),
          ),
          loadRecent('prescription-form:labs', () => api.get('labs')).catch(() => ({ data: [] })),
          loadRecent('prescription-form:lab-services', () => api.get('lab-services')).catch(
            () => ({ data: [] }),
          ),
          loadRecent('prescription-form:packages', () => medicinePackagesApi.getAll()).catch(
            () => [],
          ),
          isDoctorUser
            ? loadRecent('prescription-form:doctor-me', () =>
                api.get<{ id?: string }>('doctors/me'),
              ).catch(() => null)
            : null,
        ]);

        setAvailablePackages(packagesRes);

        const rawDocs = docsRes.data?.data || docsRes.data || [];
        const docsList = rawDocs
          .filter((d: any) => (!d.status || String(d.status).toUpperCase() === 'ACTIVE') && d.is_active !== false)
          .map((d: any) => ({
            id: d.id,
            name: d.name,
            specialization: d.specialization,
          }));
        setDoctors(docsList);

        if (appointmentDoctorId) {
          setSelectedDoctorId(appointmentDoctorId);
        } else {
          // A signed-in doctor prescribes as themselves; never preselect a colleague for them.
          const ownId = meRes?.data.id;
          const initial = isDoctorUser
            ? docsList.find((d: { id: string }) => d.id === ownId)
            : docsList[0];
          // Keep a doctor already set, e.g. the one of the prescription being edited.
          setSelectedDoctorId((current) => current || (initial?.id ?? ''));
        }

        const rawLabs = labsRes.data?.data || labsRes.data || [];
        const labsList: LinkedLabItem[] = rawLabs.map((l: any) => ({
          id: l.id,
          name: l.name,
          phone: l.phone,
          email: l.email,
          address_line_1: l.address_line_1,
          address_line_2: l.address_line_2,
          city: l.city,
          state: l.state,
          pincode: l.pincode,
          start_time: l.start_time,
          end_time: l.end_time,
          map_link: l.map_link,
          services: Array.isArray(l.services) ? l.services : [],
          status: l.status || 'ACTIVE',
        }));
        setAvailableLabs(labsList);

        const rawServices = servicesRes.data?.data || servicesRes.data || [];
        const sList = rawServices.map((s: any) => ({ id: s.id, name: s.name }));
        setSystemLabServices(sList);
      } catch (err) {
        console.error('Failed to preload doctors/labs/packages:', err);
      } finally {
        setLabsLoading(false);
        setPackagesLoading(false);
      }
    })();
  }, [open, appointmentDoctorId, fetchPatients, isDoctorUser]);

  // Set patient state
  useEffect(() => {
    if (preselectedPatient) {
      setSelectedPatientId(preselectedPatient.id);
      setSelectedPatient(preselectedPatient);
    } else if (editingPrescription?.patient_id) {
      setSelectedPatientId(editingPrescription.patient_id);
      setSelectedPatient({
        id: editingPrescription.patient_id,
        name: editingPrescription.patient_name || 'Patient',
        phone: editingPrescription.patient_phone ?? undefined,
        gender: editingPrescription.patient_gender ?? undefined,
        date_of_birth: editingPrescription.patient_dob ?? undefined,
      });
    }
  }, [preselectedPatient, editingPrescription]);

  // Automatically fetch and populate Physical Vitals & Metrics when a patient is selected
  useEffect(() => {
    if (!selectedPatientId) {
      setPatientVitals({
        bloodPressure: '',
        bloodSugar: '',
        bodyTemperature: '',
        heightCm: '',
        weightKg: '',
        bloodGroup: '',
        customVitals: [],
      });
      return;
    }

    let active = true;
    setVitalsLoading(true);

    // Immediate sync from local state / preselected patient if available
    const initialMatch =
      patients.find((p) => p.id === selectedPatientId) ||
      (selectedPatient?.id === selectedPatientId ? selectedPatient : null);

    if (initialMatch) {
      const rawCustom = initialMatch.custom_vitals;
      let initCustom: Array<{ id: string; label: string; value: string }> = [];
      if (Array.isArray(rawCustom)) {
        initCustom = rawCustom.map((item, idx) => ({
          id: item.id || `vital_${idx}_${Date.now()}`,
          label: item.label || '',
          value: item.value || '',
        }));
      }
      setPatientVitals({
        bloodPressure: initialMatch.blood_pressure || '',
        bloodSugar: initialMatch.blood_sugar || '',
        bodyTemperature: initialMatch.body_temperature || '',
        heightCm: initialMatch.height_cm ? String(initialMatch.height_cm) : '',
        weightKg: initialMatch.weight_kg ? String(initialMatch.weight_kg) : '',
        bloodGroup: initialMatch.blood_group || '',
        customVitals: initCustom,
      });
    }

    // Always fetch fresh full patient profile to get up-to-date vitals & custom metrics
    api
      .get<any>(`patients/${selectedPatientId}`)
      .then((res) => {
        if (!active) return;
        const p = res?.data?.data || res?.data;
        if (p) {
          // The patient's date of birth, for the age on the prescription when
          // the caller did not pass it (e.g. opened from an appointment).
          const { date_of_birth: dob } = p as { date_of_birth?: unknown };
          setProfileDob({ patientId: selectedPatientId, dob: typeof dob === 'string' ? dob : undefined });
          const rawCustom = p.custom_vitals;
          let loadedCustom: Array<{ id: string; label: string; value: string }> = [];
          if (Array.isArray(rawCustom)) {
            loadedCustom = rawCustom.map((item, idx) => ({
              id: item.id || `vital_${idx}_${Date.now()}`,
              label: item.label || '',
              value: item.value || '',
            }));
          } else if (rawCustom && typeof rawCustom === 'object') {
            loadedCustom = Object.entries(rawCustom).map(([key, val], idx) => ({
              id: `vital_${idx}_${Date.now()}`,
              label: key.replace(/_/g, ' '),
              value: String(val || ''),
            }));
          }

          setPatientVitals({
            bloodPressure: p.blood_pressure || '',
            bloodSugar: p.blood_sugar || '',
            bodyTemperature: p.body_temperature || '',
            heightCm: p.height_cm ? String(p.height_cm) : '',
            weightKg: p.weight_kg ? String(p.weight_kg) : '',
            bloodGroup: p.blood_group || '',
            customVitals: loadedCustom,
          });
        }
      })
      .catch((err) => {
        console.warn('Could not fetch patient vitals:', err);
      })
      .finally(() => {
        if (active) setVitalsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedPatientId, patients, selectedPatient]);

  // Required-field errors, recomputed from the current values so each message
  // disappears as soon as its field is filled in.
  const hasPrescribedItems =
    medicines.some((m) => m.name.trim()) || labTests.some((l) => l.testName.trim());
  const requiresDoctor = !editingPrescription;
  // The one set of required-field rules, used both to block Save / Preview
  // and to show the inline messages. Preview needs only patient and doctor.
  const requiredFieldErrors = (scope: 'save' | 'preview') => ({
    patient: !selectedPatientId ? 'Please select a patient.' : undefined,
    doctor: requiresDoctor && !selectedDoctorId ? 'Please select the prescribing doctor.' : undefined,
    items: scope === 'save' && !hasPrescribedItems ? 'Add at least one medicine or lab test.' : undefined,
    // Keyed by medicine row: a named medicine must have its frequency chosen.
    frequency:
      scope === 'save'
        ? Object.fromEntries(
            medicines
              .filter((m) => m.name.trim() && !m.frequency.trim())
              .map((m) => [m.key, 'Please select a frequency.']),
          )
        : {},
  });
  const hasRequiredFieldErrors = (errors: ReturnType<typeof requiredFieldErrors>) =>
    [errors.patient, errors.doctor, errors.items].some(Boolean) || Object.keys(errors.frequency).length > 0;
  const fieldErrors: Partial<ReturnType<typeof requiredFieldErrors>> = validationScope
    ? requiredFieldErrors(validationScope)
    : {};

  // After a blocked Save / Preview, bring the first invalid field into view
  // and focus it. Each inline error is marked data-rx-invalid; its control is
  // the element just before it, or the one its data-rx-focus selector names.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (!focusRequest) return;
    const error = document.querySelector<HTMLElement>('.rx-drawer [data-rx-invalid]');
    if (!error) return;
    const selector = error.getAttribute('data-rx-focus');
    const control =
      (selector ? document.querySelector<HTMLElement>(`.rx-drawer ${selector}`) : null) ??
      (error.previousElementSibling as HTMLElement | null) ??
      error;
    control.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const focusable = control.matches(FOCUSABLE_CONTROL)
      ? control
      : control.querySelector<HTMLElement>(FOCUSABLE_CONTROL);
    focusable?.focus({ preventScroll: true });
  }, [focusRequest]);
  /** Shows the inline errors for `scope`; true when the form may go ahead. */
  const validateRequiredFields = (scope: 'save' | 'preview') => {
    if (!hasRequiredFieldErrors(requiredFieldErrors(scope))) return true;
    setValidationScope((prev) => (scope === 'save' ? 'save' : (prev ?? 'preview')));
    setFocusRequest((n) => n + 1);
    return false;
  };

  // Closing the drawer clears the error messages and any open preview.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setValidationScope(null);
      setIsPreviewOpen(false);
    }
  }

  const handleOpenPreview = () => {
    if (isPreviewOpen) return;
    if (!validateRequiredFields('preview')) return;
    setIsPreviewOpen(true);
    if (!activeTemplateRequested.current) {
      activeTemplateRequested.current = true;
      prescriptionTemplatesApi
        .getActiveTemplate()
        .then((t) => {
          if (t?.html_content) setActiveTemplate(t);
        })
        .catch(() => {
          // No active template: the preview keeps the built-in letterhead.
          activeTemplateRequested.current = false;
        });
    }
  };

  const previewDataContext = useMemo<LetterPadDataContext>(() => {
    const doc = doctors.find((d) => d.id === selectedDoctorId);
    const h = parseFloat(patientVitals.heightCm);
    const w = parseFloat(patientVitals.weightKg);
    const bmi = h > 0 && w > 0 ? (w / ((h / 100) * (h / 100))).toFixed(1) : undefined;

    return {
      doctor: {
        name: doc?.name || 'Dr. S. Narendran',
        specialization: doc?.specialization || 'Consultant Oncologist.',
      },
      patient: {
        id: selectedPatient?.id || selectedPatientId,
        name: formatPatientDisplayName(selectedPatient?.name, selectedPatient?.patient_id),
        patient_id: selectedPatient?.patient_id || (selectedPatient?.id ? String(selectedPatient.id).slice(0, 8).toUpperCase() : 'HMS-2026-0456'),
        phone: selectedPatient?.phone || '',
        gender: selectedPatient?.gender || '',
        date_of_birth: selectedPatient?.date_of_birth?.trim()
          ? selectedPatient.date_of_birth
          : profileDob?.patientId === selectedPatientId
            ? profileDob.dob
            : undefined,
        blood_pressure: patientVitals.bloodPressure || null,
        blood_sugar: patientVitals.bloodSugar || null,
        body_temperature: patientVitals.bodyTemperature || null,
        height_cm: patientVitals.heightCm ? parseFloat(patientVitals.heightCm) : null,
        weight_kg: patientVitals.weightKg ? parseFloat(patientVitals.weightKg) : null,
        blood_group: patientVitals.bloodGroup || null,
        bmi: bmi || null,
        custom_vitals: patientVitals.customVitals.filter((v) => v.label.trim() && v.value.trim()),
      },
      prescription: {
        prescription_date: new Date().toISOString(),
        // The appointment being prescribed for, or, when editing, the one the
        // prescription already belongs to.
        appointment_id: appointmentId?.trim() ? appointmentId : editingPrescription?.appointment_id,
        diagnosis: diagnosis.trim() || 'General Consultation',
        additional_notes: generalInstructions.trim() || '',
        follow_up_date: followUpDate || '',
        medicines: medicines
          .filter((m) => m.name.trim())
          .map((m) => ({
            name: m.name.trim(),
            dosage: m.dosage.trim(),
            strength: m.strength.trim(),
            frequency: m.frequency.trim(),
            duration: m.duration.trim(),
            mealTiming: m.mealTiming,
            instructions: m.instructions.trim(),
          })),
        lab_tests: labTests
          .filter((l) => l.testName.trim())
          .map((l) => ({
            testName: l.testName.trim(),
            instructions: l.instructions.trim(),
          })),
      },
    };
  }, [
    doctors,
    selectedDoctorId,
    selectedPatient,
    selectedPatientId,
    profileDob,
    patientVitals,
    appointmentId,
    editingPrescription?.appointment_id,
    diagnosis,
    generalInstructions,
    followUpDate,
    medicines,
    labTests,
  ]);

  // Populate fields if in edit mode
  useEffect(() => {
    if (editingPrescription) {
      setDiagnosis(editingPrescription.diagnosis || editingPrescription.additional_notes || '');
      setGeneralInstructions(editingPrescription.additional_notes || '');
      if (editingPrescription.follow_up_date) {
        setFollowUpDate(editingPrescription.follow_up_date);
      }
      if (editingPrescription.follow_up_days) {
        setFollowUpDays(editingPrescription.follow_up_days);
      }
      if (editingPrescription.doctor?.id) {
        setSelectedDoctorId(editingPrescription.doctor.id);
      }

      if (editingPrescription.medicines?.length > 0) {
        setMedicines(
          editingPrescription.medicines.map((m, idx) => ({
            key: `med-edit-${idx}`,
            medicineId: m.medicine_id ?? undefined,
            name: m.medicine_name,
            genericName: m.generic_name,
            dosageForm: m.dosage_form || 'Tablet',
            strength: m.strength || '',
            dosage: m.dosage || '1 Tablet',
            frequency: m.frequency || '1-0-1',
            duration: m.duration || '5 Days',
            mealTiming: m.food_instruction || 'After Food',
            instructions: m.instructions || '',
            prescribedQuantity: m.prescribed_quantity || 10,
            manufacturer: m.manufacturer,
            therapeuticCategory: m.therapeutic_category,
            mrp: m.mrp,
            finalPrice: m.final_price,
            availableStock: m.available_quantity,
          }))
        );
      }

      if (editingPrescription.lab_tests && editingPrescription.lab_tests.length > 0) {
        setLabTests(
          editingPrescription.lab_tests.map((l, idx) => {
            const matchedLab = availableLabs.find((lab) => lab.id === l.lab_id);
            return {
              key: `lab-edit-${idx}`,
              labTestId: l.lab_test_id ?? undefined,
              testName: l.test_name,
              instructions: l.instructions || '',
              labId: l.lab_id ?? undefined,
              selectedLab: matchedLab || (l.lab_name ? {
                id: l.lab_id || '',
                name: l.lab_name,
                city: l.lab_city,
                address_line_1: l.lab_address,
                phone: l.lab_phone,
              } : undefined),
            };
          })
        );
      }
    } else if (open && !preselectedPatient) {
      // Reset if newly opened
      setDiagnosis('');
      setGeneralInstructions('');
      setFollowUpDate('');
      setFollowUpDays(undefined);
      setMedicines([
        {
          key: 'med-1',
          name: '',
          strength: '',
          dosage: '1 Tablet',
          dosageForm: 'Tablet',
          frequency: '1-0-1',
          duration: '5 Days',
          mealTiming: 'After Food',
          instructions: '',
          prescribedQuantity: 10,
        },
      ]);
      setLabTests([]);
    }
    if (!open) {
      setIsAddMedicineModalOpen(false);
      setMedicineModalInitialName('');
      setMedicineModalTargetRowIndex(null);
    }
  }, [editingPrescription, open, preselectedPatient]);

  // Pre-populate diagnosis and lab investigations passed from Plan of Management
  useEffect(() => {
    if (open && !editingPrescription) {
      if (initialDiagnosis) {
        setDiagnosis(initialDiagnosis);
      }
      if (initialLabTests && initialLabTests.length > 0) {
        setLabTests(
          initialLabTests.map((tName, idx) => ({
            key: `lab-init-${idx}-${Date.now()}`,
            testName: tName,
            instructions: '',
          }))
        );
      }
    }
  }, [open, editingPrescription, initialDiagnosis, initialLabTests]);

  useEffect(() => {
    if (!open || !editingPrescription || availableLabs.length === 0) return;
    setLabTests((prev) =>
      prev.map((item) => {
        if (!item.labId) return item;
        const matched = availableLabs.find((lab) => lab.id === item.labId);
        return matched ? { ...item, selectedLab: matched } : item;
      }),
    );
  }, [editingPrescription, open, availableLabs]);

  const toMedicineOption = useCallback((m: any) => {
    const totalStock =
      m.variants && m.variants.length > 0
        ? m.variants.reduce((acc: number, v: any) => acc + (Number(v.available_quantity) || 0), 0)
        : m.available_quantity != null
          ? Number(m.available_quantity)
          : null;

    const price = m.final_price || m.mrp || m.variants?.[0]?.final_price || m.variants?.[0]?.mrp || null;
    const formStr = m.dosage_form || m.variants?.[0]?.dosage_form || 'Tablet';
    const strengthStr = m.strength
      ? `${m.strength} ${m.strength_unit || ''}`.trim()
      : m.variants?.[0]?.strength
        ? `${m.variants[0].strength} ${m.variants[0].strength_unit || ''}`.trim()
        : '';

    return {
      key: m.id || `${m.medicine_name}-${Math.random()}`,
      value: m.medicine_name || m.name,
      searchKey: `${m.medicine_name || m.name} ${m.generic_name || ''} ${m.manufacturer || ''}`,
      raw: m,
      label: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '4px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontWeight: 650, color: '#0f172a', fontSize: 13 }}>
              {m.medicine_name || m.name}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {formStr && (
                <span
                  style={{
                    fontSize: 10.5,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: '#f1f5f9',
                    color: '#475569',
                    fontWeight: 500,
                  }}
                >
                  {formStr}
                </span>
              )}
              {strengthStr && (
                <span
                  style={{
                    fontSize: 10.5,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: 'var(--color-blue-50)',
                    color: 'var(--color-blue-600)',
                    fontWeight: 600,
                    border: '1px solid var(--color-blue-100)',
                  }}
                >
                  {strengthStr}
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
            <span style={{ fontStyle: m.generic_name ? 'normal' : 'italic' }}>
              {m.generic_name ? `Comp: ${m.generic_name}` : m.therapeutic_category || 'General'}
            </span>
            {totalStock !== null && (
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: totalStock > 0 ? '#15803d' : '#dc2626',
                }}
              >
                {totalStock > 0 ? `Stock: ${totalStock}` : 'Out of stock'}
              </span>
            )}
          </div>

          {(m.manufacturer || price) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5, color: '#94a3b8' }}>
              <span>{m.manufacturer ? `Mfr: ${m.manufacturer}` : ''}</span>
              {price && <span style={{ fontWeight: 600, color: '#0f172a' }}>₹{Number(price).toFixed(2)}</span>}
            </div>
          )}
        </div>
      ),
    };
  }, []);


  // Search medicines from the Pharmacy module
  const fetchMedicines = async (query: string) => {
    latestSearchQueryRef.current = query;
    setMedicineSearching(true);
    try {
      const params: Record<string, any> = { limit: 30 };
      if (query && query.trim()) {
        params.search = query.trim();
      }
      const res = params.search
        ? await api.get('/medicines', { params })
        : await loadRecent('prescription-form:medicines', () => api.get('/medicines', { params }));

      // Discard results if a newer search was initiated
      if (latestSearchQueryRef.current !== query) {
        return;
      }

      const raw = res.data;
      const items: any[] = Array.isArray(raw?.medicines)
        ? raw.medicines
        : Array.isArray(raw?.data)
        ? raw.data
        : Array.isArray(raw)
        ? raw
        : [];

      items.forEach((m: any) => {
        if (m.id) medicinesMapRef.current.set(m.id, m);
        if (m.medicine_name) medicinesMapRef.current.set(m.medicine_name, m);
      });

      const opts = items.map(toMedicineOption);

      setMedicineOptions(opts);
    } catch {
      setMedicineOptions([]);
    } finally {
      setMedicineSearching(false);
    }
  };

  const handleSearchMedicines = (term: string, immediate = false) => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    if (immediate) {
      void fetchMedicines(term);
    } else {
      searchTimeoutRef.current = setTimeout(() => {
        void fetchMedicines(term);
      }, 200);
    }
  };

  // Auto-calculate quantity
  const calculateQuantity = (freq: string, dur: string): number => {
    let timesPerDay = 1;
    if (freq.includes('1-1-1-1')) timesPerDay = 4;
    else if (freq.includes('1-1-1')) timesPerDay = 3;
    else if (freq.includes('1-0-1')) timesPerDay = 2;
    else if (freq.includes('1-0-0') || freq.includes('0-0-1') || freq.includes('0-1-0')) timesPerDay = 1;
    else if (freq.toLowerCase().includes('twice')) timesPerDay = 2;
    else if (freq.toLowerCase().includes('thrice')) timesPerDay = 3;

    let days = 5;
    const durNum = parseInt(dur.replace(/\D/g, ''), 10);
    if (!isNaN(durNum) && durNum > 0) {
      if (dur.toLowerCase().includes('month')) days = durNum * 30;
      else if (dur.toLowerCase().includes('week')) days = durNum * 7;
      else days = durNum;
    }
    return Math.max(1, timesPerDay * days);
  };

  const handleUpdateMedicine = (index: number, field: keyof MedicineRow, value: any) => {
    setMedicines((prev) => {
      const copy = [...prev];
      const row = copy[index];
      if (!row) return prev;
      copy[index] = { ...row, [field]: value };
      if (field === 'frequency' || field === 'duration') {
        const qty = calculateQuantity(
          field === 'frequency' ? value : row.frequency,
          field === 'duration' ? value : row.duration
        );
        const updatedRow = copy[index];
        if (updatedRow) {
          updatedRow.prescribedQuantity = qty;
        }
      }
      return copy;
    });
  };

  const buildMedicineRowFromCatalog = (
    raw: any,
    existingKey?: string,
    existingInstructions?: string,
  ): MedicineRow => {
    const variants: PharmacyMedicineVariant[] = Array.isArray(raw.variants) ? raw.variants : [];
    const firstVariant = variants.length > 0 ? variants[0] : null;

    const form = raw.dosage_form || firstVariant?.dosage_form || 'Tablet';
    const strengthStr = raw.strength
      ? `${raw.strength} ${raw.strength_unit || ''}`.trim()
      : firstVariant?.strength
      ? `${firstVariant.strength} ${firstVariant.strength_unit || ''}`.trim()
      : '';

    const price = raw.final_price || raw.mrp || firstVariant?.final_price || firstVariant?.mrp || null;
    const totalStock = variants.length > 0
      ? variants.reduce((acc, v) => acc + (Number(v.available_quantity) || 0), 0)
      : (raw.available_quantity != null ? Number(raw.available_quantity) : null);

    const defaultFreq = raw.frequency || '1-0-1';
    const defaultDur = raw.duration || '5 Days';
    const autoQty = calculateQuantity(defaultFreq, defaultDur);

    return {
      key: existingKey || `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      medicineId: raw.id,
      name: raw.medicine_name || raw.name,
      genericName: raw.generic_name || '',
      dosageForm: form,
      strength: strengthStr,
      dosage: `1 ${form}`,
      therapeuticCategory: raw.therapeutic_category || '',
      subCategory: raw.sub_category || '',
      manufacturer: raw.manufacturer || '',
      prescriptionRequired: Boolean(raw.prescription_required),
      mrp: raw.mrp ? Number(raw.mrp) : null,
      finalPrice: price ? Number(price) : null,
      availableStock: totalStock,
      variants,
      selectedVariantId: firstVariant?.id,
      frequency: defaultFreq,
      duration: defaultDur,
      mealTiming: 'After Food',
      instructions: raw.description || existingInstructions || '',
      prescribedQuantity: autoQty,
    };
  };

  // Auto-populate all details from Pharmacy module upon selection
  const handleSelectMedicineOption = (index: number, option: any) => {
    const raw =
      option?.raw ||
      (option?.key ? medicinesMapRef.current.get(option.key) : null) ||
      (option?.value ? medicinesMapRef.current.get(option.value) : null);
    if (!raw) return;

    setMedicines((prev) => {
      const copy = [...prev];
      const row = copy[index];
      if (!row) return prev;
      copy[index] = buildMedicineRowFromCatalog(raw, row.key, row.instructions);
      return copy;
    });
  };

  // Switch strength variant of an already selected medicine
  const handleSelectVariant = (index: number, variantId?: string | undefined) => {
    if (!variantId) return;
    setMedicines((prev) => {
      const copy = [...prev];
      const row = copy[index];
      if (!row || !row.variants) return prev;
      const v = row.variants.find((item) => item.id === variantId);
      if (!v) return prev;

      const strengthStr = `${v.strength} ${v.strength_unit || ''}`.trim();
      const form = v.dosage_form || row.dosageForm || 'Tablet';
      copy[index] = {
        ...row,
        selectedVariantId: v.id,
        strength: strengthStr,
        dosageForm: form,
        dosage: `1 ${form}`,
        finalPrice: v.final_price || v.mrp || row.finalPrice,
        availableStock: v.available_quantity != null ? Number(v.available_quantity) : row.availableStock,
      };
      return copy;
    });
  };

  // Apply a medicine package: populate all medicines from the package into prescription
  const handleApplyPackage = (pkg: MedicinePackage) => {
    if (!pkg.medicines || pkg.medicines.length === 0) {
      message.warning(`Package "${pkg.name}" contains no medicines.`);
      return;
    }

    const packageRows: MedicineRow[] = pkg.medicines.map((m, idx) => {
      const dosageForm = m.dosage_form?.trim() || 'Tablet';
      const strength = [m.strength, m.strength_unit].filter(Boolean).join(' ') || m.strength || '';

      return {
        key: `med-pkg-${Date.now()}-${idx}-${m.id.slice(0, 6)}`,
        medicineId: m.id, // Reuses existing Pharmacy medicine record - NO duplicate records!
        name: m.medicine_name,
        genericName: m.generic_name || undefined,
        dosageForm,
        strength,
        dosage: `1 ${dosageForm}`,
        frequency: '', // Left blank so the doctor manually selects frequency
        duration: '5 Days',
        mealTiming: 'After Food',
        instructions: '',
        prescribedQuantity: 10,
        manufacturer: m.manufacturer || undefined,
        therapeuticCategory: m.therapeutic_category || undefined,
        mrp: m.mrp ? Number(m.mrp) : undefined,
        finalPrice: m.final_price ? Number(m.final_price) : undefined,
        availableStock:
          (m as any).available_quantity ??
          (m.variants && m.variants.length > 0
            ? m.variants.reduce((acc, v) => acc + (Number(v.available_quantity) || 0), 0)
            : undefined),
      };
    });

    setMedicines((prev) => {
      // If the current list has only 1 blank row without any input, replace it
      const isSingleBlank = prev.length === 1 && !prev[0]?.name.trim() && !prev[0]?.medicineId;
      if (isSingleBlank) {
        return packageRows;
      }
      return [...prev, ...packageRows];
    });

    message.success(
      `Package "${pkg.name}" applied (${packageRows.length} medicine${packageRows.length > 1 ? 's' : ''}). Please enter frequency for each medicine.`
    );
  };

  const handleAddMedicineRow = () => {
    setMedicines((prev) => [
      ...prev,
      {
        key: `med-${Date.now()}`,
        name: '',
        strength: '',
        dosage: '1 Tablet',
        dosageForm: 'Tablet',
        frequency: '1-0-1',
        duration: '5 Days',
        mealTiming: 'After Food',
        instructions: '',
        prescribedQuantity: 10,
      },
    ]);
  };

  const handleOpenAddMedicineDrawer = (targetRowIndex: number | null = null, initialName = '') => {
    setMedicineModalTargetRowIndex(targetRowIndex);
    setMedicineModalInitialName(initialName.trim());
    setIsAddMedicineModalOpen(true);
  };

  const handlePharmacyMedicineSaved = (savedMedicine?: Medicine) => {
    if (!savedMedicine) {
      void fetchMedicines('');
      return;
    }

    if (savedMedicine.id) medicinesMapRef.current.set(savedMedicine.id, savedMedicine);
    if (savedMedicine.medicine_name) medicinesMapRef.current.set(savedMedicine.medicine_name, savedMedicine);

    const newOpt = toMedicineOption(savedMedicine);
    setMedicineOptions((prev) => {
      const filtered = prev.filter((opt) => opt.key !== newOpt.key);
      return [newOpt, ...filtered];
    });

    setMedicines((prev) => {
      const targetIdx =
        medicineModalTargetRowIndex !== null && prev[medicineModalTargetRowIndex]
          ? medicineModalTargetRowIndex
          : prev.findIndex((row) => !row.name.trim() && !row.medicineId);

      if (targetIdx >= 0) {
        const copy = [...prev];
        const existingRow = copy[targetIdx];
        copy[targetIdx] = buildMedicineRowFromCatalog(
          savedMedicine,
          existingRow?.key,
          existingRow?.instructions,
        );
        return copy;
      }

      return [...prev, buildMedicineRowFromCatalog(savedMedicine)];
    });

    setMedicineModalTargetRowIndex(null);
    setMedicineModalInitialName('');
    message.success(
      `${savedMedicine.medicine_name || 'Medicine'} added to Pharmacy and selected in prescription.`,
    );
    void fetchMedicines('');
  };

  const handleRemoveMedicine = (index: number) => {
    if (medicines.length <= 1) return;
    setMedicines((prev) => prev.filter((_, i) => i !== index));
  };

  // Linked Labs management
  const handleAddLabTest = () => {
    // If previous lab was assigned, carry it over as friendly default
    const lastLab = labTests.length > 0 ? labTests[labTests.length - 1]?.selectedLab : availableLabs[0];
    setLabTests((prev) => [
      ...prev,
      {
        key: `lab-${Date.now()}`,
        testName: '',
        instructions: '',
        labId: lastLab?.id,
        selectedLab: lastLab,
      },
    ]);
  };

  const handleRemoveLabTest = (index: number) => {
    setLabTests((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSelectLab = (index: number, labId?: string | undefined) => {
    const lab = labId ? availableLabs.find((l) => l.id === labId) : null;
    setLabTests((prev) => {
      const copy = [...prev];
      const item = copy[index];
      if (!item) return prev;
      copy[index] = {
        ...item,
        labId: lab?.id,
        selectedLab: lab || null,
      };
      return copy;
    });
  };

  const handleQuickFollowUp = (days: number) => {
    setFollowUpDays(days);
    const d = dayjs().add(days, 'day');
    setFollowUpDate(d.format('YYYY-MM-DD'));
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    setValidationScope('save');
    // Nothing reaches the API until every required field is valid.
    if (!validateRequiredFields('save')) return;

    const validMedicines = medicines
      .filter((m) => m.name.trim().length > 0)
      .map((m) => ({
        medicineId: m.medicineId,
        name: m.name.trim(),
        strength: m.strength.trim() || undefined,
        dosage: m.dosage.trim() || '1 Tablet',
        frequency: m.frequency.trim() || '1-0-1',
        duration: m.duration.trim() || '5 Days',
        mealTiming: m.mealTiming || 'After Food',
        instructions: m.instructions.trim() || undefined,
        prescribedQuantity: m.prescribedQuantity || 1,
      }));

    const validLabs = labTests
      .filter((l) => l.testName.trim().length > 0)
      .map((l) => ({
        labTestId: l.labTestId,
        testName: l.testName.trim(),
        instructions: l.instructions.trim() || undefined,
        labId: l.labId,
      }));

    submittingRef.current = true;
    setLoading(true);
    try {
      const vitalsPayload = {
        blood_pressure: patientVitals.bloodPressure.trim() || undefined,
        blood_sugar: patientVitals.bloodSugar.trim() || undefined,
        body_temperature: patientVitals.bodyTemperature.trim() || undefined,
        height_cm: patientVitals.heightCm ? parseFloat(patientVitals.heightCm) : undefined,
        weight_kg: patientVitals.weightKg ? parseFloat(patientVitals.weightKg) : undefined,
        blood_group: patientVitals.bloodGroup.trim() || undefined,
        custom_vitals: patientVitals.customVitals.filter(
          (v) => v.label.trim() && v.value.trim()
        ),
      };

      if (editingPrescription) {
        const payload = {
          diagnosis: diagnosis.trim() || 'General Consultation',
          generalInstructions: generalInstructions.trim() || undefined,
          followUpDays,
          followUpDate: followUpDate || undefined,
          medicines: validMedicines,
          labTests: validLabs,
          vitals: vitalsPayload,
        };
        const updated = await prescriptionsApi.update(editingPrescription.id, payload);
        message.success('Prescription updated successfully!');
        onSuccess(updated);
        onClose();
      } else {
        const payload: CreatePrescriptionPayload = {
          patientId: selectedPatientId,
          doctorId: selectedDoctorId || undefined,
          appointmentId: appointmentId || undefined,
          markAppointmentCompleted: appointmentId ? markCompleted : false,
          diagnosis: diagnosis.trim() || 'General Consultation',
          generalInstructions: generalInstructions.trim() || undefined,
          prescriptionType: 'system',
          followUpDays,
          followUpDate: followUpDate || undefined,
          medicines: validMedicines,
          labTests: validLabs,
          vitals: vitalsPayload,
        };
        const created = await prescriptionsApi.create(payload);
        message.success('Prescription created and saved successfully!');
        onSuccess(created);
        onClose();
      }
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to save prescription'));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <>
    <Drawer
      open={open}
      onClose={onClose}
      zIndex={zIndex ?? 1100}
      keyboard={!isAddMedicineModalOpen && !isPreviewOpen}
      focusable={{ trap: !isAddMedicineModalOpen && !isPreviewOpen }}
      width="min(1150px, 95vw)"
      destroyOnHidden
      className="rx-drawer"
      styles={{
        header: {
          padding: '18px 28px',
          borderBottom: '1px solid #f1f5f9',
          background: '#ffffff',
        },
        body: {
          padding: '24px 28px 40px 28px',
          background: '#f8fafc',
          overflowY: 'auto',
        },
        footer: {
          padding: '16px 28px',
          borderTop: '1px solid #f1f5f9',
          background: '#ffffff',
        },
      }}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
              border: '1px solid var(--color-blue-200)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-blue-600)',
              boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 14%, transparent)',
              flexShrink: 0,
            }}
          >
            <Stethoscope size={19} />
          </div>
          <div>
            <div style={{ fontSize: 16.5, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
              {editingPrescription ? 'Edit Prescription' : 'Create Prescription'}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
              Integrated with Pharmacy Medicines & Linked Diagnostic Labs
            </div>
          </div>
        </div>
      }
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 12.5, color: '#64748b' }}>
            <span style={{ fontWeight: 700, color: '#0f172a' }}>
              {medicines.filter((m) => m.name.trim()).length}
            </span>{' '}
            medicine(s) ·{' '}
            <span style={{ fontWeight: 700, color: '#0f172a' }}>
              {labTests.filter((l) => l.testName.trim()).length}
            </span>{' '}
            investigation(s)
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={handleOpenPreview}
              disabled={loading}
              style={{
                height: 38,
                padding: '0 16px',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="Preview prescription letterhead with patient vitals"
            >
              <Eye size={15} />
              <span>Preview</span>
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-neutral"
              onClick={onClose}
              disabled={loading}
              style={{ height: 38, padding: '0 16px', fontSize: 13 }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="ui-btn ui-btn-primary"
              onClick={handleSubmit}
              disabled={loading}
              style={{
                height: 38,
                padding: '0 20px',
                fontSize: 13,
                fontWeight: 600,
                background: 'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
                border: 'none',
                borderRadius: 8,
                boxShadow: '0 2px 8px color-mix(in srgb, var(--color-blue-600) 28%, transparent)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading && <Spin size="small" />}
              <span>
                {editingPrescription
                  ? 'Update Prescription'
                  : appointmentId && markCompleted
                    ? 'Save & Complete Consultation'
                    : 'Save Prescription'}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <style>{`
        .rx-section-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 20px 22px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .rx-section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          padding-bottom: 12px;
          border-bottom: 1px solid #f1f5f9;
        }
        .rx-section-title-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .rx-section-badge {
          width: 28px;
          height: 28px;
          border-radius: 8px;
          background: var(--color-blue-50);
          color: var(--color-blue-600);
          border: 1px solid var(--color-blue-100);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .rx-field-error {
          margin-top: 5px;
          font-size: 11.5px;
          font-weight: 500;
          color: #dc2626;
        }
        .rx-label {
          font-size: 11.5px;
          font-weight: 650;
          color: #475569;
          letter-spacing: 0.03em;
          text-transform: uppercase;
          display: block;
          margin-bottom: 6px;
        }
        .rx-field-input {
          width: 100%;
          height: 38px !important;
          font-size: 13px !important;
          border-radius: 8px !important;
          border: 1px solid #e2e8f0 !important;
          padding: 0 12px !important;
          background: #ffffff !important;
          box-sizing: border-box !important;
          transition: all 0.15s ease !important;
        }
        .rx-field-input:hover {
          border-color: #cbd5e1 !important;
          background: #f8fafc !important;
        }
        .rx-field-input:focus {
          border-color: var(--color-blue-600) !important;
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
          background: #ffffff !important;
          outline: none !important;
        }
        .rx-drawer .rx-select-tall {
          height: 38px !important;
        }
        .rx-drawer .rx-select-tall .ant-select-selector {
          height: 38px !important;
          border-radius: 8px !important;
          padding: 0 12px !important;
          display: flex !important;
          align-items: center !important;
          border: 1px solid #e2e8f0 !important;
          background: #ffffff !important;
          box-shadow: none !important;
          transition: all 0.15s ease !important;
        }
        .rx-drawer .rx-select-tall:hover .ant-select-selector {
          border-color: #cbd5e1 !important;
          background: #f8fafc !important;
        }
        .rx-drawer .rx-select-tall.ant-select-focused .ant-select-selector {
          border-color: var(--color-blue-600) !important;
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
          background: #ffffff !important;
        }
        .rx-drawer .rx-select-tall .ant-select-selection-item,
        .rx-drawer .rx-select-tall .ant-select-selection-placeholder {
          font-size: 13px !important;
          line-height: 36px !important;
          color: #334155 !important;
        }
        .rx-drawer .rx-select-compact {
          height: 34px !important;
        }
        .rx-drawer .rx-select-compact .ant-select-selector {
          height: 34px !important;
          border-radius: 7px !important;
          padding: 0 10px !important;
          display: flex !important;
          align-items: center !important;
          border: 1px solid #e2e8f0 !important;
          background: #ffffff !important;
          box-shadow: none !important;
          transition: all 0.15s ease !important;
        }
        .rx-drawer .rx-select-compact:hover .ant-select-selector {
          border-color: #cbd5e1 !important;
          background: #f8fafc !important;
        }
        .rx-drawer .rx-select-compact.ant-select-focused .ant-select-selector {
          border-color: var(--color-blue-600) !important;
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
          background: #ffffff !important;
        }
        .rx-drawer .rx-select-compact .ant-select-selection-item,
        .rx-drawer .rx-select-compact .ant-select-selection-placeholder {
          font-size: 12.5px !important;
          line-height: 32px !important;
        }
        .rx-field-compact {
          width: 100%;
          height: 34px !important;
          font-size: 12.5px !important;
          border-radius: 7px !important;
          border: 1px solid #e2e8f0 !important;
          padding: 0 10px !important;
          background: #ffffff !important;
          box-sizing: border-box !important;
          transition: all 0.15s ease !important;
        }
        .rx-field-compact:hover {
          border-color: #cbd5e1 !important;
          background: #f8fafc !important;
        }
        .rx-field-compact:focus {
          border-color: var(--color-blue-600) !important;
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
          background: #ffffff !important;
          outline: none !important;
        }
      `}</style>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Section 1: Patient & Prescribing Doctor */}
        <div className="rx-section-card">
          <div className="rx-section-header">
            <div className="rx-section-title-wrap">
              <div className="rx-section-badge">
                <User size={14} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                  Patient &amp; Consultation Details
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Select registered patient and prescribing doctor
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 18,
              alignItems: 'start',
            }}
          >
            {/* Patient Selector / Card */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 20, marginBottom: 6 }}>
                <label htmlFor="prescription-patient-select" className="rx-label" style={{ marginBottom: 0 }}>
                  PATIENT <span style={{ color: '#ef4444' }}>*</span>
                </label>
                {!selectedPatient && (
                  <button
                    type="button"
                    onClick={() => void fetchPatients()}
                    disabled={patientSearchLoading}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--color-blue-600)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: 0,
                    }}
                    title="Reload patient list"
                  >
                    <RefreshCw size={11} className={patientSearchLoading ? 'animate-spin' : ''} />
                    Refresh
                  </button>
                )}
              </div>
              {selectedPatient ? (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '0 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 38,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <User size={15} style={{ color: 'var(--color-blue-600)', flexShrink: 0 }} />
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ fontWeight: 650, color: '#0f172a', fontSize: 13 }}>
                        {formatPatientDisplayName(selectedPatient.name, selectedPatient.patient_id)}
                      </span>
                      <span style={{ fontSize: 11.5, color: '#64748b', marginLeft: 6 }}>
                        {[selectedPatient.gender, selectedPatient.phone].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  </div>
                  {!preselectedPatient && !editingPrescription && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPatient(null);
                        setSelectedPatientId('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--color-blue-600)',
                        fontSize: 11.5,
                        cursor: 'pointer',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      Change
                    </button>
                  )}
                </div>
              ) : (
                <SearchableSelect
                  id="prescription-patient-select"
                  placeholder="Search patient by name or phone..."
                  searchPlaceholder="Search by name, phone, or gender..."
                  value={selectedPatientId}
                  options={patientOptions}
                  onChange={(val) => {
                    setSelectedPatientId(val);
                    const p = patients.find((pt) => pt.id === val);
                    if (p) setSelectedPatient(p);
                  }}
                  disabled={Boolean(preselectedPatient)}
                  loading={patientSearchLoading}
                  emptyText={
                    patientSearchLoading
                      ? 'Loading registered patients...'
                      : 'No registered patients found. Click Refresh to reload.'
                  }
                  width="100%"
                  searchable={true}
                  className={fieldErrors.patient ? 'has-error' : ''}
                  aria-label="Patient"
                />
              )}
              {fieldErrors.patient && (
                <div className="rx-field-error" role="alert" data-rx-invalid="patient">
                  {fieldErrors.patient}
                </div>
              )}
            </div>

            {/* Doctor Selection */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 20, marginBottom: 6 }}>
                <label htmlFor="prescription-doctor-select" className="rx-label" style={{ marginBottom: 0 }}>
                  PRESCRIBING DOCTOR <span style={{ color: '#ef4444' }}>*</span>
                </label>
              </div>
              <Select
                id="prescription-doctor-select"
                className="rx-select-tall"
                value={selectedDoctorId || undefined}
                onChange={(val) => setSelectedDoctorId(val ?? '')}
                placeholder="Select Doctor"
                status={fieldErrors.doctor ? 'error' : ''}
                aria-invalid={Boolean(fieldErrors.doctor)}
                style={{ width: '100%', height: 38 }}
                options={doctors.map((d) => ({
                  value: d.id,
                  label: `${d.name} (${d.specialization || 'General Medicine'})`,
                }))}
              />
              {fieldErrors.doctor && (
                <div className="rx-field-error" role="alert" data-rx-invalid="doctor">
                  {fieldErrors.doctor}
                </div>
              )}
            </div>
          </div>

          {/* Appointment Context Banner */}
          {appointmentId && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 8,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  padding: '3px 9px',
                  borderRadius: 6,
                  background: 'var(--color-blue-50)',
                  border: '1px solid var(--color-blue-100)',
                  color: 'var(--color-blue-700)',
                  fontWeight: 600,
                }}
              >
                Consultation #{appointmentToken || appointmentId.slice(0, 6)}
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer', color: '#1e293b' }}>
                <input
                  type="checkbox"
                  checked={markCompleted}
                  onChange={(e) => setMarkCompleted(e.target.checked)}
                />
                <span style={{ fontWeight: 500 }}>
                  Mark appointment as <strong>Completed</strong> upon saving
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Section 1.5: Physical Vitals & Metrics (Auto-fetched upon Patient Selection) */}
        {selectedPatientId && (
          <div
            className="rx-section-card"
            style={{
              border: '1px solid var(--color-blue-100)',
              background: '#fcfdff',
              borderRadius: 12,
              padding: '16px 18px',
              marginBottom: 16,
            }}
          >
            <div
              className="rx-section-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <div className="rx-section-title-wrap" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  className="rx-section-badge"
                  style={{
                    background: '#ede9fe',
                    color: '#6d28d9',
                    border: '1px solid #ddd6fe',
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <HeartPulse size={16} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                      Physical Vitals &amp; Metrics
                    </div>
                    {vitalsLoading ? (
                      <span style={{ fontSize: 11, color: 'var(--color-blue-500)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <RefreshCw size={11} className="animate-spin" /> Fetching vitals...
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          color: '#047857',
                          padding: '1px 8px',
                          borderRadius: 6,
                        }}
                      >
                        Auto-fetched from Patient Record
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>
                    Metrics are automatically embedded into the prescription preview and downloaded PDF
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {patientVitals.heightCm && patientVitals.weightKg && (
                  (() => {
                    const h = parseFloat(patientVitals.heightCm);
                    const w = parseFloat(patientVitals.weightKg);
                    if (h > 0 && w > 0) {
                      const bmi = (w / ((h / 100) * (h / 100))).toFixed(1);
                      return (
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: 'var(--color-blue-700)',
                            background: 'var(--color-blue-100)',
                            padding: '3px 9px',
                            borderRadius: 6,
                          }}
                        >
                          BMI: {bmi}
                        </div>
                      );
                    }
                    return null;
                  })()
                )}

                <button
                  type="button"
                  onClick={handleAddCustomVital}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    height: 30,
                    padding: '0 10px',
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 6,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#0f172a',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <Plus size={13} />
                  <span>Add Custom Vital</span>
                </button>
              </div>
            </div>

            {/* Standard Vitals Inputs */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: 12,
              }}
            >
              {/* BP */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  <HeartPulse size={12} style={{ color: '#dc2626' }} /> Blood Pressure (BP)
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. 120/80 mmHg"
                  value={patientVitals.bloodPressure}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, bloodPressure: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>

              {/* Blood Sugar */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  <Droplet size={12} style={{ color: '#d97706' }} /> Blood Sugar
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. 110 mg/dL"
                  value={patientVitals.bloodSugar}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, bloodSugar: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>

              {/* Body Temperature */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  <Thermometer size={12} style={{ color: '#0284c7' }} /> Body Temp
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. 98.6 °F"
                  value={patientVitals.bodyTemperature}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, bodyTemperature: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>

              {/* Blood Group */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  Blood Group
                </label>
                <input
                  type="text"
                  className="ui-input"
                  placeholder="e.g. O+, A+, B+"
                  value={patientVitals.bloodGroup}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, bloodGroup: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>

              {/* Height */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  Height (cm)
                </label>
                <input
                  type="number"
                  className="ui-input"
                  placeholder="e.g. 172"
                  value={patientVitals.heightCm}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, heightCm: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>

              {/* Weight */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 650, color: '#334155', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                  Weight (kg)
                </label>
                <input
                  type="number"
                  className="ui-input"
                  placeholder="e.g. 68"
                  value={patientVitals.weightKg}
                  onChange={(e) => setPatientVitals((prev) => ({ ...prev, weightKg: e.target.value }))}
                  style={{ height: 34, fontSize: 12.5 }}
                />
              </div>
            </div>

            {/* Custom Vitals items */}
            {patientVitals.customVitals.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                  Custom Metrics &amp; Indicators
                </span>
                {patientVitals.customVitals.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(140px, 1fr) minmax(140px, 1fr) auto',
                      gap: 8,
                      alignItems: 'center',
                      background: '#ffffff',
                      padding: '6px 10px',
                      borderRadius: 6,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <input
                      type="text"
                      className="ui-input"
                      placeholder="Metric label (e.g. SpO2, Pulse)"
                      value={item.label}
                      onChange={(e) => handleUpdateCustomVital(item.id, 'label', e.target.value)}
                      style={{ height: 30, fontSize: 12 }}
                    />
                    <input
                      type="text"
                      className="ui-input"
                      placeholder="Value (e.g. 98%, 72 bpm)"
                      value={item.value}
                      onChange={(e) => handleUpdateCustomVital(item.id, 'value', e.target.value)}
                      style={{ height: 30, fontSize: 12 }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomVital(item.id)}
                      title="Remove vital"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#ef4444',
                        cursor: 'pointer',
                        padding: 4,
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section 2: Diagnosis & Clinical Impression */}
        <div className="rx-section-card">
          <div className="rx-section-header">
            <div className="rx-section-title-wrap">
              <div className="rx-section-badge">
                <Stethoscope size={14} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                  Diagnosis &amp; Clinical Impression
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Enter primary diagnosis or quick-select from common clinical conditions
                </div>
              </div>
            </div>
          </div>

          <div>
            <AutoComplete
              className="rx-select-tall"
              value={diagnosis}
              onChange={(val) => setDiagnosis(val)}
              placeholder="e.g. Hypertension, Acute Gastritis, Type 2 Diabetes, Viral Fever..."
              options={COMMON_DIAGNOSES.map((d) => ({ value: d }))}
              style={{ width: '100%' }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {COMMON_DIAGNOSES.slice(0, 6).map((cd) => (
                <button
                  key={cd}
                  type="button"
                  onClick={() => setDiagnosis(cd)}
                  style={{
                    fontSize: 11.5,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: diagnosis === cd ? '1px solid var(--color-blue-300, #93c5fd)' : '1px solid #e2e8f0',
                    background: diagnosis === cd ? 'var(--color-blue-50)' : '#f8fafc',
                    color: diagnosis === cd ? 'var(--color-blue-700)' : '#475569',
                    cursor: 'pointer',
                    fontWeight: diagnosis === cd ? 600 : 500,
                    transition: 'all 0.15s ease',
                  }}
                >
                  + {cd}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section 3: Pharmacy Medicines Section */}
        <div className="rx-section-card">
          <div className="rx-section-header">
            <div className="rx-section-title-wrap">
              <div className="rx-section-badge">
                <Pill size={15} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                  Prescribed Medicines ({medicines.length})
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Search &amp; auto-populate from Pharmacy catalog
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {/* Available Packages Dropdown Button */}
              <Dropdown
                menu={{
                  items: packagesLoading
                    ? [
                        {
                          key: 'loading',
                          label: (
                            <div style={{ padding: '8px 12px', textAlign: 'center', color: '#64748b' }}>
                              <Spin size="small" style={{ marginRight: 6 }} /> Loading packages...
                            </div>
                          ),
                          disabled: true,
                        },
                      ]
                    : availablePackages.length === 0
                    ? [
                        {
                          key: 'empty',
                          label: (
                            <div style={{ padding: '8px 12px', color: '#64748b', fontSize: 12 }}>
                              No medicine packages found. Create packages in Medicine Packages module.
                            </div>
                          ),
                          disabled: true,
                        },
                      ]
                    : availablePackages.map((pkg) => ({
                        key: pkg.id,
                        label: (
                          <div style={{ padding: '4px 2px', minWidth: 260 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <span style={{ fontWeight: 650, color: '#0f172a' }}>{pkg.name}</span>
                              <Tag color="blue" style={{ margin: 0, fontSize: 10.5, borderRadius: 4 }}>
                                {pkg.medicines?.length || 0} meds
                              </Tag>
                            </div>
                            {pkg.description && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: '#64748b',
                                  marginTop: 2,
                                  maxWidth: 300,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {pkg.description}
                              </div>
                            )}
                            <div style={{ fontSize: 10.5, color: 'var(--color-blue-600)', marginTop: 3 }}>
                              {(pkg.medicines || []).slice(0, 3).map((m) => m.medicine_name).join(', ')}
                              {(pkg.medicines?.length || 0) > 3 ? ` +${(pkg.medicines?.length || 0) - 3} more` : ''}
                            </div>
                          </div>
                        ),
                        onClick: () => handleApplyPackage(pkg),
                      })),
                }}
                trigger={['click']}
                placement="bottomRight"
              >
                <button
                  type="button"
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--color-blue-600)',
                    background: 'var(--color-blue-50)',
                    border: '1px solid var(--color-blue-100)',
                    borderRadius: 6,
                    padding: '5px 12px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Package size={14} /> Available Packages <ChevronDown size={12} />
                </button>
              </Dropdown>

              <button
                type="button"
                onClick={handleAddMedicineRow}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#475569',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  padding: '5px 12px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Plus size={14} /> Add Row
              </button>

              {canAddPharmacyMedicine && (
                <button
                  type="button"
                  onClick={() => handleOpenAddMedicineDrawer()}
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--color-blue-600)',
                    background: 'var(--color-blue-50)',
                    border: '1px solid var(--color-blue-100)',
                    borderRadius: 6,
                    padding: '5px 12px',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Plus size={14} /> Add Medicine
                </button>
              )}
            </div>
          </div>

          {fieldErrors.items && (
            <div
              className="rx-field-error"
              role="alert"
              style={{ marginTop: 0 }}
              data-rx-invalid="items"
              data-rx-focus="[data-rx-medicine-list] input"
            >
              {fieldErrors.items}
            </div>
          )}

          {/* Quick Apply Package Chips Bar */}
          {availablePackages.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 14,
                padding: '8px 12px',
                background: 'var(--color-blue-50)',
                border: '1px solid var(--color-blue-100)',
                borderRadius: 8,
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: 'var(--color-blue-800)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  marginRight: 4,
                }}
              >
                <Package size={13} style={{ color: 'var(--color-blue-600)' }} /> Available Packages:
              </span>
              {availablePackages.map((pkg) => {
                const medNames = (pkg.medicines || []).map((m) => m.medicine_name).join(', ');
                return (
                  <Tooltip
                    key={pkg.id}
                    title={
                      <div style={{ maxWidth: 280, fontSize: 11.5 }}>
                        <div style={{ fontWeight: 650 }}>{pkg.name}</div>
                        {pkg.description && (
                          <div style={{ color: '#cbd5e1', marginTop: 2 }}>{pkg.description}</div>
                        )}
                        <div style={{ marginTop: 4, color: 'var(--color-blue-200)' }}>
                          <strong>Includes:</strong> {medNames || 'No medicines'}
                        </div>
                      </div>
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyPackage(pkg)}
                      style={{
                        fontSize: 11,
                        padding: '3px 9px',
                        borderRadius: 6,
                        border: '1px solid var(--color-blue-300, #93c5fd)',
                        background: '#ffffff',
                        color: 'var(--color-blue-700)',
                        cursor: 'pointer',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'var(--color-blue-600)';
                        e.currentTarget.style.color = '#ffffff';
                        e.currentTarget.style.borderColor = 'var(--color-blue-600)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = '#ffffff';
                        e.currentTarget.style.color = 'var(--color-blue-700)';
                        e.currentTarget.style.borderColor = 'var(--color-blue-300, #93c5fd)';
                      }}
                    >
                      <Plus size={11} />
                      <span>{pkg.name}</span>
                      <span style={{ fontSize: 10, opacity: 0.75 }}>({pkg.medicines?.length || 0})</span>
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} data-rx-medicine-list>
            {medicines.map((med, index) => {
              const isCatalogLinked = Boolean(med.medicineId);
              return (
                <div
                  key={med.key}
                  style={{
                    border: isCatalogLinked ? '1px solid var(--color-blue-200)' : '1px solid #e2e8f0',
                    borderRadius: 10,
                    background: isCatalogLinked ? '#f8fbff' : '#fafbfc',
                    padding: '16px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    boxShadow: isCatalogLinked ? '0 1px 3px color-mix(in srgb, var(--color-blue-600) 6%, transparent)' : 'none',
                  }}
                >
                  {/* Top Bar: Number badge, Search/Name Autocomplete, Variants selector, Delete */}
                  <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr auto auto', gap: 10, alignItems: 'center' }}>
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: isCatalogLinked ? 'var(--color-blue-600)' : 'var(--color-blue-100)',
                        color: isCatalogLinked ? '#ffffff' : 'var(--color-blue-700)',
                        fontSize: 11.5,
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {index + 1}
                    </span>

                    {/* Autocomplete Search input */}
                    <AutoComplete
                      className="rx-select-compact"
                      value={med.name}
                      placeholder="Search medicine by trade name, generic composition, or manufacturer..."
                      options={medicineOptions}
                      onSearch={(term) => handleSearchMedicines(term)}
                      onSelect={(_val, opt) => handleSelectMedicineOption(index, opt)}
                      onChange={(val) => handleUpdateMedicine(index, 'name', val)}
                      onFocus={() => {
                        if (medicineOptions.length === 0) {
                          handleSearchMedicines(med.name || '', true);
                        }
                      }}
                      filterOption={false}
                      defaultActiveFirstOption={true}
                      notFoundContent={
                        medicineSearching ? (
                          <div style={{ padding: 12, textAlign: 'center', color: '#64748b' }}>
                            <Spin size="small" style={{ marginRight: 8 }} />
                            <span>Searching pharmacy medicines...</span>
                          </div>
                        ) : (
                          <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ color: '#94a3b8', fontSize: 12 }}>
                              No matching medicines found in Pharmacy catalog.
                            </span>
                            {canAddPharmacyMedicine && (
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleOpenAddMedicineDrawer(index, med.name)}
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: 'var(--color-blue-600)',
                                  background: 'var(--color-blue-50)',
                                  border: '1px solid var(--color-blue-100)',
                                  borderRadius: 5,
                                  padding: '3px 9px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Plus size={12} />
                                {med.name.trim() ? `Add "${med.name.trim()}" in Pharmacy` : 'Add Medicine in Pharmacy'}
                              </button>
                            )}
                          </div>
                        )
                      }
                      style={{ width: '100%' }}
                    />

                    {/* Variant / Strength quick picker if multiple variants exist in pharmacy */}
                    {med.variants && med.variants.length > 1 && (
                      <Select
                        value={med.selectedVariantId}
                        onChange={(val) => handleSelectVariant(index, val)}
                        size="small"
                        placeholder="Variant"
                        style={{ minWidth: 150 }}
                        options={med.variants.map((v) => ({
                          value: v.id,
                          label: `${v.strength} ${v.strength_unit || ''} ${v.dosage_form} ${v.available_quantity != null ? `(${v.available_quantity} in stock)` : ''}`,
                        }))}
                      />
                    )}

                    {/* Remove Medicine */}
                    <button
                      type="button"
                      onClick={() => handleRemoveMedicine(index)}
                      disabled={medicines.length <= 1}
                      title="Remove medicine"
                      style={{
                        border: 'none',
                        background: 'none',
                        color: medicines.length <= 1 ? '#cbd5e1' : '#ef4444',
                        cursor: medicines.length <= 1 ? 'not-allowed' : 'pointer',
                        padding: 4,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {/* Auto-populated Pharmacy Fields Banner */}
                  {(isCatalogLinked || med.genericName || med.manufacturer || med.therapeuticCategory) && (
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 6,
                        padding: '6px 10px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 11,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontWeight: 650,
                          color: 'var(--color-blue-600)',
                        }}
                      >
                        <ShieldCheck size={13} />
                        Pharmacy Linked
                      </span>

                      {med.genericName && (
                        <span style={{ color: '#334155', background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>
                          <strong>Generic:</strong> {med.genericName}
                        </span>
                      )}

                      {med.manufacturer && (
                        <span style={{ color: '#334155', background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>
                          <strong>Mfr:</strong> {med.manufacturer}
                        </span>
                      )}

                      {med.therapeuticCategory && (
                        <span style={{ color: '#475569', background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>
                          <strong>Category:</strong> {med.therapeuticCategory}
                        </span>
                      )}

                      {med.availableStock !== undefined && med.availableStock !== null && (
                        <span
                          style={{
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: med.availableStock > 0 ? '#dcfce7' : '#fee2e2',
                            color: med.availableStock > 0 ? '#15803d' : '#b91c1c',
                          }}
                        >
                          {med.availableStock > 0 ? `Stock: ${med.availableStock}` : 'Out of stock'}
                        </span>
                      )}

                      {(med.finalPrice || med.mrp) && (
                        <span style={{ color: '#0f172a', fontWeight: 600 }}>
                          MRP: ₹{Number(med.finalPrice || med.mrp).toFixed(2)}
                        </span>
                      )}

                      {med.prescriptionRequired && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '1px 5px',
                            borderRadius: 3,
                            background: '#fee2e2',
                            color: '#991b1b',
                          }}
                        >
                          Rx REQUIRED
                        </span>
                      )}
                    </div>
                  )}

                  {/* Clinical Dosage & Administration Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 12,
                      alignItems: 'start',
                    }}
                  >
                    {/* Dosage Form / Dose */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                          DOSAGE / DOSE
                        </label>
                      </div>
                      <input
                        type="text"
                        value={med.dosage}
                        onChange={(e) => handleUpdateMedicine(index, 'dosage', e.target.value)}
                        placeholder="e.g. 1 Tablet"
                        className="ui-input rx-field-compact"
                      />
                    </div>

                    {/* Strength */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                          STRENGTH
                        </label>
                      </div>
                      <input
                        type="text"
                        value={med.strength}
                        onChange={(e) => handleUpdateMedicine(index, 'strength', e.target.value)}
                        placeholder="e.g. 500mg, 10ml"
                        className="ui-input rx-field-compact"
                      />
                    </div>

                    {/* Frequency */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 18, marginBottom: 4 }}>
                        <label
                          style={{
                            fontSize: 10.5,
                            fontWeight: 650,
                            color: !med.frequency && med.name.trim() ? '#b45309' : '#475569',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            width: '100%',
                            marginBottom: 0,
                          }}
                        >
                          <span>
                            FREQUENCY <span style={{ color: '#ef4444' }}>*</span>
                          </span>
                          {!med.frequency && med.name.trim() && (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 700,
                                color: '#b45309',
                                background: '#fef3c7',
                                padding: '0 4px',
                                borderRadius: 3,
                                border: '1px solid #fde68a',
                              }}
                            >
                              Required
                            </span>
                          )}
                        </label>
                      </div>
                      <Select
                        className="rx-select-compact"
                        value={med.frequency || undefined}
                        placeholder="Select frequency *"
                        status={
                          !med.frequency && med.name.trim()
                            ? fieldErrors.frequency?.[med.key]
                              ? 'error'
                              : 'warning'
                            : ''
                        }
                        onChange={(val) => handleUpdateMedicine(index, 'frequency', val)}
                        style={{ width: '100%' }}
                        options={COMMON_FREQUENCIES}
                      />
                      {fieldErrors.frequency?.[med.key] && (
                        <div className="rx-field-error" role="alert" data-rx-invalid="frequency">
                          {fieldErrors.frequency[med.key]}
                        </div>
                      )}
                    </div>

                    {/* Meal Timing */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                          MEAL TIMING
                        </label>
                      </div>
                      <Select
                        className="rx-select-compact"
                        value={med.mealTiming}
                        onChange={(val) => handleUpdateMedicine(index, 'mealTiming', val)}
                        style={{ width: '100%' }}
                        options={COMMON_MEAL_TIMINGS.map((m) => ({ label: m, value: m }))}
                      />
                    </div>

                    {/* Duration */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                          DURATION
                        </label>
                      </div>
                      <Select
                        className="rx-select-compact"
                        value={med.duration}
                        onChange={(val) => handleUpdateMedicine(index, 'duration', val)}
                        style={{ width: '100%' }}
                        options={COMMON_DURATIONS.map((d) => ({ label: d, value: d }))}
                      />
                    </div>

                    {/* Prescribed Quantity */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                          TOTAL QTY
                        </label>
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={med.prescribedQuantity}
                        onChange={(e) =>
                          handleUpdateMedicine(index, 'prescribedQuantity', parseInt(e.target.value, 10) || 1)
                        }
                        className="ui-input rx-field-compact"
                      />
                    </div>
                  </div>

                  {/* Special Instructions */}
                  <div>
                    <label style={{ fontSize: 10.5, fontWeight: 650, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      SPECIFIC INSTRUCTIONS / REMARKS
                    </label>
                    <input
                      type="text"
                      value={med.instructions}
                      onChange={(e) => handleUpdateMedicine(index, 'instructions', e.target.value)}
                      placeholder="e.g. Take with plenty of warm water. Avoid dairy products within 1 hour."
                      className="ui-input rx-field-compact"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section 4: Linked Labs & Diagnostic Investigations Section */}
        <div className="rx-section-card">
          <div className="rx-section-header">
            <div className="rx-section-title-wrap">
              <div className="rx-section-badge" style={{ background: '#f0f9ff', borderColor: '#bae6fd', color: '#0284c7' }}>
                <FlaskConical size={15} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                  Recommended Lab Investigations ({labTests.length})
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Search and assign from Linked Labs network
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddLabTest}
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: '#0284c7',
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderRadius: 7,
                padding: '6px 13px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Plus size={14} /> Add Investigation
            </button>
          </div>

          {labTests.length === 0 ? (
            <div
              style={{
                fontSize: 12.5,
                color: '#64748b',
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: 8,
                padding: '18px 16px',
                textAlign: 'center',
              }}
            >
              No diagnostic tests recommended yet. Click <strong>"+ Add Investigation"</strong> to select a Linked Lab and prescribe diagnostic tests.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {labTests.map((lab, index) => {
                const labObj = lab.selectedLab;
                const labServices = labObj?.services || [];

                // Tests available for autocomplete: this lab's services + system services + common panels
                const suggestedTests = [
                  ...labServices.map((s) => s.name),
                  ...systemLabServices.map((s) => s.name),
                  ...COMMON_LAB_INVESTIGATIONS,
                ];
                const uniqueSuggestedTests = Array.from(new Set(suggestedTests));

                return (
                  <div
                    key={lab.key}
                    style={{
                      border: labObj ? '1px solid #bae6fd' : '1px solid #e2e8f0',
                      borderRadius: 10,
                      background: labObj ? '#f8fcff' : '#fafbfc',
                      padding: '16px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                      boxShadow: labObj ? '0 1px 3px rgba(2, 132, 199, 0.05)' : 'none',
                    }}
                  >
                    {/* Top Row: Lab Selection & Test Name */}
                    <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr 1fr auto', gap: 12, alignItems: 'start' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: 22 }}>
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: labObj ? '#0284c7' : '#e0f2fe',
                            color: labObj ? '#ffffff' : '#0369a1',
                            fontSize: 11.5,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {index + 1}
                        </span>
                      </div>

                      {/* Select Linked Lab */}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                          <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                            ASSIGN LINKED LAB *
                          </label>
                        </div>
                        <Select
                          className="rx-select-compact"
                          showSearch
                          value={lab.labId || undefined}
                          onChange={(val) => handleSelectLab(index, val)}
                          placeholder="Select Linked Lab..."
                          loading={labsLoading}
                          style={{ width: '100%', height: 34 }}
                          filterOption={(input, option) =>
                            String(option?.label ?? '')
                              .toLowerCase()
                              .includes(input.toLowerCase())
                          }
                          options={availableLabs.map((l) => ({
                            value: l.id,
                            label: `${l.name}${l.city ? ` · ${l.city}` : ''}${l.phone ? ` (${l.phone})` : ''}`,
                          }))}
                        />
                      </div>

                      {/* Test / Investigation Name Autocomplete */}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', minHeight: 18, marginBottom: 4 }}>
                          <label style={{ fontSize: 10.5, fontWeight: 650, color: '#475569', display: 'block', marginBottom: 0 }}>
                            TEST / INVESTIGATION NAME *
                          </label>
                        </div>
                        <AutoComplete
                          className="rx-select-compact"
                          value={lab.testName}
                          onChange={(val) => {
                            const copy = [...labTests];
                            const item = copy[index];
                            if (item) {
                              item.testName = val;
                              setLabTests(copy);
                            }
                          }}
                          placeholder="e.g. Complete Blood Count (CBC), Fasting Blood Sugar..."
                          options={uniqueSuggestedTests.map((t) => ({ value: t }))}
                          style={{ width: '100%', height: 34 }}
                        />
                      </div>

                      {/* Remove Button */}
                      <div style={{ display: 'flex', alignItems: 'center', paddingTop: 22 }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveLabTest(index)}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: 6,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 6,
                          }}
                          title="Remove investigation"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Linked Lab Details Card */}
                    {labObj && (
                      <div
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e0f2fe',
                          borderRadius: 6,
                          padding: '8px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Building2 size={14} style={{ color: '#0284c7' }} />
                            <span style={{ fontWeight: 650, color: '#0369a1', fontSize: 12.5 }}>
                              {labObj.name}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                background: '#dcfce7',
                                color: '#15803d',
                                fontWeight: 600,
                                padding: '1px 5px',
                                borderRadius: 3,
                              }}
                            >
                              LINKED LAB
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: '#64748b' }}>
                            {labObj.phone && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Phone size={12} style={{ color: '#0284c7' }} />
                                {labObj.phone}
                              </span>
                            )}
                            {(labObj.start_time || labObj.end_time) && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Clock size={12} style={{ color: '#0284c7' }} />
                                {labObj.start_time || '08:00'} - {labObj.end_time || '20:00'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Location address */}
                        {(labObj.address_line_1 || labObj.city) && (
                          <div style={{ fontSize: 11, color: '#475569', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <MapPin size={12} style={{ color: '#94a3b8', flexShrink: 0 }} />
                            <span>
                              {[labObj.address_line_1, labObj.address_line_2, labObj.city, labObj.state, labObj.pincode]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </div>
                        )}

                        {/* Quick pick lab's offered services */}
                        {labServices.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                            <span style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>
                              Available Tests:
                            </span>
                            {labServices.map((svc) => (
                              <button
                                key={svc.id}
                                type="button"
                                onClick={() => {
                                  const copy = [...labTests];
                                  const item = copy[index];
                                  if (item) {
                                    item.testName = svc.name;
                                    setLabTests(copy);
                                  }
                                }}
                                style={{
                                  fontSize: 10.5,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  background: lab.testName === svc.name ? '#e0f2fe' : '#f1f5f9',
                                  color: lab.testName === svc.name ? '#0369a1' : '#334155',
                                  border: lab.testName === svc.name ? '1px solid #7dd3fc' : '1px solid #e2e8f0',
                                  cursor: 'pointer',
                                  fontWeight: lab.testName === svc.name ? 600 : 400,
                                }}
                              >
                                + {svc.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Patient Preparation Instructions */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <label style={{ fontSize: 10.5, fontWeight: 650, color: '#64748b' }}>
                          PATIENT PREPARATION / INSTRUCTIONS
                        </label>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {COMMON_LAB_PREPARATIONS.slice(0, 3).map((prep) => (
                            <button
                              key={prep}
                              type="button"
                              onClick={() => {
                                const copy = [...labTests];
                                const item = copy[index];
                                if (item) {
                                  item.instructions = prep;
                                  setLabTests(copy);
                                }
                              }}
                              style={{
                                fontSize: 10.5,
                                padding: '2px 7px',
                                borderRadius: 4,
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                color: '#475569',
                                cursor: 'pointer',
                              }}
                            >
                              {prep}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={lab.instructions}
                        onChange={(e) => {
                          const copy = [...labTests];
                          const item = copy[index];
                          if (item) {
                            item.instructions = e.target.value;
                            setLabTests(copy);
                          }
                        }}
                        placeholder="e.g. 10-12 hours overnight fasting required. Water intake allowed."
                        className="ui-input rx-field-compact"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 5: General Advice & Follow-up Scheduling */}
        <div className="rx-section-card">
          <div className="rx-section-header">
            <div className="rx-section-title-wrap">
              <div className="rx-section-badge">
                <Calendar size={14} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                  General Advice &amp; Follow-up
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Dietary instructions, lifestyle notes, and next review schedule
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            {/* General instructions */}
            <div>
              <label className="rx-label">
                GENERAL ADVICE / DIETARY INSTRUCTIONS
              </label>
              <textarea
                value={generalInstructions}
                onChange={(e) => setGeneralInstructions(e.target.value)}
                placeholder="e.g. Drink at least 3 liters of water daily. Avoid oily and spicy foods. Complete full antibiotic course."
                rows={3}
                className="ui-input"
                style={{ width: '100%', height: 84, padding: '10px 12px', fontSize: 12.5, borderRadius: 8 }}
              />
            </div>

            {/* Follow-up appointment scheduling */}
            <div>
              <label className="rx-label">
                RECOMMENDED FOLLOW-UP
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[3, 5, 7, 14, 30].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => handleQuickFollowUp(days)}
                      style={{
                        flex: 1,
                        height: 32,
                        fontSize: 12,
                        fontWeight: followUpDays === days ? 650 : 500,
                        borderRadius: 7,
                        border: followUpDays === days ? '1px solid var(--color-blue-300, #93c5fd)' : '1px solid #e2e8f0',
                        background: followUpDays === days ? 'var(--color-blue-50)' : '#ffffff',
                        color: followUpDays === days ? 'var(--color-blue-700)' : '#475569',
                        cursor: 'pointer',
                      }}
                    >
                      {days < 30 ? `${days}d` : '1m'}
                    </button>
                  ))}
                </div>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => {
                    setFollowUpDate(e.target.value);
                    setFollowUpDays(undefined);
                  }}
                  className="ui-input rx-field-input"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Drawer>

    <MedicineModal
      isOpen={isAddMedicineModalOpen}
      onClose={() => {
        setIsAddMedicineModalOpen(false);
        setMedicineModalInitialName('');
        setMedicineModalTargetRowIndex(null);
      }}
      medicine={null}
      onSave={handlePharmacyMedicineSaved}
      initialMedicineName={medicineModalInitialName}
      zIndex={1100}
    />

    <PrescriptionPreviewModal
      isOpen={isPreviewOpen}
      onClose={() => setIsPreviewOpen(false)}
      customData={previewDataContext}
      template={activeTemplate}
      zIndex={(zIndex ?? 1100) + 50}
    />
    </>
  );
}

export const CreatePrescriptionDrawer = CreatePrescriptionModal;
