import { App } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  TestTube2,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';

import { LAB_PROFILE_CHANGED } from '../../components/client/labPortalEvents';
import {
  toTimeInputValue,
  validateLabAddressLine,
  validateLabCity,
  validateLabEmail,
  validateLabHours,
  validateLabMapLink,
  validateLabName,
  validateLabPhone,
  validateLabPincode,
  validateLabState,
} from '../../components/LabModal';
import { NetworkNameCell } from '../../components/NetworkListParts';
import { RecordAction, RecordCard } from '../../components/RecordCard';
import { CARD_SCROLL } from '../../components/ui/cardScrollLayout';
import { CopyableCode } from '../../components/ui/CopyableCode';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../components/ui/FormDrawerParts';
import { HeartbeatLoader } from '../../components/ui/HeartbeatLoader';
import { Modal } from '../../components/ui/Modal';
import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Badge, cx, StatusDot } from '../../components/ui/primitives';
import { activeStatus, ProfileDrawer, ProfileSection } from '../../components/ui/ProfileDrawer';
import { StatStrip } from '../../components/ui/StatStrip';
import { useMainScrolled } from '../../hooks/useMainScrolled';
import { usePageRefresh } from '../../hooks/usePageRefresh';
import type { Resource } from '../../hooks/useResource';
import {
  filled,
  formatDate,
  formatExportDate,
  formatRupees,
  tenure,
  timeAgo,
} from '../../lib/format';
import api from '../../utils/api';
import {
  handleEmailPaste,
  preventEmailSpaceKeyDown,
  stripEmailSpaces,
} from '../../utils/emailInput';
import { getErrorMessage } from '../../utils/errors';
import { getUploadSizeError } from '../../utils/uploadLimits';
import { labServiceFigures, labServiceStats } from '../operationsStats';

/** A titled card (same look as the Web App's Settings sections). */
function InfoCard({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200/80 bg-white shadow-2xs">
      <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
            <Icon size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm leading-5 font-bold text-slate-900">{title}</h2>
            {description && <p className="text-[11.5px] leading-4 text-slate-500">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** One label / value line inside an InfoCard. */
function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2.5 text-xs first:pt-0 last:border-b-0 last:pb-0">
      <span className="shrink-0 font-medium text-slate-500">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

export interface LabProfile {
  id: string;
  name: string;
  address_line_1?: string | null;
  address_line_2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  email?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  map_link?: string | null;
  contact_visibility?: boolean;
  total_services?: number;
}

export interface LabServiceItem {
  id: string;
  name: string;
  service_code?: string | null;
  category?: string | null;
  sample_type?: string | null;
  price?: number | string | null;
  status: 'ACTIVE' | 'INACTIVE';
  description?: string | null;
  created_at?: string;
  updated_at?: string;
}

const SERVICE_FACETS: Facet<LabServiceItem>[] = [
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    quick: true,
    value: (s) => filled(s.category) ?? 'Uncategorized',
  },
  {
    id: 'sample',
    label: 'Sample type',
    allLabel: 'All sample types',
    value: (s) => filled(s.sample_type) ?? 'Not specified',
  },
];

const SERVICE_COLUMN_GROUPS = [
  { id: 'details', label: 'Service details', description: 'What is tested and what it costs.' },
  {
    id: 'record',
    label: 'Status & added',
    description: 'Whether it is active, and when it was added.',
  },
];

const servicePriceOf = (s: LabServiceItem) => {
  const n = Number(s.price);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/* ── Edit Laboratory Profile: one rule per field ─────────────
 * What a field takes while typing (strip, max) matches what its validator
 * accepts on Save, and the server holds the same rules (labProfileSchema).
 */
interface ProfileForm {
  name: string;
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  startTime: string;
  endTime: string;
  mapLink: string;
}

type ProfileField = keyof ProfileForm;
type ProfileErrors = Partial<Record<ProfileField, string | undefined>>;

const EMPTY_PROFILE_FORM: ProfileForm = {
  name: '',
  phone: '',
  email: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
  startTime: '',
  endTime: '',
  mapLink: '',
};

/** Characters a field drops as they are typed or pasted, and its longest value. */
const PROFILE_INPUT: Record<ProfileField, { max: number; strip?: RegExp }> = {
  name: { max: 150, strip: /[^a-zA-Z0-9\s.,'&-]/g },
  phone: { max: 16, strip: /[^0-9+\s-]/g },
  email: { max: 150 },
  addressLine1: { max: 255, strip: /[^a-zA-Z0-9\s,./#&-]/g },
  addressLine2: { max: 255, strip: /[^a-zA-Z0-9\s,./#&-]/g },
  city: { max: 100, strip: /[^a-zA-Z\s-]/g },
  state: { max: 100, strip: /[^a-zA-Z\s-]/g },
  pincode: { max: 10, strip: /[^0-9]/g },
  startTime: { max: 5 },
  endTime: { max: 5 },
  mapLink: { max: 2048, strip: /\s/g },
};

const PROFILE_FIELD_ORDER: ProfileField[] = [
  'name',
  'phone',
  'email',
  'startTime',
  'endTime',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'pincode',
  'mapLink',
];

const PROFILE_INPUT_ID: Record<ProfileField, string> = {
  name: 'labNameInput',
  phone: 'labPhoneInput',
  email: 'labEmailInput',
  addressLine1: 'labAddress1Input',
  addressLine2: 'labAddress2Input',
  city: 'labCityInput',
  state: 'labStateInput',
  pincode: 'labPincodeInput',
  startTime: 'labStartTimeInput',
  endTime: 'labEndTimeInput',
  mapLink: 'labMapLinkInput',
};

function cleanProfileInput(field: ProfileField, raw: string): string {
  const { max, strip } = PROFILE_INPUT[field];
  const text = field === 'email' ? stripEmailSpaces(raw) : raw;
  return (strip ? text.replace(strip, '') : text).slice(0, max);
}

/** Every problem in the form, by field; empty when it can be saved. */
function profileFormErrors(form: ProfileForm): ProfileErrors {
  const hours = validateLabHours(form.startTime, form.endTime);
  const all: ProfileErrors = {
    name: validateLabName(form.name),
    phone: validateLabPhone(form.phone),
    email: validateLabEmail(form.email),
    startTime: hours.startTime,
    endTime: hours.endTime,
    addressLine1: validateLabAddressLine(form.addressLine1, 'Address Line 1'),
    addressLine2: validateLabAddressLine(form.addressLine2, 'Address Line 2'),
    city: validateLabCity(form.city),
    state: validateLabState(form.state),
    pincode: validateLabPincode(form.pincode),
    mapLink: validateLabMapLink(form.mapLink),
  };
  const errors: ProfileErrors = {};
  for (const field of PROFILE_FIELD_ORDER) {
    const message = all[field];
    if (message) errors[field] = message;
  }
  return errors;
}

export default function LabProfilePage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  // The header stays at the top while the page scrolls under it.
  const [pageRef, scrolled] = useMainScrolled<HTMLDivElement>();

  const [profile, setProfile] = useState<LabProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'services' | 'schedule' | 'location'>(
    'overview',
  );

  // Custom Logo State & File Input Ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customLogo, setCustomLogo] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  // Services Catalog State (Loaded on demand when services tab is selected)
  const [services, setServices] = useState<LabServiceItem[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesLoaded, setServicesLoaded] = useState(false);
  const [servicesError, setServicesError] = useState('');
  const [servicesSyncedAt, setServicesSyncedAt] = useState<number | null>(null);
  const [serviceStatusFilter, setServiceStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>(
    'ALL',
  );
  const [viewingService, setViewingService] = useState<LabServiceItem | null>(null);

  // Edit Drawer State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form Fields for Edit Drawer
  const [form, setForm] = useState<ProfileForm>(EMPTY_PROFILE_FORM);
  const [contactVisibility, setContactVisibility] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<ProfileErrors>({});
  const [touched, setTouched] = useState<Partial<Record<ProfileField, boolean>>>({});

  // The first load starts with `loading` on; a Refresh keeps the page shown, as its skeleton.
  const fetchProfile = useCallback(async () => {
    try {
      const response = await api.get<LabProfile>('lab-portal/profile');
      setProfile(response.data);

      // Check stored custom logo for this facility
      if (response.data?.id) {
        const storedLogo = localStorage.getItem(`labClientLogo_${response.data.id}`);
        if (storedLogo) {
          setCustomLogo(storedLogo);
        }
      }
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to load laboratory profile.'));
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchProfile();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchProfile]);

  // Load services lazily when Services tab is opened
  const fetchServices = useCallback(async () => {
    try {
      setServicesLoading(true);
      const res = await api.get<LabServiceItem[]>('lab-portal/services');
      const list = Array.isArray(res.data) ? res.data : [];
      setServices(list);
      setServicesError('');
      setServicesSyncedAt(Date.now());
      setServicesLoaded(true);
    } catch (err: unknown) {
      setServices([]);
      setServicesError(getErrorMessage(err, 'Failed to load services.'));
      setServicesLoaded(true);
    } finally {
      setServicesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'services' && !servicesLoaded && !servicesLoading) {
      const timer = setTimeout(() => {
        void fetchServices();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [activeTab, servicesLoaded, servicesLoading, fetchServices]);

  // The profile, and the services list when its tab is open: the page is back once both are.
  const { refreshing, refresh: refreshPage } = usePageRefresh(() =>
    Promise.all([fetchProfile(), activeTab === 'services' ? fetchServices() : undefined]),
  );

  // Handle Logo Upload via File Input
  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      void message.error('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }

    const sizeError = getUploadSizeError(file);
    if (sizeError) {
      void message.error(sizeError);
      return;
    }

    setIsUploadingLogo(true);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setCustomLogo(dataUrl);
      if (profile?.id) {
        localStorage.setItem(`labClientLogo_${profile.id}`, dataUrl);
      }
      setIsUploadingLogo(false);
      void message.success('Laboratory logo updated successfully!');
    };
    reader.onerror = () => {
      setIsUploadingLogo(false);
      void message.error('Failed to read image file.');
    };
    reader.readAsDataURL(file);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = () => {
    setCustomLogo(null);
    if (profile?.id) {
      localStorage.removeItem(`labClientLogo_${profile.id}`);
    }
    void message.success('Facility logo removed.');
  };

  const openEditModal = () => {
    if (!profile) return;
    setForm({
      name: profile.name ?? '',
      phone: profile.phone ?? '',
      email: profile.email ?? '',
      addressLine1: profile.address_line_1 ?? '',
      addressLine2: profile.address_line_2 ?? '',
      city: profile.city ?? '',
      state: profile.state ?? '',
      pincode: profile.pincode ?? '',
      startTime: toTimeInputValue(profile.start_time),
      endTime: toTimeInputValue(profile.end_time),
      mapLink: profile.map_link ?? '',
    });
    setContactVisibility(
      profile.contact_visibility !== undefined ? Boolean(profile.contact_visibility) : true,
    );
    setFieldErrors({});
    setTouched({});
    setIsEditModalOpen(true);
  };

  // Opening and closing times are checked together, so a change to one updates both.
  const linkedFields = (field: ProfileField): ProfileField[] =>
    field === 'startTime' || field === 'endTime' ? ['startTime', 'endTime'] : [field];

  const showErrors = (next: ProfileForm, fields: ProfileField[]) => {
    const errors = profileFormErrors(next);
    setFieldErrors((prev) => {
      const merged = { ...prev };
      for (const f of fields) merged[f] = errors[f];
      return merged;
    });
  };

  /** A field's value as typed, cleaned; its message updates once the field was left or saved. */
  const changeField = (field: ProfileField, raw: string) => {
    const next = { ...form, [field]: cleanProfileInput(field, raw) };
    setForm(next);
    const fields = linkedFields(field);
    if (fields.some((f) => touched[f] === true || Boolean(fieldErrors[f])))
      showErrors(next, fields);
  };

  const leaveField = (field: ProfileField) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    showErrors(form, linkedFields(field));
  };

  /** The props every text input of the form shares. */
  const inputProps = (field: ProfileField) => {
    const id = PROFILE_INPUT_ID[field];
    return {
      id,
      name: field,
      value: form[field],
      maxLength: PROFILE_INPUT[field].max,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => changeField(field, e.target.value),
      onBlur: () => leaveField(field),
      'aria-invalid': Boolean(fieldErrors[field]),
      'aria-describedby': fieldErrors[field] ? `${id}-note` : undefined,
      className: 'ui-input',
    };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    // Nothing is sent while any field is wrong: every message shows, the first
    // wrong field takes the focus, and the toast names its problem.
    const errors = profileFormErrors(form);
    setFieldErrors(errors);
    setTouched(Object.fromEntries(PROFILE_FIELD_ORDER.map((f) => [f, true])));
    const firstField = PROFILE_FIELD_ORDER.find((f) => errors[f]);
    if (firstField) {
      document.getElementById(PROFILE_INPUT_ID[firstField])?.focus();
      void message.error(errors[firstField] ?? 'Please correct the highlighted fields.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address_line_1: form.addressLine1.trim() || null,
        address_line_2: form.addressLine2.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: form.pincode.trim() || null,
        start_time: form.startTime.trim() || null,
        end_time: form.endTime.trim() || null,
        map_link: form.mapLink.trim() || null,
        contact_visibility: contactVisibility,
      };

      const res = await api.put<LabProfile>('lab-portal/profile', payload);
      setProfile(res.data);

      // Update cached lab object in localStorage so topbar and sidebar lab names update instantly
      const currentLabStr = localStorage.getItem('labClientLab');
      if (currentLabStr) {
        try {
          const currentLab = JSON.parse(currentLabStr) as Record<string, unknown>;
          localStorage.setItem(
            'labClientLab',
            JSON.stringify({ ...currentLab, name: res.data.name }),
          );
        } catch {
          // Ignore parsing errors for stored lab object
        }
      }

      // The sidebar shows the lab name: let it load the new one.
      window.dispatchEvent(new Event(LAB_PROFILE_CHANGED));

      void message.success('Laboratory profile updated successfully!');
      setIsEditModalOpen(false);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to update laboratory profile.'));
    } finally {
      setSaving(false);
    }
  };

  // Services & Catalog tab: the same list, filters and summary as the Web App's lists.
  const servicesResource: Resource<LabServiceItem> = {
    items: services,
    loading: servicesLoading,
    error: servicesError,
    syncedAt: servicesSyncedAt,
    refresh: fetchServices,
  };
  const serviceStats = useMemo(
    () =>
      labServiceStats(
        labServiceFigures(
          services.map((s) => ({
            ...s,
            created_at: s.created_at ?? '',
            updated_at: s.updated_at ?? s.created_at ?? '',
          })),
        ),
        new Date(servicesSyncedAt ?? 0),
      ),
    [services, servicesSyncedAt],
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 py-24 text-slate-400">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        <span className="text-xs font-medium text-slate-500">Loading laboratory profile…</span>
      </div>
    );
  }

  const isPublic =
    profile?.contact_visibility !== undefined ? Boolean(profile.contact_visibility) : true;

  const operatingHours =
    profile?.start_time && profile?.end_time
      ? `${profile.start_time} — ${profile.end_time}`
      : (profile?.start_time ?? profile?.end_time ?? 'Schedule not configured');

  const fullStreetAddress = [profile?.address_line_1, profile?.address_line_2]
    .filter(Boolean)
    .join(', ');

  const cityStatePincode = [profile?.city, profile?.state, profile?.pincode]
    .filter(Boolean)
    .join(', ');

  const initials = profile?.name ? profile.name.slice(0, 2).toUpperCase() : 'LP';

  const tabs: {
    value: 'overview' | 'services' | 'schedule' | 'location';
    label: string;
    icon: LucideIcon;
    count?: string;
  }[] = [
    { value: 'overview', label: 'Overview & Credentials', icon: Building2 },
    {
      value: 'services',
      label: 'Services & Catalog',
      icon: FlaskConical,
      count: `${profile?.total_services ?? services.length} Tests`,
    },
    { value: 'schedule', label: 'Operating Schedule', icon: Calendar },
    { value: 'location', label: 'Location & Coordinates', icon: Compass },
  ];

  const serviceColumns: Column<LabServiceItem>[] = [
    {
      id: 'name',
      header: 'Service Name',
      group: 'details',
      hideable: false,
      sort: (s) => s.name.toLowerCase(),
      exportAs: [
        { header: 'Service Name', value: (s) => s.name },
        { header: 'Service Code', value: (s) => s.service_code },
      ],
      cell: (s) => (
        <NetworkNameCell
          name={s.name}
          {...(s.service_code
            ? { code: s.service_code, codeLabel: 'service code' }
            : { sub: 'No code' })}
          onOpen={() => setViewingService(s)}
        />
      ),
    },
    {
      id: 'category',
      header: 'Service Category',
      group: 'details',
      sort: (s) => (s.category ?? '').toLowerCase(),
      exportValue: (s) => s.category,
      cell: (s) =>
        s.category ? (
          <span className="font-medium text-slate-900">{s.category}</span>
        ) : (
          <span className="ui-muted">Uncategorized</span>
        ),
    },
    {
      id: 'sample_type',
      header: 'Sample Type',
      group: 'details',
      hideBelow: 'lg',
      sort: (s) => (s.sample_type ?? '').toLowerCase(),
      exportValue: (s) => s.sample_type,
      cell: (s) =>
        s.sample_type ? (
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <TestTube2 size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
            {s.sample_type}
          </span>
        ) : (
          <span className="ui-muted">Not specified</span>
        ),
    },
    {
      id: 'price',
      header: 'Service Price',
      group: 'details',
      sort: servicePriceOf,
      exportValue: servicePriceOf,
      cell: (s) => (
        <span
          className={
            servicePriceOf(s) > 0
              ? 'font-semibold text-slate-900 tabular-nums'
              : 'ui-muted tabular-nums'
          }
        >
          {formatRupees(servicePriceOf(s))}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (s) => s.status,
      exportValue: (s) => (s.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (s) => <StatusDot active={s.status === 'ACTIVE'} />,
    },
    {
      id: 'tenure',
      header: 'Added',
      group: 'record',
      hideBelow: 'xl',
      sort: (s) => -new Date(s.created_at ?? 0).getTime(),
      exportValue: (s) => formatExportDate(s.created_at),
      cell: (s) => tenure(s.created_at, 'New service'),
    },
  ];

  return (
    <div
      ref={pageRef}
      className={cx(
        'ui-page ui-theme-teal ui-busy-host w-full space-y-3',
        // The services list scrolls inside the page so its pagination stays put.
        activeTab === 'services' ? CARD_SCROLL.page : 'pb-12',
        refreshing && 'is-busy',
      )}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing laboratory profile…" />
      <PageHeader
        className={cx('ui-page-head-sticky', scrolled && 'is-scrolled')}
        icon={Building2}
        title={profile?.name ?? 'Laboratory Profile'}
        subtitle="Diagnostic facility operational profile, contact credentials, operating schedule, and laboratory services."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                void refreshPage();
              }}
              disabled={loading || refreshing}
              aria-busy={refreshing}
              aria-label="Refresh"
              title="Refresh profile details"
              className={headerButtonClass.icon}
            >
              <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => {
                void navigate('/client/services');
              }}
              className={headerButtonClass.secondary}
            >
              <FlaskConical size={13} className="text-blue-600" />
              <span>Manage Catalog</span>
            </button>
            {profile?.map_link && (
              <a
                href={profile.map_link}
                target="_blank"
                rel="noopener noreferrer"
                className={headerButtonClass.secondary}
              >
                <span>Google Maps</span>
                <ExternalLink size={12} className="text-slate-400" />
              </a>
            )}
          </>
        }
        primaryAction={
          <button type="button" onClick={openEditModal} className={headerButtonClass.primary}>
            <Edit3 size={13} />
            <span>Edit Profile</span>
          </button>
        }
      />

      {/* ── Facility summary card with logo upload ── */}
      <section className="flex flex-col justify-between gap-3.5 rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          {/* Logo / Monogram Avatar with Inline Upload Overlay */}
          <div className="group relative shrink-0">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleLogoFileChange}
              accept="image/png,image/jpeg,image/webp,image/jpg"
              style={{ display: 'none' }}
              aria-label="Upload Laboratory Logo"
            />

            {customLogo ? (
              <img
                src={customLogo}
                alt={profile?.name ?? 'Laboratory'}
                className="h-13 w-13 rounded-xl border border-slate-200 bg-white object-cover shadow-2xs"
              />
            ) : (
              <div className="flex h-13 w-13 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-lg font-bold text-blue-700 shadow-2xs select-none">
                {initials}
              </div>
            )}

            {/* Logo Hover / Action Button */}
            <div className="absolute inset-0 flex items-center justify-center gap-1 rounded-xl bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingLogo}
                title={customLogo ? 'Change Logo' : 'Upload Logo'}
                aria-label="Upload or Change Logo"
                className="cursor-pointer rounded-md bg-white p-1 text-slate-800 shadow-xs transition-colors hover:bg-slate-100"
              >
                {isUploadingLogo ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Camera size={12} />
                )}
              </button>
              {customLogo && (
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  disabled={isUploadingLogo}
                  title="Remove Logo"
                  aria-label="Remove Custom Logo"
                  className="cursor-pointer rounded-md bg-white p-1 text-rose-600 shadow-xs transition-colors hover:bg-rose-50"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base leading-tight font-bold tracking-tight text-slate-900">
                {profile?.name ?? 'Diagnostic Laboratory'}
              </h2>
              <Badge tone="green">Verified Facility</Badge>
              <Badge tone={isPublic ? 'green' : 'neutral'}>
                {isPublic ? (
                  <>
                    <Eye size={11} className="mr-1 inline" />
                    <span>Public Directory</span>
                  </>
                ) : (
                  <>
                    <EyeOff size={11} className="mr-1 inline" />
                    <span>Private / Unlisted</span>
                  </>
                )}
              </Badge>
              <Badge tone="blue">
                <ShieldCheck size={11} className="mr-1 inline" />
                <span>Accredited Partner</span>
              </Badge>
              {profile?.city && (
                <Badge>
                  <MapPin size={11} className="mr-1 inline" />
                  <span>{profile.city}</span>
                </Badge>
              )}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-500">
              {fullStreetAddress || cityStatePincode || 'Complete diagnostic center profile'}
            </div>
          </div>
        </div>

        {/* Right Status Summary Pills */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:self-auto">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <FlaskConical size={13} className="text-blue-600" />
            <span>Configured Tests:</span>
            <strong className="ml-0.5 font-bold text-slate-900">
              {profile?.total_services ?? 0}
            </strong>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <Clock size={13} className="text-blue-600" />
            <span>Hours:</span>
            <span className="ml-0.5 font-medium text-slate-800">{operatingHours}</span>
          </div>
        </div>
      </section>

      {/* ── Section tabs (Web App tab style) ── */}
      <div
        className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-200"
        role="tablist"
        aria-label="Laboratory profile sections"
      >
        {tabs.map(({ value, label, icon: Icon, count }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={activeTab === value}
            onClick={() => setActiveTab(value)}
            className={cx(
              'ui-tap inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
              activeTab === value
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            <Icon size={13} />
            <span>{label}</span>
            {count && (
              <span className="rounded-full border border-slate-200 bg-slate-100 px-1.5 text-[10px] text-slate-600">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── TAB 1: Overview & Credentials (3 Structured Cards) ── */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <InfoCard icon={Building2} title="General & Communication">
            <InfoRow label="Laboratory Name">
              <span className="truncate font-semibold text-slate-900">{profile?.name ?? '—'}</span>
            </InfoRow>
            <InfoRow label="Contact Phone">
              {profile?.phone ? (
                <a
                  href={`tel:${profile.phone}`}
                  className="inline-flex items-center gap-1 truncate font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <Phone size={11} className="text-slate-400" />
                  <span>{profile.phone}</span>
                </a>
              ) : (
                <span className="text-slate-400 italic">Not configured</span>
              )}
            </InfoRow>
            <InfoRow label="Official Email">
              {profile?.email ? (
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center gap-1 truncate font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <Mail size={11} className="text-slate-400" />
                  <span>{profile.email}</span>
                </a>
              ) : (
                <span className="text-slate-400 italic">Not configured</span>
              )}
            </InfoRow>
            <InfoRow label="Directory Presence">
              <span className="font-semibold text-slate-900">
                {isPublic ? 'Public in Doctor Referral List' : 'Direct Referrals Only'}
              </span>
            </InfoRow>
          </InfoCard>

          <InfoCard icon={Clock} title="Hours & Clinical Capacity">
            <InfoRow label="Opening Time">
              <span className="font-semibold text-slate-900">{profile?.start_time ?? '—'}</span>
            </InfoRow>
            <InfoRow label="Closing Time">
              <span className="font-semibold text-slate-900">{profile?.end_time ?? '—'}</span>
            </InfoRow>
            <InfoRow label="Schedule Summary">
              <span className="font-semibold text-slate-900">{operatingHours}</span>
            </InfoRow>
            <InfoRow label="Clinical Tests">
              <span className="font-bold text-blue-700">
                {profile?.total_services ?? 0} Listed Services
              </span>
            </InfoRow>
          </InfoCard>

          <InfoCard icon={MapPin} title="Physical Facility & Navigation">
            <InfoRow label="Street Address">
              <span className="block max-w-[200px] truncate font-semibold text-slate-900">
                {fullStreetAddress || (
                  <span className="font-normal text-slate-400 italic">Not provided</span>
                )}
              </span>
            </InfoRow>
            <InfoRow label="City & State">
              <span className="font-semibold text-slate-900">
                {[profile?.city, profile?.state].filter(Boolean).join(', ') || '—'}
              </span>
            </InfoRow>
            <InfoRow label="Postal Code">
              <span className="font-semibold text-slate-900">{profile?.pincode ?? '—'}</span>
            </InfoRow>
            <InfoRow label="Maps Navigation">
              {profile?.map_link ? (
                <a
                  href={profile.map_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <span>Open Link</span>
                  <ExternalLink size={11} className="text-slate-400" />
                </a>
              ) : (
                <span className="text-slate-400 italic">No link added</span>
              )}
            </InfoRow>
          </InfoCard>
        </div>
      )}

      {/* ── TAB 2: Services & Test Catalog ── */}
      {activeTab === 'services' && (
        <div
          data-testid="lab-profile-services-panel"
          // Fills the rest of the page; never squeezed below a usable list height.
          className="ui-fill-child overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs md:flex md:min-h-[420px] md:flex-1 md:flex-col"
        >
          <DataView<LabServiceItem>
            layout="workspace"
            accent="teal"
            prefsKey="lab-client-profile-services"
            canCreate={false}
            canUpdate={false}
            canDelete={false}
            columnGroups={SERVICE_COLUMN_GROUPS}
            summary={
              // Nothing to count when the list itself failed to load; the table shows the error.
              servicesError && !servicesSyncedAt ? null : (
                <StatStrip
                  label="Listed services summary"
                  items={serviceStats}
                  loading={!servicesSyncedAt}
                />
              )
            }
            title="Listed Laboratory Services"
            titleTag="Diagnostic Tests"
            subtitle="Diagnostic menu offered by this center for doctor referrals and patient sample collections."
            icon={FlaskConical}
            noun="service"
            nounPlural="services"
            resource={servicesResource}
            tabs={(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => ({
              id: st,
              label: st === 'ALL' ? 'All Services' : st === 'ACTIVE' ? 'Active' : 'Inactive',
              count:
                st === 'ALL' ? services.length : services.filter((s) => s.status === st).length,
            }))}
            activeTab={serviceStatusFilter}
            onTabChange={(id) => setServiceStatusFilter(id as 'ALL' | 'ACTIVE' | 'INACTIVE')}
            tabFilter={(s, tab) => s.status === tab}
            searchPlaceholder="Search tests by name, code or category…"
            searchFields={(s) => [s.name, s.service_code, s.category, s.sample_type, s.description]}
            facets={SERVICE_FACETS}
            dateOf={(s) => s.created_at}
            dateLabel="Added"
            columns={serviceColumns}
            extraActions={
              <button
                type="button"
                onClick={() => {
                  void navigate('/client/services');
                }}
                className={headerButtonClass.secondary}
              >
                <ExternalLink size={13} className="text-blue-600" />
                <span>Edit Services in Catalog</span>
              </button>
            }
            onRowClick={(svc) => setViewingService(svc)}
            activeId={viewingService?.id ?? null}
            nameOf={(s) => s.name}
            emptyTitle="No services are configured for this facility"
            emptyHint='Add diagnostic tests from "Edit Services in Catalog".'
            enableDesktopCardView
            desktopViewModePlacement="header"
            renderMobileCard={(s, h) => (
              <RecordCard
                key={s.id}
                testId={`lab-profile-service-card-${s.id}`}
                icon={TestTube2}
                name={s.name}
                code={s.service_code}
                codeLabel="service code"
                badge={<StatusDot active={s.status === 'ACTIVE'} />}
                details={[
                  { label: 'Category', value: filled(s.category) ?? 'Uncategorized' },
                  { label: 'Sample type', value: filled(s.sample_type) ?? 'Not specified' },
                  { label: 'Price', value: formatRupees(servicePriceOf(s)) },
                  { label: 'Added', value: tenure(s.created_at, 'New service') },
                ]}
                footer={`${s.updated_at && s.updated_at !== s.created_at ? 'Updated' : 'Added'} ${timeAgo(s.updated_at ?? s.created_at)}`}
                actions={
                  h.onView && (
                    <RecordAction icon={Eye} label={`View ${s.name}`} onClick={h.onView} />
                  )
                }
                onOpen={h.onView}
              />
            )}
          />
        </div>
      )}

      {/* ── TAB 3: Operating Schedule ── */}
      {activeTab === 'schedule' && (
        <InfoCard
          icon={Clock}
          title="Facility Operating Hours & Availability"
          description="Weekly schedule when the facility is open for sample collection, report generation, and inquiries."
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex items-start gap-3 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
                <Clock size={18} className="mt-0.5 shrink-0 text-blue-600" />
                <div>
                  <div className="text-xs font-bold text-slate-800">Standard Daily Timings</div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-900">
                    {operatingHours}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Patients can walk in or schedule home collection during these active operational
                    hours.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-blue-600" />
                <div>
                  <div className="text-xs font-bold text-slate-800">Directory Schedule Note</div>
                  <div className="mt-0.5 text-xs font-semibold text-blue-700">
                    Verified Operational Slot
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    These hours are communicated on patient prescription slips and doctor
                    recommendation views.
                  </div>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/90 text-xs">
              {DAYS_OF_WEEK.map((day) => (
                <div key={day} className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-semibold text-slate-800">{day}</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <CheckCircle2 size={12} className="text-emerald-600" />
                    <span>{operatingHours}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </InfoCard>
      )}

      {/* ── TAB 4: Location & Coordinates ── */}
      {activeTab === 'location' && (
        <InfoCard
          icon={MapPin}
          title="Physical Center Location & Navigation"
          description="Full address details and external navigation links for physical patient visits."
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="space-y-2 rounded-lg border border-slate-200/70 bg-slate-50 p-3 text-xs">
                <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Registered Address
                </div>
                <div className="leading-relaxed font-medium text-slate-800">
                  {fullStreetAddress || 'No street address provided.'}
                </div>
                <div className="text-slate-600">
                  {[profile?.city, profile?.state, profile?.pincode].filter(Boolean).join(', ') ||
                    '—'}
                </div>
              </div>

              {profile?.map_link ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                  <div className="text-xs">
                    <span className="block font-bold text-slate-900">
                      Verified Google Maps Coordinates
                    </span>
                    <span className="text-[11px] text-blue-700">Direct directions link active</span>
                  </div>
                  <a
                    href={profile.map_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700"
                  >
                    <span>Open Maps</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  No Google Maps coordinates registered. Add a link in the Edit Profile drawer.
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-slate-200/70 bg-slate-50 p-4 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Compass size={20} />
              </span>
              <div className="text-xs font-bold text-slate-800">Quick Navigation Tips</div>
              <p className="max-w-xs text-[11px] leading-normal text-slate-500">
                Ensuring an accurate Google Maps link allows doctor prescriptions and patient
                booking confirmations to include one-click directions.
              </p>
              <button
                type="button"
                onClick={openEditModal}
                className="mt-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
              >
                <Edit3 size={12} />
                <span>Update Address</span>
              </button>
            </div>
          </div>
        </InfoCard>
      )}

      {/* ── Edit Laboratory Profile drawer (Web App form-drawer pattern) ── */}
      <Modal
        open={isEditModalOpen}
        onClose={() => {
          if (!saving) setIsEditModalOpen(false);
        }}
        variant="drawer"
        size="lg"
        className="ui-form-drawer"
        title={
          <FormDrawerTitle
            icon={<FlaskConical size={19} />}
            title="Edit Laboratory Profile"
            subtitle="Update facility operational details, contact channels, operating schedule, and location."
          />
        }
      >
        <form
          noValidate
          onSubmit={(e) => {
            void handleSave(e);
          }}
          className="ui-modal-form"
        >
          <div className="ui-modal-body">
            <FormDrawerSection
              icon={<FlaskConical size={13} />}
              title="General & Communication"
              extra={
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Facility identity & contact channels
                </span>
              }
            >
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Laboratory Name"
                  htmlFor="labNameInput"
                  icon={<Building2 size={15} />}
                  required
                  full
                  hint="2–150 characters: letters, numbers, spaces and . , ' & -"
                  error={fieldErrors.name}
                >
                  <input
                    {...inputProps('name')}
                    type="text"
                    required
                    aria-required="true"
                    autoComplete="organization"
                    placeholder="e.g. City Central Lab"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Contact Phone"
                  htmlFor="labPhoneInput"
                  icon={<Phone size={15} />}
                  hint="7–15 digits; an optional leading +"
                  error={fieldErrors.phone}
                >
                  <input
                    {...inputProps('phone')}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="e.g. +91 98765 43210"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Official Email"
                  htmlFor="labEmailInput"
                  icon={<Mail size={15} />}
                  error={fieldErrors.email}
                >
                  <input
                    {...inputProps('email')}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    onKeyDown={preventEmailSpaceKeyDown}
                    onPaste={(e) => handleEmailPaste(e, (cleaned) => changeField('email', cleaned))}
                    placeholder="e.g. lab@example.com"
                  />
                </FormDrawerField>
              </div>
            </FormDrawerSection>

            <FormDrawerSection
              icon={<Clock size={13} />}
              title="Operating Hours & Timing"
              extra={
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Operating schedule & clinical shifts
                </span>
              }
            >
              <div className="ui-form-grid">
                <FormDrawerField
                  label="Opening Time"
                  htmlFor="labStartTimeInput"
                  icon={<Clock size={15} />}
                  hint="Earliest sample drop-off or walk-in hour"
                  error={fieldErrors.startTime}
                >
                  <input {...inputProps('startTime')} type="time" />
                </FormDrawerField>

                <FormDrawerField
                  label="Closing Time"
                  htmlFor="labEndTimeInput"
                  icon={<Clock size={15} />}
                  hint="Later than the opening time"
                  error={fieldErrors.endTime}
                >
                  <input {...inputProps('endTime')} type="time" />
                </FormDrawerField>
              </div>

              {/* Public Referral Visibility Toggle */}
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
                <div>
                  <span className="block text-xs font-semibold text-slate-800">
                    Public Referral Directory Visibility
                  </span>
                  <span className="text-[11px] leading-tight text-slate-500">
                    Display contact details on doctor referral sheets and patient receipts
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setContactVisibility(!contactVisibility)}
                  className={cx(
                    'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                    contactVisibility ? 'bg-blue-600' : 'bg-slate-300',
                  )}
                  role="switch"
                  aria-checked={contactVisibility}
                  aria-label="Public Referral Directory Visibility"
                >
                  <span
                    className={cx(
                      'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out',
                      contactVisibility ? 'translate-x-4' : 'translate-x-0',
                    )}
                  />
                </button>
              </div>
            </FormDrawerSection>

            <FormDrawerSection
              icon={<MapPin size={13} />}
              title="Location & Physical Address"
              extra={
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Facility address & navigation link
                </span>
              }
            >
              <div className="ui-form-grid is-3">
                <FormDrawerField
                  label="Address Line 1"
                  htmlFor="labAddress1Input"
                  full
                  hint="Letters, numbers, spaces and , . / # & -"
                  error={fieldErrors.addressLine1}
                >
                  <input
                    {...inputProps('addressLine1')}
                    type="text"
                    autoComplete="address-line1"
                    placeholder="Building / Street address"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Address Line 2 (Optional)"
                  htmlFor="labAddress2Input"
                  full
                  error={fieldErrors.addressLine2}
                >
                  <input
                    {...inputProps('addressLine2')}
                    type="text"
                    autoComplete="address-line2"
                    placeholder="Landmark / Area"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="City"
                  htmlFor="labCityInput"
                  hint="Letters, spaces and hyphens"
                  error={fieldErrors.city}
                >
                  <input
                    {...inputProps('city')}
                    type="text"
                    autoComplete="address-level2"
                    placeholder="e.g. Chennai"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="State"
                  htmlFor="labStateInput"
                  hint="Letters, spaces and hyphens"
                  error={fieldErrors.state}
                >
                  <input
                    {...inputProps('state')}
                    type="text"
                    autoComplete="address-level1"
                    placeholder="e.g. Tamil Nadu"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Pincode"
                  htmlFor="labPincodeInput"
                  hint="5–10 digits"
                  error={fieldErrors.pincode}
                >
                  <input
                    {...inputProps('pincode')}
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    placeholder="e.g. 600001"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Google Maps Link"
                  htmlFor="labMapLinkInput"
                  icon={<MapPin size={15} />}
                  hint="A Google Maps link, e.g. https://maps.app.goo.gl/… — shown on patient referral slips"
                  full
                  error={fieldErrors.mapLink}
                >
                  <input
                    {...inputProps('mapLink')}
                    type="url"
                    inputMode="url"
                    placeholder="https://maps.google.com/?q=..."
                  />
                </FormDrawerField>
              </div>
            </FormDrawerSection>
          </div>

          <div className="ui-modal-foot">
            <span className="ui-form-foot-note">Fields marked * are required.</span>
            <div className="ui-form-foot-actions">
              <button
                type="button"
                className="ui-btn"
                onClick={() => setIsEditModalOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>Saving Changes…</span>
                  </>
                ) : (
                  <>
                    <Check size={14} aria-hidden="true" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* ── View Service Details drawer (the Web App's view drawer) ── */}
      {viewingService &&
        createPortal(
          <ProfileDrawer
            open
            onClose={() => setViewingService(null)}
            label="Service details"
            profile={{
              name: viewingService.name,
              sub: filled(viewingService.service_code) ?? 'Lab catalog service',
              status: activeStatus(viewingService.status === 'ACTIVE'),
            }}
            footer={
              <>
                <button
                  type="button"
                  className="ui-btn ui-btn-neutral"
                  onClick={() => setViewingService(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary"
                  onClick={() => {
                    setViewingService(null);
                    void navigate('/client/services');
                  }}
                >
                  Manage in Services & Tests
                </button>
              </>
            }
          >
            <ProfileSection
              title="Service details"
              rows={[
                {
                  label: 'Standard rate',
                  mark: '₹',
                  value: formatRupees(servicePriceOf(viewingService)),
                },
                {
                  label: 'Category',
                  value: filled(viewingService.category),
                  empty: 'Uncategorized',
                },
                {
                  label: 'Sample specimen',
                  value: filled(viewingService.sample_type),
                  empty: 'Not specified',
                },
                {
                  label: 'Catalog ID',
                  mark: 'ID',
                  value: <CopyableCode code={viewingService.id} label="catalog ID" />,
                },
                {
                  label: 'Description',
                  empty: 'No description added',
                  value: filled(viewingService.description) && (
                    <span className="profile-row-note">{viewingService.description}</span>
                  ),
                },
              ]}
            />
            <ProfileSection
              title="Status & changes"
              rows={[
                {
                  label: 'Status',
                  value: <StatusDot active={viewingService.status === 'ACTIVE'} />,
                },
                {
                  label: 'Added on',
                  value: viewingService.created_at && formatDate(viewingService.created_at),
                  sub: viewingService.created_at && timeAgo(viewingService.created_at),
                },
              ]}
            />
          </ProfileDrawer>,
          document.body,
        )}
    </div>
  );
}
