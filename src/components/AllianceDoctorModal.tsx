import {
  AlertCircle,
  Award,
  Building2,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  Stethoscope,
  User,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import type {
  AllianceCategory,
  AllianceDoctor,
  AllianceDoctorInput,
  AllianceSpecialization,
} from '../types/allianceDoctor';
import api from '../utils/api';
import { handleEmailPaste, preventEmailSpaceKeyDown, stripEmailSpaces } from '../utils/emailInput';
import { getErrorMessage } from '../utils/errors';
import { Modal } from './ui/Modal';
import { Alert } from './ui/primitives';
import { SearchableSelect, type SearchableSelectOption } from './ui/SearchableSelect';

const GENDER_OPTIONS: SearchableSelectOption[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

interface AllianceDoctorModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctor: AllianceDoctor | null;
  onSave: () => void;
}

export function validateAllianceDoctorName(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) {
    return 'Doctor full name is required.';
  }
  if (trimmed.length < 2) {
    return 'Doctor name must be at least 2 characters.';
  }
  if (trimmed.length > 100) {
    return 'Doctor name cannot exceed 100 characters.';
  }
  if (/[0-9]/.test(val)) {
    return 'Numbers are not allowed in doctor name.';
  }
  if (/[^a-zA-Z\s.-]/.test(val)) {
    return 'Doctor name can only contain letters, spaces, hyphens, and periods.';
  }
  return undefined;
}

export function validateAllianceDoctorPhone(
  val: string,
  label = 'Mobile number',
): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (/[a-zA-Z]/.test(val)) {
    return `Letters are not allowed in ${label.toLowerCase()}.`;
  }
  if (/[^0-9+\s-]/.test(val)) {
    return `Special characters are not allowed in ${label.toLowerCase()}.`;
  }
  const digits = val.replace(/\D/g, '');
  if (digits.length < 7) {
    return `${label} must be at least 7 digits.`;
  }
  if (digits.length > 15) {
    return `${label} cannot exceed 15 digits.`;
  }
  return undefined;
}

export function validateAllianceDoctorEmail(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return 'Please enter a valid email address (e.g. doctor@example.com).';
  }
  if (trimmed.length > 150) {
    return 'Email address cannot exceed 150 characters.';
  }
  return undefined;
}

export function validateAllianceDoctorExperience(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (/[^0-9]/.test(trimmed)) {
    return 'Experience must contain only numbers.';
  }
  const num = parseInt(trimmed, 10);
  if (isNaN(num) || num < 0) {
    return 'Experience cannot be negative.';
  }
  if (num > 70) {
    return 'Experience cannot exceed 70 years.';
  }
  return undefined;
}

export function validateAllianceDoctorPincode(val: string, country?: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (/[^0-9]/.test(trimmed)) {
    return 'Pincode must contain only numbers.';
  }
  if (country && country.trim().toLowerCase() === 'india') {
    if (!/^[1-9][0-9]{5}$/.test(trimmed)) {
      return 'Indian pincode must be exactly 6 digits and cannot start with 0.';
    }
    return undefined;
  }
  if (trimmed.length < 4 || trimmed.length > 10) {
    return 'Pincode must be between 4 and 10 digits.';
  }
  return undefined;
}

/** Category / Specialization: required on the doctor form, also used for custom names. */
export function validateAllianceTaxonomyName(
  val: string,
  label: 'Category' | 'Specialization',
  required = true,
): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return required ? `${label} is required.` : undefined;
  if (trimmed.length < 2) return `${label} must be at least 2 characters.`;
  if (trimmed.length > 100) return `${label} cannot exceed 100 characters.`;
  if (/[0-9]/.test(trimmed)) return `Numbers are not allowed in ${label.toLowerCase()}.`;
  if (/[^a-zA-Z\s,()./&'-]/.test(trimmed)) {
    return `${label} can only contain letters and standard punctuation.`;
  }
  if (!/[a-zA-Z]/.test(trimmed)) return `${label} must contain letters.`;
  return undefined;
}

export function validateAllianceDoctorQualification(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 2) return 'Qualification must be at least 2 characters.';
  if (trimmed.length > 100) return 'Qualification cannot exceed 100 characters.';
  if (/[0-9]/.test(trimmed)) return 'Numbers are not allowed in qualification.';
  if (/[^a-zA-Z\s.,/()&-]/.test(trimmed)) {
    return 'Qualification can only contain letters and academic punctuation.';
  }
  return undefined;
}

export function validateAllianceDoctorMobile(val: string): string | undefined {
  if (!val.trim()) return 'Mobile number is required.';
  return validateAllianceDoctorPhone(val, 'Mobile number');
}

export function validateAllianceDoctorAlternateMobile(
  alt: string,
  mobile: string,
): string | undefined {
  const err = validateAllianceDoctorPhone(alt, 'Alternate mobile number');
  if (err) return err;
  const altDigits = alt.replace(/\D/g, '');
  if (altDigits && altDigits === mobile.replace(/\D/g, '')) {
    return 'Alternate mobile number must be different from the mobile number.';
  }
  return undefined;
}

export function validateAllianceDoctorAddressLine(val: string, label: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 3) return `${label} must be at least 3 characters.`;
  if (trimmed.length > 255) return `${label} cannot exceed 255 characters.`;
  if (/[^a-zA-Z0-9\s,./#&()'-]/.test(trimmed)) return `${label} contains invalid characters.`;
  if (!/[a-zA-Z0-9]/.test(trimmed)) return `${label} must contain letters or numbers.`;
  return undefined;
}

/** City, District, State and Country. */
export function validateAlliancePlaceName(val: string, label: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 2) return `${label} must be at least 2 characters.`;
  if (trimmed.length > 100) return `${label} cannot exceed 100 characters.`;
  if (/[0-9]/.test(trimmed)) return `Numbers are not allowed in ${label.toLowerCase()}.`;
  if (/[^a-zA-Z\s.'-]/.test(trimmed)) {
    return `${label} can only contain letters, spaces, hyphens, and periods.`;
  }
  return undefined;
}

export function validateAllianceHospitalName(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 2) return 'Hospital / clinic name must be at least 2 characters.';
  if (trimmed.length > 150) return 'Hospital / clinic name cannot exceed 150 characters.';
  if (/[^a-zA-Z0-9\s,.&()'/-]/.test(trimmed)) {
    return 'Hospital / clinic name contains invalid characters.';
  }
  if (!/[a-zA-Z]/.test(trimmed)) return 'Hospital / clinic name must contain letters.';
  return undefined;
}

export function validateAllianceRegistrationNumber(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < 3) return 'Registration number must be at least 3 characters.';
  if (trimmed.length > 50) return 'Registration number cannot exceed 50 characters.';
  if (/[^a-zA-Z0-9/-]/.test(trimmed)) {
    return 'Registration number can only contain letters, numbers, hyphens, and slashes.';
  }
  if (!/[0-9]/.test(trimmed)) return 'Registration number must contain at least one number.';
  return undefined;
}

export function validateAllianceDescription(val: string, max = 1000): string | undefined {
  if (val.trim().length > max) return `Description cannot exceed ${max} characters.`;
  return undefined;
}

function AllianceFieldError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <div className="alliance-error-text" role="alert">
      <AlertCircle size={12} />
      <span>{message}</span>
    </div>
  );
}

export default function AllianceDoctorModal({
  isOpen,
  onClose,
  doctor,
  onSave,
}: AllianceDoctorModalProps) {
  // A. Doctor Information
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [qualification, setQualification] = useState('');
  const [experience, setExperience] = useState('');
  const [gender, setGender] = useState('MALE');

  // B. Contact Information
  const [mobileNumber, setMobileNumber] = useState('');
  const [alternateMobileNumber, setAlternateMobileNumber] = useState('');
  const [email, setEmail] = useState('');

  // C. Address Information
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('India');
  const [pincode, setPincode] = useState('');

  // D. Other Information
  const [hospitalClinicName, setHospitalClinicName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const submittingRef = useRef(false);
  const submittingCategoryRef = useRef(false);
  const submittingSpecRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Dynamic Categories & Specializations state
  const [categoriesList, setCategoriesList] = useState<AllianceCategory[]>([]);
  const [specializationsList, setSpecializationsList] = useState<AllianceSpecialization[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);

  // Inline custom category creation state
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategoryLoading, setAddingCategoryLoading] = useState(false);
  const [newCategoryError, setNewCategoryError] = useState<string | undefined>(undefined);

  // Inline custom specialization creation state
  const [isAddingSpecialization, setIsAddingSpecialization] = useState(false);
  const [newSpecializationName, setNewSpecializationName] = useState('');
  const [addingSpecializationLoading, setAddingSpecializationLoading] = useState(false);
  const [newSpecializationError, setNewSpecializationError] = useState<string | undefined>(
    undefined,
  );

  const fetchOptions = async () => {
    setLoadingOptions(true);
    try {
      const [catRes, specRes] = await Promise.allSettled([
        api.get<{ data: AllianceCategory[] }>('alliances/categories'),
        api.get<{ data: AllianceSpecialization[] }>('alliances/specializations'),
      ]);
      if (catRes.status === 'fulfilled' && catRes.value.data?.data) {
        setCategoriesList(catRes.value.data.data);
      }
      if (specRes.status === 'fulfilled' && specRes.value.data?.data) {
        setSpecializationsList(specRes.value.data.data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingOptions(false);
    }
  };

  const selectTaxonomy = (field: 'category' | 'specialization', val: string) => {
    if (field === 'category') setCategory(val);
    else setSpecialization(val);
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({
      ...prev,
      [field]: validateAllianceTaxonomyName(
        val,
        field === 'category' ? 'Category' : 'Specialization',
      ),
    }));
  };

  const handleAddNewCategory = async () => {
    const trimmed = newCategoryName.trim().replace(/\s+/g, ' ');
    if (addingCategoryLoading || submittingCategoryRef.current) return;
    const validationError = validateAllianceTaxonomyName(trimmed, 'Category');
    if (validationError) {
      setNewCategoryError(validationError);
      return;
    }
    // Reuse an existing entry instead of creating a case-variant duplicate.
    const existing = categoriesList.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      selectTaxonomy('category', existing.name);
      setNewCategoryName('');
      setIsAddingCategory(false);
      return;
    }
    submittingCategoryRef.current = true;
    setAddingCategoryLoading(true);
    try {
      const res = await api.post<{ data: AllianceCategory }>('alliances/categories', {
        name: trimmed,
      });
      const created = res.data.data;
      setCategoriesList((prev) => {
        if (prev.some((c) => c.name.toLowerCase() === created.name.toLowerCase())) return prev;
        return [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
      });
      selectTaxonomy('category', created.name);
      setNewCategoryName('');
      setIsAddingCategory(false);
    } catch (err: unknown) {
      setNewCategoryError(getErrorMessage(err, 'Failed to add category.'));
    } finally {
      submittingCategoryRef.current = false;
      setAddingCategoryLoading(false);
    }
  };

  const handleAddNewSpecialization = async () => {
    const trimmed = newSpecializationName.trim().replace(/\s+/g, ' ');
    if (addingSpecializationLoading || submittingSpecRef.current) return;
    const validationError = validateAllianceTaxonomyName(trimmed, 'Specialization');
    if (validationError) {
      setNewSpecializationError(validationError);
      return;
    }
    const existing = specializationsList.find(
      (sp) => sp.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      selectTaxonomy('specialization', existing.name);
      setNewSpecializationName('');
      setIsAddingSpecialization(false);
      return;
    }
    submittingSpecRef.current = true;
    setAddingSpecializationLoading(true);
    try {
      const res = await api.post<{ data: AllianceSpecialization }>('alliances/specializations', {
        name: trimmed,
      });
      const created = res.data.data;
      setSpecializationsList((prev) => {
        if (prev.some((sp) => sp.name.toLowerCase() === created.name.toLowerCase())) return prev;
        return [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
      });
      selectTaxonomy('specialization', created.name);
      setNewSpecializationName('');
      setIsAddingSpecialization(false);
    } catch (err: unknown) {
      setNewSpecializationError(getErrorMessage(err, 'Failed to add specialization.'));
    } finally {
      submittingSpecRef.current = false;
      setAddingSpecializationLoading(false);
    }
  };

  const categoryOptions: SearchableSelectOption[] = useMemo(() => {
    const list: SearchableSelectOption[] = categoriesList.map((c) => ({
      value: c.name,
      label: c.name,
    }));
    if (category && !list.some((o) => o.value.toLowerCase() === category.toLowerCase())) {
      list.unshift({ value: category, label: category, badge: 'Custom', badgeTone: 'blue' });
    }
    return list;
  }, [categoriesList, category]);

  const specializationOptions: SearchableSelectOption[] = useMemo(() => {
    const list: SearchableSelectOption[] = specializationsList.map((s) => ({
      value: s.name,
      label: s.name,
    }));
    if (
      specialization &&
      !list.some((o) => o.value.toLowerCase() === specialization.toLowerCase())
    ) {
      list.unshift({
        value: specialization,
        label: specialization,
        badge: 'Custom',
        badgeTone: 'blue',
      });
    }
    return list;
  }, [specializationsList, specialization]);

  useEffect(() => {
    if (isOpen) {
      submittingRef.current = false;
      setError(null);
      setErrors({});
      setTouched({});
      setIsAddingCategory(false);
      setIsAddingSpecialization(false);
      setNewCategoryName('');
      setNewSpecializationName('');
      setNewCategoryError(undefined);
      setNewSpecializationError(undefined);
      void fetchOptions();

      if (doctor) {
        setName(doctor.name || '');
        setCategory(doctor.category || '');
        setSpecialization(doctor.specialization || '');
        setQualification(doctor.qualification || '');
        setExperience(
          doctor.experience_years !== null && doctor.experience_years !== undefined
            ? String(doctor.experience_years)
            : '',
        );
        setGender(doctor.gender || 'MALE');

        setMobileNumber(doctor.mobile_number || '');
        setAlternateMobileNumber(doctor.alternate_mobile_number || '');
        setEmail(doctor.email || '');

        setAddressLine1(doctor.address_line_1 || '');
        setAddressLine2(doctor.address_line_2 || '');
        setCity(doctor.city || '');
        setDistrict(doctor.district || '');
        setState(doctor.state || '');
        setCountry(doctor.country || 'India');
        setPincode(doctor.pincode || '');

        setHospitalClinicName(doctor.hospital_clinic_name || '');
        setRegistrationNumber(doctor.registration_number || '');
        setDescription(doctor.description || '');
        setStatus(doctor.status || 'ACTIVE');
      } else {
        setName('');
        setCategory('');
        setSpecialization('');
        setQualification('');
        setExperience('');
        setGender('MALE');

        setMobileNumber('');
        setAlternateMobileNumber('');
        setEmail('');

        setAddressLine1('');
        setAddressLine2('');
        setCity('');
        setDistrict('');
        setState('');
        setCountry('India');
        setPincode('');

        setHospitalClinicName('');
        setRegistrationNumber('');
        setDescription('');
        setStatus('ACTIVE');
      }
    }
  }, [isOpen, doctor]);

  type FieldValues = {
    name: string;
    category: string;
    specialization: string;
    qualification: string;
    experience: string;
    mobileNumber: string;
    alternateMobileNumber: string;
    email: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    district: string;
    state: string;
    country: string;
    pincode: string;
    hospitalClinicName: string;
    registrationNumber: string;
    description: string;
  };

  const currentValues = (): FieldValues => ({
    name,
    category,
    specialization,
    qualification,
    experience,
    mobileNumber,
    alternateMobileNumber,
    email,
    addressLine1,
    addressLine2,
    city,
    district,
    state,
    country,
    pincode,
    hospitalClinicName,
    registrationNumber,
    description,
  });

  const validateField = (field: keyof FieldValues, v: FieldValues): string | undefined => {
    switch (field) {
      case 'name':
        return validateAllianceDoctorName(v.name);
      case 'category':
        return validateAllianceTaxonomyName(v.category, 'Category');
      case 'specialization':
        return validateAllianceTaxonomyName(v.specialization, 'Specialization');
      case 'qualification':
        return validateAllianceDoctorQualification(v.qualification);
      case 'experience':
        return validateAllianceDoctorExperience(v.experience);
      case 'mobileNumber':
        return validateAllianceDoctorMobile(v.mobileNumber);
      case 'alternateMobileNumber':
        return validateAllianceDoctorAlternateMobile(v.alternateMobileNumber, v.mobileNumber);
      case 'email':
        return validateAllianceDoctorEmail(v.email);
      case 'addressLine1':
        return validateAllianceDoctorAddressLine(v.addressLine1, 'Address line 1');
      case 'addressLine2':
        return validateAllianceDoctorAddressLine(v.addressLine2, 'Address line 2');
      case 'city':
        return validateAlliancePlaceName(v.city, 'City');
      case 'district':
        return validateAlliancePlaceName(v.district, 'District');
      case 'state':
        return validateAlliancePlaceName(v.state, 'State');
      case 'country':
        return validateAlliancePlaceName(v.country, 'Country');
      case 'pincode':
        return validateAllianceDoctorPincode(v.pincode, v.country);
      case 'hospitalClinicName':
        return validateAllianceHospitalName(v.hospitalClinicName);
      case 'registrationNumber':
        return validateAllianceRegistrationNumber(v.registrationNumber);
      case 'description':
        return validateAllianceDescription(v.description);
      default:
        return undefined;
    }
  };

  /** Fields whose result depends on another field, re-checked when that field changes. */
  const DEPENDENTS: Partial<Record<keyof FieldValues, Array<keyof FieldValues>>> = {
    mobileNumber: ['alternateMobileNumber'],
    country: ['pincode'],
  };

  const handleBlur = (field: keyof FieldValues) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const v = currentValues();
    setErrors((prev) => ({ ...prev, [field]: validateField(field, v) }));
  };

  /** Re-validates a field (and fields that depend on it) as the user types, once touched. */
  const revalidate = (field: keyof FieldValues, value: string) => {
    const v = { ...currentValues(), [field]: value };
    setErrors((prev) => {
      const next = { ...prev };
      if (touched[field]) next[field] = validateField(field, v);
      for (const dep of DEPENDENTS[field] ?? []) {
        if (touched[dep]) next[dep] = validateField(dep, v);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submittingRef.current) return;

    const v = currentValues();
    const fields = Object.keys(v) as Array<keyof FieldValues>;
    const newErrors: Record<string, string | undefined> = {};
    for (const f of fields) newErrors[f] = validateField(f, v);
    setErrors(newErrors);
    setTouched(Object.fromEntries(fields.map((f) => [f, true])));

    if (Object.values(newErrors).some(Boolean)) {
      setError('Please review and correct the errors highlighted below.');
      bodyRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setError(null);

    const payload: AllianceDoctorInput = {
      name: name.trim(),
      category: category.trim() || null,
      specialization: specialization.trim() || null,
      qualification: qualification.trim() || null,
      experience_years: experience.trim() ? parseInt(experience.trim(), 10) : null,
      gender: gender || null,
      mobile_number: mobileNumber.trim() || null,
      alternate_mobile_number: alternateMobileNumber.trim() || null,
      email: email.trim() || null,
      address_line_1: addressLine1.trim() || null,
      address_line_2: addressLine2.trim() || null,
      city: city.trim() || null,
      district: district.trim() || null,
      state: state.trim() || null,
      country: country.trim() || null,
      pincode: pincode.trim() || null,
      hospital_clinic_name: hospitalClinicName.trim() || null,
      registration_number: registrationNumber.trim() || null,
      description: description.trim() || null,
      status,
    };

    try {
      if (doctor) {
        await api.put(`alliances/doctors/${doctor.id}`, payload);
      } else {
        await api.post('alliances/doctors', payload);
      }
      onSave();
      onClose();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to save alliance doctor.'));
      bodyRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={loading ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="alliance-doctor-drawer-modal"
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
              color: 'var(--color-blue-600)',
              border: '1px solid var(--color-blue-200)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 16%, transparent)',
            }}
          >
            <Stethoscope size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: 16.5,
                fontWeight: 700,
                color: 'var(--ui-text, #0f172a)',
                letterSpacing: '-0.01em',
              }}
            >
              {doctor ? 'Edit Alliance Doctor' : 'Add Alliance Doctor'}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
              {doctor
                ? `Editing alliance profile for ${doctor.name}`
                : 'Register a partner or alliance doctor into the network'}
            </div>
          </div>
        </div>
      }
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="ui-modal-form"
        style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
      >
        <style>{`
          .alliance-section-card {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 18px;
            margin-bottom: 16px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
          }
          .alliance-section-header {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 14px;
            padding-bottom: 10px;
            border-bottom: 1px solid #f1f5f9;
          }
          .alliance-section-badge {
            width: 24px;
            height: 24px;
            border-radius: 6px;
            background: var(--color-blue-50);
            color: var(--color-blue-600);
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .alliance-section-title {
            font-size: 13px;
            font-weight: 700;
            color: #1e293b;
            text-transform: uppercase;
            letter-spacing: 0.04em;
          }
          .alliance-field-label {
            font-size: 12px;
            font-weight: 600;
            color: #334155;
            display: flex;
            align-items: center;
            gap: 4px;
            margin-bottom: 5px;
          }
          .alliance-input-error {
            border-color: #ef4444 !important;
            box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.15) !important;
          }
          .alliance-error-text {
            font-size: 11.5px;
            color: #ef4444;
            margin-top: 4px;
            display: flex;
            align-items: center;
            gap: 4px;
          }
        `}</style>

        <div
          ref={bodyRef}
          className="ui-modal-body"
          style={{ flex: 1, overflowY: 'auto', padding: '18px 22px' }}
        >
          {error && (
            <div style={{ marginBottom: 16 }}>
              <Alert>{error}</Alert>
            </div>
          )}

          {/* Section A: Doctor Information */}
          <div className="alliance-section-card">
            <div className="alliance-section-header">
              <div className="alliance-section-badge">
                <User size={14} />
              </div>
              <span className="alliance-section-title">A. Doctor Information</span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Doctor Name */}
              <div className="md:col-span-2">
                <label className="alliance-field-label" htmlFor="alliance-doc-name">
                  <span>Doctor Name</span>
                  <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Stethoscope
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: errors.name ? '#ef4444' : '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-name"
                    type="text"
                    className={`ui-input ${errors.name ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. Dr. Ramesh Kumar"
                    value={name}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^a-zA-Z\s.-]/g, '').slice(0, 100);
                      setName(val);
                      revalidate('name', val);
                    }}
                    onBlur={() => handleBlur('name')}
                    aria-invalid={Boolean(errors.name)}
                    required
                  />
                </div>
                <AllianceFieldError message={errors.name} />
              </div>

              {/* Category (Dropdown with custom add option) */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="alliance-field-label !mb-0" htmlFor="alliance-doc-category">
                    <span>Category</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  {!isAddingCategory ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingCategory(true);
                        setNewCategoryName('');
                      }}
                      className="inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      <Plus size={11} strokeWidth={2.5} />
                      <span>Add New</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAddingCategory(false)}
                      className="cursor-pointer text-[11px] font-medium text-slate-400 hover:text-slate-600"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {isAddingCategory ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      className="ui-input !h-9 text-xs"
                      placeholder="Enter new category name…"
                      value={newCategoryName}
                      aria-invalid={Boolean(newCategoryError)}
                      onChange={(e) => {
                        setNewCategoryName(e.target.value.slice(0, 100));
                        setNewCategoryError(undefined);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddNewCategory();
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={addingCategoryLoading || !newCategoryName.trim()}
                      onClick={handleAddNewCategory}
                      className="h-9 cursor-pointer rounded-lg bg-blue-600 px-3 text-xs font-semibold whitespace-nowrap text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:opacity-50"
                    >
                      {addingCategoryLoading ? 'Saving…' : 'Add'}
                    </button>
                  </div>
                ) : (
                  <SearchableSelect
                    id="alliance-doc-category"
                    options={categoryOptions}
                    value={category}
                    onChange={(val) => selectTaxonomy('category', val)}
                    placeholder="Select doctor category…"
                    searchPlaceholder="Search categories…"
                    clearable
                    onClear={() => selectTaxonomy('category', '')}
                    loading={loadingOptions}
                  />
                )}
                {isAddingCategory ? (
                  <AllianceFieldError message={newCategoryError} />
                ) : (
                  <AllianceFieldError message={errors.category} />
                )}
                <span className="mt-1 block text-[11px] text-slate-400">
                  Select doctor category or click Add New to customize
                </span>
              </div>

              {/* Specialization (Dropdown with custom add option) */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    className="alliance-field-label !mb-0"
                    htmlFor="alliance-doc-specialization"
                  >
                    <span>Specialization</span>
                    <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  {!isAddingSpecialization ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingSpecialization(true);
                        setNewSpecializationName('');
                      }}
                      className="inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      <Plus size={11} strokeWidth={2.5} />
                      <span>Add New</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAddingSpecialization(false)}
                      className="cursor-pointer text-[11px] font-medium text-slate-400 hover:text-slate-600"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {isAddingSpecialization ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      className="ui-input !h-9 text-xs"
                      placeholder="Enter new specialization name…"
                      value={newSpecializationName}
                      aria-invalid={Boolean(newSpecializationError)}
                      onChange={(e) => {
                        setNewSpecializationName(e.target.value.slice(0, 100));
                        setNewSpecializationError(undefined);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddNewSpecialization();
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={addingSpecializationLoading || !newSpecializationName.trim()}
                      onClick={handleAddNewSpecialization}
                      className="h-9 cursor-pointer rounded-lg bg-blue-600 px-3 text-xs font-semibold whitespace-nowrap text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:opacity-50"
                    >
                      {addingSpecializationLoading ? 'Saving…' : 'Add'}
                    </button>
                  </div>
                ) : (
                  <SearchableSelect
                    id="alliance-doc-specialization"
                    options={specializationOptions}
                    value={specialization}
                    onChange={(val) => selectTaxonomy('specialization', val)}
                    placeholder="Select doctor specialization…"
                    searchPlaceholder="Search specializations…"
                    clearable
                    onClear={() => selectTaxonomy('specialization', '')}
                    loading={loadingOptions}
                  />
                )}
                {isAddingSpecialization ? (
                  <AllianceFieldError message={newSpecializationError} />
                ) : (
                  <AllianceFieldError message={errors.specialization} />
                )}
                <span className="mt-1 block text-[11px] text-slate-400">
                  Select doctor specialization or click Add New to customize
                </span>
              </div>

              {/* Qualification */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-qualification">
                  <span>Qualification</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <GraduationCap
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-qualification"
                    type="text"
                    className={`ui-input ${errors.qualification ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. MBBS, MD, DM"
                    value={qualification}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 100);
                      setQualification(val);
                      revalidate('qualification', val);
                    }}
                    onBlur={() => handleBlur('qualification')}
                    aria-invalid={Boolean(errors.qualification)}
                  />
                </div>
                <AllianceFieldError message={errors.qualification} />
              </div>

              {/* Experience */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-experience">
                  <span>Experience (Years)</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Award
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: errors.experience ? '#ef4444' : '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-experience"
                    type="number"
                    min="0"
                    max="70"
                    className={`ui-input ${errors.experience ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. 15"
                    value={experience}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                      setExperience(val);
                      revalidate('experience', val);
                    }}
                    onBlur={() => handleBlur('experience')}
                  />
                </div>
                <AllianceFieldError message={errors.experience} />
              </div>

              {/* Gender */}
              <div className="md:col-span-2">
                <label className="alliance-field-label">
                  <span>Gender</span>
                </label>
                <SearchableSelect
                  options={GENDER_OPTIONS}
                  value={gender}
                  onChange={(val) => setGender(val || 'MALE')}
                  placeholder="Select Gender"
                />
              </div>
            </div>
          </div>

          {/* Section B: Contact Information */}
          <div className="alliance-section-card">
            <div className="alliance-section-header">
              <div className="alliance-section-badge">
                <Phone size={14} />
              </div>
              <span className="alliance-section-title">B. Contact Information</span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Mobile Number */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-mobile">
                  <span>Mobile Number</span>
                  <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Phone
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: errors.mobileNumber ? '#ef4444' : '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-mobile"
                    type="tel"
                    className={`ui-input ${errors.mobileNumber ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. +91 98765 43210"
                    value={mobileNumber}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9+\s-]/g, '').slice(0, 16);
                      setMobileNumber(val);
                      revalidate('mobileNumber', val);
                    }}
                    onBlur={() => handleBlur('mobileNumber')}
                  />
                </div>
                <AllianceFieldError message={errors.mobileNumber} />
              </div>

              {/* Alternate Mobile Number */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-alt-mobile">
                  <span>Alternate Mobile Number</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Phone
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: errors.alternateMobileNumber ? '#ef4444' : '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-alt-mobile"
                    type="tel"
                    className={`ui-input ${errors.alternateMobileNumber ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. +91 91234 56789"
                    value={alternateMobileNumber}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9+\s-]/g, '').slice(0, 16);
                      setAlternateMobileNumber(val);
                      revalidate('alternateMobileNumber', val);
                    }}
                    onBlur={() => handleBlur('alternateMobileNumber')}
                  />
                </div>
                <AllianceFieldError message={errors.alternateMobileNumber} />
              </div>

              {/* Email Address */}
              <div className="md:col-span-2">
                <label className="alliance-field-label" htmlFor="alliance-doc-email">
                  <span>Email Address</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Mail
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: errors.email ? '#ef4444' : '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-email"
                    type="email"
                    className={`ui-input ${errors.email ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. doctor@hospital.com"
                    value={email}
                    onKeyDown={preventEmailSpaceKeyDown}
                    onPaste={(e) =>
                      handleEmailPaste(e, (cleaned) => {
                        const val = cleaned.slice(0, 150);
                        setEmail(val);
                        revalidate('email', val);
                      })
                    }
                    onChange={(e) => {
                      const val = stripEmailSpaces(e.target.value).slice(0, 150);
                      setEmail(val);
                      revalidate('email', val);
                    }}
                    onBlur={() => handleBlur('email')}
                  />
                </div>
                <AllianceFieldError message={errors.email} />
              </div>
            </div>
          </div>

          {/* Section C: Address Information */}
          <div className="alliance-section-card">
            <div className="alliance-section-header">
              <div className="alliance-section-badge">
                <MapPin size={14} />
              </div>
              <span className="alliance-section-title">C. Address Information</span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Address Line 1 */}
              <div className="md:col-span-2">
                <label className="alliance-field-label" htmlFor="alliance-doc-addr1">
                  <span>Address Line 1</span>
                </label>
                <input
                  id="alliance-doc-addr1"
                  type="text"
                  className={`ui-input ${errors.addressLine1 ? 'alliance-input-error' : ''}`}
                  placeholder="House / Flat No., Building, Street"
                  value={addressLine1}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 255);
                    setAddressLine1(val);
                    revalidate('addressLine1', val);
                  }}
                  onBlur={() => handleBlur('addressLine1')}
                  aria-invalid={Boolean(errors.addressLine1)}
                />
                <AllianceFieldError message={errors.addressLine1} />
              </div>

              {/* Address Line 2 */}
              <div className="md:col-span-2">
                <label className="alliance-field-label" htmlFor="alliance-doc-addr2">
                  <span>Address Line 2</span>
                </label>
                <input
                  id="alliance-doc-addr2"
                  type="text"
                  className={`ui-input ${errors.addressLine2 ? 'alliance-input-error' : ''}`}
                  placeholder="Area, Landmark, Locality"
                  value={addressLine2}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 255);
                    setAddressLine2(val);
                    revalidate('addressLine2', val);
                  }}
                  onBlur={() => handleBlur('addressLine2')}
                  aria-invalid={Boolean(errors.addressLine2)}
                />
                <AllianceFieldError message={errors.addressLine2} />
              </div>

              {/* City */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-city">
                  <span>City</span>
                </label>
                <input
                  id="alliance-doc-city"
                  type="text"
                  className={`ui-input ${errors.city ? 'alliance-input-error' : ''}`}
                  placeholder="e.g. Chennai"
                  value={city}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 100);
                    setCity(val);
                    revalidate('city', val);
                  }}
                  onBlur={() => handleBlur('city')}
                  aria-invalid={Boolean(errors.city)}
                />
                <AllianceFieldError message={errors.city} />
              </div>

              {/* District */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-district">
                  <span>District</span>
                </label>
                <input
                  id="alliance-doc-district"
                  type="text"
                  className={`ui-input ${errors.district ? 'alliance-input-error' : ''}`}
                  placeholder="e.g. Chennai"
                  value={district}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 100);
                    setDistrict(val);
                    revalidate('district', val);
                  }}
                  onBlur={() => handleBlur('district')}
                  aria-invalid={Boolean(errors.district)}
                />
                <AllianceFieldError message={errors.district} />
              </div>

              {/* State */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-state">
                  <span>State</span>
                </label>
                <input
                  id="alliance-doc-state"
                  type="text"
                  className={`ui-input ${errors.state ? 'alliance-input-error' : ''}`}
                  placeholder="e.g. Tamil Nadu"
                  value={state}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 100);
                    setState(val);
                    revalidate('state', val);
                  }}
                  onBlur={() => handleBlur('state')}
                  aria-invalid={Boolean(errors.state)}
                />
                <AllianceFieldError message={errors.state} />
              </div>

              {/* Country */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-country">
                  <span>Country</span>
                </label>
                <input
                  id="alliance-doc-country"
                  type="text"
                  className={`ui-input ${errors.country ? 'alliance-input-error' : ''}`}
                  placeholder="e.g. India"
                  value={country}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 100);
                    setCountry(val);
                    revalidate('country', val);
                  }}
                  onBlur={() => handleBlur('country')}
                  aria-invalid={Boolean(errors.country)}
                />
                <AllianceFieldError message={errors.country} />
              </div>

              {/* Pincode */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-pincode">
                  <span>Pincode</span>
                </label>
                <input
                  id="alliance-doc-pincode"
                  type="text"
                  className={`ui-input ${errors.pincode ? 'alliance-input-error' : ''}`}
                  placeholder="e.g. 600001"
                  value={pincode}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
                    setPincode(val);
                    revalidate('pincode', val);
                  }}
                  onBlur={() => handleBlur('pincode')}
                />
                <AllianceFieldError message={errors.pincode} />
              </div>
            </div>
          </div>

          {/* Section D: Other Information */}
          <div className="alliance-section-card">
            <div className="alliance-section-header">
              <div className="alliance-section-badge">
                <Building2 size={14} />
              </div>
              <span className="alliance-section-title">D. Other Information</span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Hospital / Clinic Name */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-hospital">
                  <span>Hospital / Clinic Name</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Building2
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-hospital"
                    type="text"
                    className={`ui-input ${errors.hospitalClinicName ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. Apollo Hospital, City Clinic"
                    value={hospitalClinicName}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 150);
                      setHospitalClinicName(val);
                      revalidate('hospitalClinicName', val);
                    }}
                    onBlur={() => handleBlur('hospitalClinicName')}
                    aria-invalid={Boolean(errors.hospitalClinicName)}
                  />
                </div>
                <AllianceFieldError message={errors.hospitalClinicName} />
              </div>

              {/* Registration Number */}
              <div>
                <label className="alliance-field-label" htmlFor="alliance-doc-regno">
                  <span>Registration Number</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <ShieldCheck
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#94a3b8',
                    }}
                  />
                  <input
                    id="alliance-doc-regno"
                    type="text"
                    className={`ui-input ${errors.registrationNumber ? 'alliance-input-error' : ''}`}
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. MCI-2015-87654"
                    value={registrationNumber}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 50);
                      setRegistrationNumber(val);
                      revalidate('registrationNumber', val);
                    }}
                    onBlur={() => handleBlur('registrationNumber')}
                    aria-invalid={Boolean(errors.registrationNumber)}
                  />
                </div>
                <AllianceFieldError message={errors.registrationNumber} />
              </div>

              {/* Description */}
              <div className="md:col-span-2">
                <label className="alliance-field-label" htmlFor="alliance-doc-desc">
                  <span>Description / Notes</span>
                </label>
                <textarea
                  id="alliance-doc-desc"
                  className={`ui-input ${errors.description ? 'alliance-input-error' : ''}`}
                  style={{ minHeight: 76, padding: '8px 12px', resize: 'vertical' }}
                  placeholder="Enter notes, bio, or alliance agreement details..."
                  value={description}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 1000);
                    setDescription(val);
                    revalidate('description', val);
                  }}
                  onBlur={() => handleBlur('description')}
                  aria-invalid={Boolean(errors.description)}
                />
                <AllianceFieldError message={errors.description} />
              </div>

              {/* Status */}
              <div className="md:col-span-2">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
                      Doctor Alliance Status
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {status === 'ACTIVE'
                        ? 'Doctor is currently Active and eligible for referrals/consultations.'
                        : 'Doctor is Inactive and temporarily suspended from alliances.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatus((prev) => (prev === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'))}
                    className={`ui-btn ui-btn-sm ${status === 'ACTIVE' ? 'ui-btn-primary' : 'ui-btn-neutral'}`}
                    style={{
                      background: status === 'ACTIVE' ? '#16a34a' : undefined,
                      borderColor: status === 'ACTIVE' ? '#16a34a' : undefined,
                      color: status === 'ACTIVE' ? '#ffffff' : undefined,
                      fontWeight: 600,
                    }}
                  >
                    {status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Action Footer */}
        <div
          className="ui-modal-foot"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            padding: '14px 22px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
          }}
        >
          <button
            type="button"
            className="ui-btn ui-btn-neutral"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="ui-btn ui-btn-primary"
            disabled={loading}
            style={{
              background: 'linear-gradient(135deg, var(--color-blue-600) 0%, var(--color-blue-700) 100%)',
              borderColor: 'var(--color-blue-700)',
              color: '#ffffff',
              boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 28%, transparent)',
              fontWeight: 600,
            }}
          >
            {loading ? 'Saving...' : doctor ? 'Save Changes' : 'Create Alliance Doctor'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
