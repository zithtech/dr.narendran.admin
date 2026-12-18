import { App } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowUpDown,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  IndianRupee,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  TestTube2,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  validateLabAddressLine,
  validateLabCity,
  validateLabEmail,
  validateLabName,
  validateLabPhone,
  validateLabPincode,
  validateLabState,
} from '../../components/LabModal';
import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../components/ui/FormDrawerParts';
import { Modal } from '../../components/ui/Modal';
import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Badge, cx } from '../../components/ui/primitives';
import api from '../../utils/api';
import {
  handleEmailPaste,
  preventEmailSpaceKeyDown,
  stripEmailSpaces,
} from '../../utils/emailInput';
import { getErrorMessage } from '../../utils/errors';
import { getUploadSizeError } from '../../utils/uploadLimits';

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
}

type ServiceSort = 'name' | 'price-desc' | 'price-asc' | 'newest';
const SERVICE_PAGE_SIZE = 10;

const servicePriceOf = (s: LabServiceItem) => {
  const n = Number(s.price);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const formatRupee = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatServicePrice = (s: LabServiceItem) => formatRupee(servicePriceOf(s));

/** Test tube tile in front of a service name. */
function ServiceIcon() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-gradient-to-br from-blue-50 to-white text-blue-600">
      <TestTube2 size={14} aria-hidden="true" />
    </span>
  );
}

/** Active / Inactive status with a dot. */
function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        active
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-100 text-slate-600',
      )}
    >
      <span
        aria-hidden="true"
        className={cx('h-1.5 w-1.5 rounded-full', active ? 'bg-emerald-500' : 'bg-slate-400')}
      />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function LabProfilePage() {
  const { message } = App.useApp();
  const navigate = useNavigate();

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
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceStatusFilter, setServiceStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>(
    'ALL',
  );
  const [serviceCategoryFilter, setServiceCategoryFilter] = useState('');
  const [serviceSort, setServiceSort] = useState<ServiceSort>('name');
  const [servicePage, setServicePage] = useState(1);
  const [viewingService, setViewingService] = useState<LabServiceItem | null>(null);

  // Edit Drawer State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form Fields for Edit Drawer
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [contactVisibility, setContactVisibility] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fetchProfile = useCallback(async () => {
    try {
      setLoading(true);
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
      setServicesLoaded(true);
    } catch {
      setServices([]);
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
    setName(profile.name ?? '');
    setPhone(profile.phone ?? '');
    setEmail(profile.email ?? '');
    setAddressLine1(profile.address_line_1 ?? '');
    setAddressLine2(profile.address_line_2 ?? '');
    setCity(profile.city ?? '');
    setState(profile.state ?? '');
    setPincode(profile.pincode ?? '');
    setStartTime(profile.start_time ?? '');
    setEndTime(profile.end_time ?? '');
    setMapLink(profile.map_link ?? '');
    setContactVisibility(
      profile.contact_visibility !== undefined ? Boolean(profile.contact_visibility) : true,
    );
    setFieldErrors({});
    setIsEditModalOpen(true);
  };

  const validateAllFields = (): boolean => {
    const errors: Record<string, string> = {};

    const nameErr = validateLabName(name);
    if (nameErr) errors.name = nameErr;

    const phoneErr = validateLabPhone(phone);
    if (phoneErr) errors.phone = phoneErr;

    const emailErr = validateLabEmail(email);
    if (emailErr) errors.email = emailErr;

    const addr1Err = validateLabAddressLine(addressLine1, 'Address Line 1');
    if (addr1Err) errors.addressLine1 = addr1Err;

    const addr2Err = validateLabAddressLine(addressLine2, 'Address Line 2');
    if (addr2Err) errors.addressLine2 = addr2Err;

    const cityErr = validateLabCity(city);
    if (cityErr) errors.city = cityErr;

    const stateErr = validateLabState(state);
    if (stateErr) errors.state = stateErr;

    const pinErr = validateLabPincode(pincode);
    if (pinErr) errors.pincode = pinErr;

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateAllFields()) {
      const firstError = Object.values(fieldErrors)[0] ?? 'Please correct errors in the form.';
      void message.error(firstError);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        address_line_1: addressLine1.trim() || null,
        address_line_2: addressLine2.trim() || null,
        city: city.trim() || null,
        state: state.trim() || null,
        pincode: pincode.trim() || null,
        start_time: startTime.trim() || null,
        end_time: endTime.trim() || null,
        map_link: mapLink.trim() || null,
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

      void message.success('Laboratory profile updated successfully!');
      setIsEditModalOpen(false);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to update laboratory profile.'));
    } finally {
      setSaving(false);
    }
  };

  // Filtered and sorted services for the Services & Catalog tab
  const filteredServices = useMemo(() => {
    const term = serviceSearch.trim().toLowerCase();
    const list = services.filter((s) => {
      const matchesSearch =
        !term ||
        s.name.toLowerCase().includes(term) ||
        Boolean(s.service_code?.toLowerCase().includes(term)) ||
        Boolean(s.category?.toLowerCase().includes(term));
      const matchesStatus = serviceStatusFilter === 'ALL' || s.status === serviceStatusFilter;
      const matchesCategory =
        !serviceCategoryFilter || (s.category ?? 'Uncategorized') === serviceCategoryFilter;
      return matchesSearch && matchesStatus && matchesCategory;
    });
    const byName = (x: LabServiceItem, y: LabServiceItem) => x.name.localeCompare(y.name);
    return [...list].sort((x, y) => {
      if (serviceSort === 'price-desc')
        return servicePriceOf(y) - servicePriceOf(x) || byName(x, y);
      if (serviceSort === 'price-asc') return servicePriceOf(x) - servicePriceOf(y) || byName(x, y);
      if (serviceSort === 'newest')
        return (y.created_at ?? '').localeCompare(x.created_at ?? '') || byName(x, y);
      return byName(x, y);
    });
  }, [services, serviceSearch, serviceStatusFilter, serviceCategoryFilter, serviceSort]);

  const serviceCategories = useMemo(
    () =>
      Array.from(new Set(services.map((s) => s.category ?? 'Uncategorized'))).sort((x, y) =>
        x.localeCompare(y),
      ),
    [services],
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

  const statusCount = (st: 'ALL' | 'ACTIVE' | 'INACTIVE') =>
    st === 'ALL' ? services.length : services.filter((s) => s.status === st).length;

  const hasServiceFilters =
    Boolean(serviceSearch) || serviceStatusFilter !== 'ALL' || Boolean(serviceCategoryFilter);
  const resetServiceFilters = () => {
    setServiceSearch('');
    setServiceStatusFilter('ALL');
    setServiceCategoryFilter('');
    setServicePage(1);
  };
  const servicePageCount = Math.max(1, Math.ceil(filteredServices.length / SERVICE_PAGE_SIZE));
  const currentServicePage = Math.min(servicePage, servicePageCount);
  const pagedServices = filteredServices.slice(
    (currentServicePage - 1) * SERVICE_PAGE_SIZE,
    currentServicePage * SERVICE_PAGE_SIZE,
  );
  const pricedServices = services.map(servicePriceOf).filter((v) => v > 0);
  const serviceSummary: {
    id: string;
    label: string;
    value: string | number;
    note: string;
    icon: LucideIcon;
    tone: string;
  }[] = [
    {
      id: 'total',
      label: 'Listed tests',
      value: services.length,
      note: 'In your catalog',
      icon: FlaskConical,
      tone: 'border-blue-100 bg-blue-50 text-blue-700',
    },
    {
      id: 'active',
      label: 'Active',
      value: statusCount('ACTIVE'),
      note: 'Open to doctor referrals',
      icon: Check,
      tone: 'border-emerald-100 bg-emerald-50 text-emerald-700',
    },
    {
      id: 'categories',
      label: 'Categories',
      value: new Set(services.map((s) => s.category).filter(Boolean)).size,
      note: 'Distinct test groups',
      icon: Tag,
      tone: 'border-violet-100 bg-violet-50 text-violet-700',
    },
    {
      id: 'price',
      label: 'Average price',
      value: pricedServices.length
        ? formatRupee(pricedServices.reduce((x, y) => x + y, 0) / pricedServices.length)
        : '—',
      note: pricedServices.length ? 'Of priced tests' : 'No prices set yet',
      icon: IndianRupee,
      tone: 'border-amber-100 bg-amber-50 text-amber-700',
    },
  ];

  return (
    <div className="ui-page ui-theme-teal w-full space-y-3 pb-12">
      <PageHeader
        icon={Building2}
        title={profile?.name ?? 'Laboratory Profile'}
        subtitle="Diagnostic facility operational profile, contact credentials, operating schedule, and laboratory services."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                void fetchProfile();
                if (activeTab === 'services') {
                  void fetchServices();
                }
              }}
              disabled={loading}
              aria-label="Refresh"
              title="Refresh profile details"
              className={headerButtonClass.icon}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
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
        <InfoCard
          icon={FlaskConical}
          title="Listed Laboratory Services & Diagnostic Tests"
          description="Diagnostic menu offered by this center for doctor referrals and patient sample collections."
          action={
            <button
              type="button"
              onClick={() => {
                void navigate('/client/services');
              }}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 sm:self-auto"
            >
              <span>Edit Services in Catalog</span>
              <ExternalLink size={11} />
            </button>
          }
        >
          <div className="space-y-3">
            {/* Summary tiles */}
            <ul
              aria-label="Catalog summary"
              className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 lg:grid-cols-4"
            >
              {serviceSummary.map(({ id, label, value, note, icon: Icon, tone }) => (
                <li
                  key={id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/80 px-3.5 py-3 shadow-2xs"
                >
                  <span
                    className={cx(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                      tone,
                    )}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-medium text-slate-500">
                      {label}
                    </span>
                    <span className="block text-lg leading-6 font-bold text-slate-900 tabular-nums">
                      {servicesLoaded ? value : '…'}
                    </span>
                    <span className="block truncate text-[10.5px] text-slate-400">{note}</span>
                  </span>
                </li>
              ))}
            </ul>

            {/* Toolbar: status segments, search, category, sort */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5">
              <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center">
                <div
                  role="tablist"
                  aria-label="Service status"
                  className="ui-scroll-x flex shrink-0 gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs"
                >
                  {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => {
                    const on = serviceStatusFilter === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => {
                          setServiceStatusFilter(st);
                          setServicePage(1);
                        }}
                        className={cx(
                          'inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors',
                          on
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )}
                      >
                        {st === 'ALL' ? 'All' : st === 'ACTIVE' ? 'Active' : 'Inactive'}
                        <span
                          className={cx(
                            'rounded-full px-1.5 text-[10px] tabular-nums',
                            on ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500',
                          )}
                        >
                          {servicesLoaded ? statusCount(st) : '…'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <label className="relative block min-w-0 flex-1">
                  <span className="sr-only">Search services</span>
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => {
                      setServiceSearch(e.target.value);
                      setServicePage(1);
                    }}
                    placeholder="Search tests by name, code or category…"
                    className="h-8.5 w-full rounded-lg border border-slate-200 bg-white pr-8 pl-8.5 text-xs text-slate-800 shadow-2xs transition-all placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                  {serviceSearch && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setServiceSearch('')}
                      className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X size={12} />
                    </button>
                  )}
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative">
                    <span className="sr-only">Category</span>
                    <select
                      value={serviceCategoryFilter}
                      onChange={(e) => {
                        setServiceCategoryFilter(e.target.value);
                        setServicePage(1);
                      }}
                      className={cx(
                        'h-8.5 cursor-pointer appearance-none rounded-lg border pr-7 pl-3 text-xs font-medium shadow-2xs focus:ring-2 focus:ring-blue-100 focus:outline-none',
                        serviceCategoryFilter
                          ? 'border-blue-300 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700',
                      )}
                    >
                      <option value="">All categories</option>
                      {serviceCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={13}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-slate-400"
                    />
                  </label>
                  <label className="relative">
                    <span className="sr-only">Sort by</span>
                    <ArrowUpDown
                      size={13}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
                    />
                    <select
                      value={serviceSort}
                      onChange={(e) => setServiceSort(e.target.value as ServiceSort)}
                      className="h-8.5 cursor-pointer appearance-none rounded-lg border border-slate-200 bg-white pr-7 pl-7.5 text-xs font-medium text-slate-700 shadow-2xs focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    >
                      <option value="name">Name A–Z</option>
                      <option value="price-desc">Price: high to low</option>
                      <option value="price-asc">Price: low to high</option>
                      <option value="newest">Newest first</option>
                    </select>
                    <ChevronDown
                      size={13}
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-slate-400"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                <span aria-live="polite">
                  Showing{' '}
                  <strong className="font-semibold text-slate-800 tabular-nums">
                    {filteredServices.length}
                  </strong>{' '}
                  of <span className="tabular-nums">{services.length}</span> services
                </span>
                {serviceCategoryFilter && (
                  <button
                    type="button"
                    onClick={() => setServiceCategoryFilter('')}
                    aria-label={`Remove category filter ${serviceCategoryFilter}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700 hover:bg-blue-100"
                  >
                    {serviceCategoryFilter} <X size={10} />
                  </button>
                )}
                {hasServiceFilters && (
                  <button
                    type="button"
                    onClick={resetServiceFilters}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <RotateCcw size={11} /> Reset filters
                  </button>
                )}
              </div>
            </div>

            {/* Table (cards on phones) */}
            <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs">
              {servicesLoading ? (
                <div className="space-y-2 p-3" aria-busy="true" aria-label="Loading services">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : filteredServices.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                    <TestTube2 size={20} />
                  </span>
                  <span className="text-sm font-semibold text-slate-800">No services found</span>
                  <p className="max-w-xs text-[11.5px] text-slate-500">
                    {hasServiceFilters
                      ? 'No diagnostic tests match these filters.'
                      : 'No services are currently configured for this facility.'}
                  </p>
                  {hasServiceFilters && (
                    <button
                      type="button"
                      onClick={resetServiceFilters}
                      className="mt-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
                    >
                      <RotateCcw size={12} /> Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <ul className="m-0 list-none divide-y divide-slate-100 p-0 md:hidden">
                    {pagedServices.map((svc) => (
                      <li key={svc.id}>
                        <button
                          type="button"
                          onClick={() => setViewingService(svc)}
                          className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-50"
                        >
                          <ServiceIcon />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-slate-900">
                              {svc.name}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500">
                              {svc.category ?? 'Uncategorized'} · {formatServicePrice(svc)}
                            </span>
                          </span>
                          <StatusPill active={svc.status === 'ACTIVE'} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs" aria-label="Listed services">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
                          <th scope="col" className="px-4 py-2.5">
                            Service / Test
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Category
                          </th>
                          <th scope="col" className="hidden px-4 py-2.5 lg:table-cell">
                            Sample
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right">
                            Price
                          </th>
                          <th scope="col" className="px-4 py-2.5">
                            Status
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedServices.map((svc) => (
                          <tr
                            key={svc.id}
                            onClick={() => setViewingService(svc)}
                            className="group cursor-pointer transition-colors hover:bg-blue-50/40"
                          >
                            <td className="px-4 py-2.5">
                              <span className="flex min-w-0 items-center gap-2.5">
                                <ServiceIcon />
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold text-slate-900">
                                    {svc.name}
                                  </span>
                                  <span className="block font-mono text-[10.5px] text-slate-400">
                                    {svc.service_code ?? 'No code'}
                                  </span>
                                </span>
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              {svc.category ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-blue-100 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                  <Tag size={10} />
                                  <span>{svc.category}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">Uncategorized</span>
                              )}
                            </td>
                            <td className="hidden px-4 py-2.5 text-slate-600 lg:table-cell">
                              {svc.sample_type ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <TestTube2 size={12} className="text-slate-400" />
                                  {svc.sample_type}
                                </span>
                              ) : (
                                <span className="text-slate-400">Not specified</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                              {formatServicePrice(svc)}
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusPill active={svc.status === 'ACTIVE'} />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingService(svc);
                                }}
                                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-transparent px-2 text-[11px] font-semibold text-slate-500 transition-colors group-hover:border-slate-200 group-hover:bg-white hover:text-blue-700"
                                aria-label={`View details of ${svc.name}`}
                              >
                                <Eye size={13} />
                                <span className="hidden xl:inline">View</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <nav
                    aria-label="Service pages"
                    className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] text-slate-500"
                  >
                    <span className="tabular-nums">
                      {(currentServicePage - 1) * SERVICE_PAGE_SIZE + 1}–
                      {Math.min(currentServicePage * SERVICE_PAGE_SIZE, filteredServices.length)} of{' '}
                      {filteredServices.length}
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Previous page"
                        disabled={currentServicePage <= 1}
                        onClick={() => setServicePage(currentServicePage - 1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <span className="px-1.5 font-medium text-slate-700 tabular-nums">
                        {currentServicePage} / {servicePageCount}
                      </span>
                      <button
                        type="button"
                        aria-label="Next page"
                        disabled={currentServicePage >= servicePageCount}
                        onClick={() => setServicePage(currentServicePage + 1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </span>
                  </nav>
                </>
              )}
            </div>
          </div>
        </InfoCard>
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
                  error={fieldErrors.name}
                >
                  <input
                    id="labNameInput"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (fieldErrors.name) {
                        setFieldErrors((prev) => ({ ...prev, name: '' }));
                      }
                    }}
                    placeholder="e.g. City Central Lab"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Contact Phone"
                  htmlFor="labPhoneInput"
                  icon={<Phone size={15} />}
                  error={fieldErrors.phone}
                >
                  <input
                    id="labPhoneInput"
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (fieldErrors.phone) {
                        setFieldErrors((prev) => ({ ...prev, phone: '' }));
                      }
                    }}
                    placeholder="e.g. +91 98765 43210"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Official Email"
                  htmlFor="labEmailInput"
                  icon={<Mail size={15} />}
                  error={fieldErrors.email}
                >
                  <input
                    id="labEmailInput"
                    type="email"
                    value={email}
                    onKeyDown={preventEmailSpaceKeyDown}
                    onPaste={(e) =>
                      handleEmailPaste(e, (cleaned) => {
                        setEmail(cleaned);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: '' }));
                        }
                      })
                    }
                    onChange={(e) => {
                      setEmail(stripEmailSpaces(e.target.value));
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: '' }));
                      }
                    }}
                    placeholder="e.g. lab@example.com"
                    className="ui-input"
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
                >
                  <input
                    id="labStartTimeInput"
                    type="text"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    placeholder="e.g. 07:30 AM"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Closing Time"
                  htmlFor="labEndTimeInput"
                  icon={<Clock size={15} />}
                  hint="Center closure and last sample acceptance"
                >
                  <input
                    id="labEndTimeInput"
                    type="text"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    placeholder="e.g. 09:30 PM"
                    className="ui-input"
                  />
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
                  error={fieldErrors.addressLine1}
                >
                  <input
                    id="labAddress1Input"
                    type="text"
                    value={addressLine1}
                    onChange={(e) => {
                      setAddressLine1(e.target.value);
                      if (fieldErrors.addressLine1) {
                        setFieldErrors((prev) => ({ ...prev, addressLine1: '' }));
                      }
                    }}
                    placeholder="Building / Street address"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Address Line 2 (Optional)"
                  htmlFor="labAddress2Input"
                  full
                  error={fieldErrors.addressLine2}
                >
                  <input
                    id="labAddress2Input"
                    type="text"
                    value={addressLine2}
                    onChange={(e) => {
                      setAddressLine2(e.target.value);
                      if (fieldErrors.addressLine2) {
                        setFieldErrors((prev) => ({ ...prev, addressLine2: '' }));
                      }
                    }}
                    placeholder="Landmark / Area"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField label="City" htmlFor="labCityInput" error={fieldErrors.city}>
                  <input
                    id="labCityInput"
                    type="text"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      if (fieldErrors.city) {
                        setFieldErrors((prev) => ({ ...prev, city: '' }));
                      }
                    }}
                    placeholder="e.g. Chennai"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField label="State" htmlFor="labStateInput" error={fieldErrors.state}>
                  <input
                    id="labStateInput"
                    type="text"
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      if (fieldErrors.state) {
                        setFieldErrors((prev) => ({ ...prev, state: '' }));
                      }
                    }}
                    placeholder="e.g. Tamil Nadu"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Pincode"
                  htmlFor="labPincodeInput"
                  error={fieldErrors.pincode}
                >
                  <input
                    id="labPincodeInput"
                    type="text"
                    value={pincode}
                    onChange={(e) => {
                      setPincode(e.target.value);
                      if (fieldErrors.pincode) {
                        setFieldErrors((prev) => ({ ...prev, pincode: '' }));
                      }
                    }}
                    placeholder="e.g. 600001"
                    className="ui-input"
                  />
                </FormDrawerField>

                <FormDrawerField
                  label="Google Maps Link"
                  htmlFor="labMapLinkInput"
                  icon={<MapPin size={15} />}
                  hint="Direct navigation URL embedded in patient digital referral slips"
                  full
                >
                  <input
                    id="labMapLinkInput"
                    type="url"
                    value={mapLink}
                    onChange={(e) => setMapLink(e.target.value)}
                    placeholder="https://maps.google.com/?q=..."
                    className="ui-input"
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

      {/* ── View Service Details drawer ── */}
      <Modal
        variant="drawer"
        size="xl"
        open={Boolean(viewingService)}
        onClose={() => setViewingService(null)}
        className="ui-form-drawer"
        title={
          <FormDrawerTitle
            icon={<FlaskConical size={19} />}
            title={viewingService?.name ?? 'Service Details'}
            subtitle="Facility diagnostic catalog item"
          />
        }
      >
        {viewingService && (
          <div className="ui-modal-form">
            <div className="ui-modal-body text-xs">
              {/* Status & Price */}
              <div className="ui-form-card flex-row! items-center justify-between">
                <div>
                  <span className="block text-[11px] font-medium text-slate-500">
                    Standard Rate
                  </span>
                  <span className="flex items-center text-lg font-bold text-slate-900">
                    <IndianRupee size={15} className="mr-0.5 text-slate-500" />
                    {viewingService.price !== undefined && viewingService.price !== null
                      ? Number(viewingService.price).toFixed(2)
                      : '0.00'}
                  </span>
                </div>
                <Badge tone={viewingService.status === 'ACTIVE' ? 'green' : 'neutral'}>
                  <span
                    className={cx(
                      'mr-1 inline-block h-1.5 w-1.5 rounded-full',
                      viewingService.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400',
                    )}
                  />
                  <span>
                    {viewingService.status === 'ACTIVE' ? 'Active in Catalog' : 'Inactive'}
                  </span>
                </Badge>
              </div>

              <FormDrawerSection icon={<Tag size={13} />} title="Specifications">
                <div className="ui-form-grid">
                  <div>
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                      Service Code
                    </span>
                    <span className="font-mono font-semibold text-slate-800">
                      {viewingService.service_code ?? '—'}
                    </span>
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                      Category
                    </span>
                    <span className="font-medium text-slate-800">
                      {viewingService.category ?? 'General'}
                    </span>
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                      Sample Specimen
                    </span>
                    <span className="font-medium text-slate-800">
                      {viewingService.sample_type ?? '—'}
                    </span>
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                      Catalog ID
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {viewingService.id}
                    </span>
                  </div>
                </div>
              </FormDrawerSection>

              <FormDrawerSection
                icon={<TestTube2 size={13} />}
                title="Description & Clinical Notes"
              >
                <p className="leading-relaxed whitespace-pre-wrap text-slate-700">
                  {viewingService.description ?? (
                    <span className="text-slate-400 italic">
                      No description provided for this diagnostic service.
                    </span>
                  )}
                </p>
              </FormDrawerSection>

              {viewingService.created_at && (
                <div className="px-1 text-[11px] text-slate-400">
                  Added to catalog on{' '}
                  {new Date(viewingService.created_at).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </div>
              )}
            </div>

            <div className="ui-modal-foot">
              <span className="ui-form-foot-note" />
              <div className="ui-form-foot-actions">
                <button type="button" className="ui-btn" onClick={() => setViewingService(null)}>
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
                  <span>Manage in Services & Tests</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
