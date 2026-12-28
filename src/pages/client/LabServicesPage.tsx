import { App } from 'antd';
import {
  Activity,
  AlertCircle,
  Check,
  Eye,
  FileText,
  FlaskConical,
  IndianRupee,
  Loader2,
  Pencil,
  ShieldCheck,
  Tag,
  TestTube2,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  COMMON_SAMPLE_TYPES,
  COMMON_SERVICE_CATEGORIES,
  validateLabServiceName,
  validateServiceCode,
  validateServicePrice,
} from '../../components/LabServiceModal';
import { ChangeCell, lastChangeOf, NetworkNameCell } from '../../components/NetworkListParts';
import { RecordAction, RecordCard } from '../../components/RecordCard';
import { CopyableCode } from '../../components/ui/CopyableCode';
import { type Column, DataView, type Facet } from '../../components/ui/DataView';
import { addedFacet } from '../../components/ui/facets';
import { Modal } from '../../components/ui/Modal';
import { StatusDot } from '../../components/ui/primitives';
import { activeStatus, ProfileSection } from '../../components/ui/ProfileDrawer';
import SearchableSelect, {
  type SearchableSelectOption,
} from '../../components/ui/SearchableSelect';
import { StatStrip } from '../../components/ui/StatStrip';
import type { Resource } from '../../hooks/useResource';
import { filled, formatExportDate, tenure, timeAgo } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { labServiceFigures, labServiceStats } from '../operationsStats';

interface LabService {
  id: string;
  name: string;
  service_code?: string | null;
  category?: string | null;
  service_category?: string | null;
  sample_type?: string | null;
  description?: string | null;
  price?: number | string | null;
  service_price?: number | string | null;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at?: string;
}

type StatusTab = 'ALL' | 'ACTIVE' | 'INACTIVE';

const categoryOf = (s: LabService) => filled(s.category) ?? filled(s.service_category) ?? null;

const priceOf = (s: LabService) => {
  const num = Number(s.price ?? s.service_price);
  return isNaN(num) || num <= 0 ? 0 : num;
};

const formatPrice = (service: LabService) =>
  `₹${priceOf(service).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const FACETS: Facet<LabService>[] = [
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    quick: true,
    value: (s) => categoryOf(s) ?? 'Uncategorized',
  },
  {
    id: 'sample',
    label: 'Sample type',
    allLabel: 'All sample types',
    value: (s) => filled(s.sample_type) ?? 'Not specified',
  },
  addedFacet<LabService>(),
];

const COLUMN_GROUPS = [
  { id: 'details', label: 'Service details', description: 'What is tested and what it costs.' },
  { id: 'record', label: 'Status & changes', description: 'Whether it is active, and changes.' },
];

export default function LabServicesPage() {
  const { message } = App.useApp();
  const [services, setServices] = useState<LabService[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');

  // Modal / Drawer State for Add / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<LabService | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [serviceCode, setServiceCode] = useState('');
  const [serviceCategory, setServiceCategory] = useState('');
  const [sampleType, setSampleType] = useState('');
  const [serviceDesc, setServiceDesc] = useState('');
  const [servicePrice, setServicePrice] = useState<string>('0');
  const [serviceStatus, setServiceStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [customSampleMode, setCustomSampleMode] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const fetchServices = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get<LabService[]>('lab-portal/services');
      setServices(Array.isArray(res.data) ? res.data : []);
      setLoadError('');
      setSyncedAt(Date.now());
    } catch (err: unknown) {
      const text = getErrorMessage(err, 'Failed to load services.');
      setLoadError(text);
      void message.error(text);
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchServices();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchServices]);

  const openAddModal = () => {
    setEditingService(null);
    setServiceName('');
    setServiceCode('');
    setServiceCategory('');
    setSampleType('');
    setServiceDesc('');
    setServicePrice('0');
    setServiceStatus('ACTIVE');
    setCustomCategoryMode(false);
    setCustomSampleMode(false);
    setTouched({});
    setIsModalOpen(true);
  };

  const openEditModal = (service: LabService) => {
    setEditingService(service);
    setServiceName(service.name);
    setServiceCode(service.service_code ?? '');
    setServiceCategory(service.category ?? service.service_category ?? '');
    setSampleType(service.sample_type ?? '');
    setServiceDesc(service.description ?? '');
    const priceVal =
      service.price !== null && service.price !== undefined
        ? String(service.price)
        : service.service_price !== null && service.service_price !== undefined
          ? String(service.service_price)
          : '0';
    setServicePrice(priceVal);
    setServiceStatus(service.status || 'ACTIVE');
    setCustomCategoryMode(false);
    setCustomSampleMode(false);
    setTouched({});
    setIsModalOpen(true);
  };

  const categoryOptions = useMemo<SearchableSelectOption[]>(() => {
    const opts = [...COMMON_SERVICE_CATEGORIES];
    if (
      serviceCategory &&
      !opts.some((o) => o.value.toLowerCase() === serviceCategory.toLowerCase())
    ) {
      opts.unshift({
        value: serviceCategory,
        label: serviceCategory,
        sublabel: 'Custom category',
        badge: 'Custom',
      });
    }
    return opts;
  }, [serviceCategory]);

  const sampleTypeOptions = useMemo<SearchableSelectOption[]>(() => {
    const opts = [...COMMON_SAMPLE_TYPES];
    if (sampleType && !opts.some((o) => o.value.toLowerCase() === sampleType.toLowerCase())) {
      opts.unshift({
        value: sampleType,
        label: sampleType,
        sublabel: 'Custom specimen',
        badge: 'Custom',
      });
    }
    return opts;
  }, [sampleType]);

  const handleServiceNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sanitized = raw.replace(/[^a-zA-Z0-9\s.,/+\-&()'%]/g, '');
    setServiceName(sanitized);
    if (touched.name) {
      setTouched((prev) => ({ ...prev, name: true }));
    }
  };

  const handleServiceCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.toUpperCase();
    const sanitized = raw.replace(/[^A-Z0-9\-_/]/g, '');
    setServiceCode(sanitized);
    if (touched.service_code) {
      setTouched((prev) => ({ ...prev, service_code: true }));
    }
  };

  const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '' || /^\d*(\.\d{0,2})?$/.test(raw)) {
      setServicePrice(raw);
    }
    if (touched.price) {
      setTouched((prev) => ({ ...prev, price: true }));
    }
  };

  const nameError = touched.name ? validateLabServiceName(serviceName) : undefined;
  const serviceCodeError = touched.service_code ? validateServiceCode(serviceCode) : undefined;
  const priceError = touched.price ? validateServicePrice(servicePrice) : undefined;

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameErr = validateLabServiceName(serviceName);
    const codeErr = validateServiceCode(serviceCode);
    const prErr = validateServicePrice(servicePrice);

    if (nameErr || codeErr || prErr) {
      setTouched({ name: true, service_code: true, price: true });
      if (nameErr) void message.error(nameErr);
      else if (codeErr) void message.error(codeErr);
      else if (prErr) void message.error(prErr);
      return;
    }

    const parsedPrice = servicePrice === '' ? 0 : parseFloat(servicePrice);

    setSaving(true);
    try {
      const payload = {
        name: serviceName.trim(),
        service_code: serviceCode.trim().toUpperCase() || null,
        category: serviceCategory.trim() || null,
        service_category: serviceCategory.trim() || null,
        sample_type: sampleType.trim() || null,
        description: serviceDesc.trim() || null,
        price: isNaN(parsedPrice) ? 0 : parsedPrice,
        service_price: isNaN(parsedPrice) ? 0 : parsedPrice,
        status: serviceStatus,
      };

      if (editingService) {
        await api.put(`lab-portal/services/${editingService.id}`, payload);
        void message.success('Service updated successfully!');
      } else {
        await api.post('lab-portal/services', payload);
        void message.success('Service created successfully!');
      }

      setIsModalOpen(false);
      void fetchServices();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to save service.'));
    } finally {
      setSaving(false);
    }
  };

  const resource: Resource<LabService> = {
    items: services,
    loading,
    error: loadError,
    syncedAt,
    refresh: fetchServices,
  };

  const stats = useMemo(
    () =>
      labServiceStats(
        labServiceFigures(
          services.map((s) => ({ ...s, updated_at: s.updated_at ?? s.created_at })),
        ),
        new Date(syncedAt ?? 0),
      ),
    [services, syncedAt],
  );

  const activeCount = useMemo(
    () => services.filter((s) => s.status === 'ACTIVE').length,
    [services],
  );
  const inactiveCount = services.length - activeCount;

  const columns: Column<LabService>[] = [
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
        />
      ),
    },
    {
      id: 'service_category',
      header: 'Service Category',
      group: 'details',
      sort: (s) => (categoryOf(s) ?? '').toLowerCase(),
      exportValue: categoryOf,
      cell: (s) =>
        categoryOf(s) ? (
          <span className="font-medium text-slate-900">{categoryOf(s)}</span>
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
      id: 'service_price',
      header: 'Service Price',
      group: 'details',
      sort: priceOf,
      exportValue: priceOf,
      cell: (s) => (
        <span
          className={
            priceOf(s) > 0 ? 'font-semibold text-slate-900 tabular-nums' : 'ui-muted tabular-nums'
          }
        >
          {formatPrice(s)}
        </span>
      ),
    },
    {
      id: 'description',
      header: 'Description',
      group: 'details',
      hideBelow: 'xl',
      exportValue: (s) => s.description,
      // The full text is shown under the fields in the view drawer.
      viewAs: () => [],
      cell: (s) =>
        filled(s.description) ? (
          <span className="block max-w-xs truncate text-slate-600" title={s.description ?? ''}>
            {s.description}
          </span>
        ) : (
          <span className="ui-muted">None</span>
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
      hideBelow: '2xl',
      sort: (s) => -new Date(s.created_at).getTime(),
      exportValue: (s) => formatExportDate(s.created_at),
      cell: (s) => tenure(s.created_at, 'New service'),
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: 'xl',
      sort: (s) => new Date(lastChangeOf(s)).getTime(),
      exportValue: (s) => formatExportDate(lastChangeOf(s), true),
      cell: (s) => <ChangeCell record={s} noun="Service" />,
    },
  ];

  return (
    <>
      <DataView
        accent="teal"
        layout="workspace"
        prefsKey="lab-client-services"
        canCreate
        canUpdate
        canDelete
        columnGroups={COLUMN_GROUPS}
        title="Services & Tests"
        titleTag="Lab Catalog"
        subtitle="Diagnostic tests your facility offers, their rates, specimen requirements, and whether doctors can prescribe them."
        icon={FlaskConical}
        noun="service"
        nounPlural="services"
        resource={resource}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          loadError && !syncedAt ? null : (
            <StatStrip label="Lab service summary" items={stats} loading={!syncedAt} />
          )
        }
        tabs={[
          { id: 'ALL', label: 'All Services', count: services.length },
          { id: 'ACTIVE', label: 'Active', count: activeCount },
          { id: 'INACTIVE', label: 'Inactive', count: inactiveCount },
        ]}
        activeTab={statusTab}
        onTabChange={(id) => setStatusTab(id as StatusTab)}
        tabFilter={(s, tab) => s.status === tab}
        searchPlaceholder="Search test by name, code, category, sample…"
        searchFields={(s) => [
          s.name,
          s.service_code,
          s.category,
          s.service_category,
          s.sample_type,
          s.description,
        ]}
        facets={FACETS}
        dateOf={(s) => s.created_at}
        columns={columns}
        emptyTitle="No diagnostic tests or services listed yet"
        emptyHint='Click "Add New Investigation" above to add diagnostic tests offered by your facility.'
        createLabel="Add New Investigation"
        onCreate={openAddModal}
        onEdit={openEditModal}
        rowOpensView
        onDelete={async (s) => {
          await api.delete(`lab-portal/services/${s.id}`);
          // DataView shows this as the success toast.
          return { data: { message: `"${s.name}" removed from laboratory.` } };
        }}
        deleteWarning="This will disassociate the test from your facility."
        nameOf={(s) => s.name}
        viewProfile={(s) => ({
          name: s.name,
          sub: filled(s.service_code) ?? categoryOf(s) ?? 'Lab catalog service',
          status: activeStatus(s.status === 'ACTIVE'),
        })}
        viewExtra={(s) => (
          <ProfileSection
            title="Catalog record"
            rows={[
              {
                label: 'Description',
                empty: 'No description added',
                value: filled(s.description) && (
                  <span className="profile-row-note">{s.description}</span>
                ),
              },
              {
                label: 'Catalog ID',
                mark: 'ID',
                value: <CopyableCode code={s.id} label="catalog ID" />,
              },
            ]}
          />
        )}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(s, h) => (
          <RecordCard
            key={s.id}
            testId={`lab-service-card-${s.id}`}
            icon={TestTube2}
            name={s.name}
            code={s.service_code}
            codeLabel="service code"
            badge={<StatusDot active={s.status === 'ACTIVE'} />}
            details={[
              { label: 'Category', value: categoryOf(s) ?? 'Uncategorized' },
              { label: 'Sample type', value: filled(s.sample_type) ?? 'Not specified' },
              { label: 'Price', value: formatPrice(s) },
              { label: 'Added', value: tenure(s.created_at, 'New service') },
            ]}
            footer={`${lastChangeOf(s) === s.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(s))}`}
            actions={
              <>
                {h.onView && (
                  <RecordAction icon={Eye} label={`View ${s.name}`} onClick={h.onView} />
                )}
                {h.isUpdateAllowed && h.onEdit && (
                  <RecordAction icon={Pencil} label={`Edit ${s.name}`} onClick={h.onEdit} />
                )}
                {h.isDeleteAllowed && h.onDelete && (
                  <RecordAction icon={Trash2} label={`Delete ${s.name}`} onClick={h.onDelete} />
                )}
              </>
            }
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            onOpen={h.onView}
          />
        )}
      />

      {/* ── Add / Edit Diagnostic Service Drawer (same design as the Web App's LabServiceModal) ── */}
      <Modal
        open={isModalOpen}
        onClose={() => {
          if (!saving) setIsModalOpen(false);
        }}
        variant="drawer"
        size="md"
        className="service-drawer-modal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background:
                  'linear-gradient(135deg, var(--color-blue-50) 0%, var(--color-blue-100) 100%)',
                color: 'var(--color-blue-600)',
                border: '1px solid var(--color-blue-200)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 2px 6px color-mix(in srgb, var(--color-blue-600) 16%, transparent)',
              }}
            >
              <Activity size={19} style={{ display: 'block', margin: 'auto' }} />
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
                {editingService ? 'Edit Diagnostic Service' : 'Create Diagnostic Service'}
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
                {editingService
                  ? `Editing master catalog test: ${editingService.name}`
                  : 'Add a new laboratory test or clinical investigation to the master catalog'}
              </div>
            </div>
          </div>
        }
      >
        <form
          noValidate
          onSubmit={(e) => {
            void handleSaveService(e);
          }}
          className="ui-modal-form"
          style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
        >
          <style>{`
            .service-drawer-modal {
              width: min(680px, 100vw) !important;
              max-width: 680px !important;
              background: #ffffff;
              box-shadow: -12px 0 36px rgba(15, 23, 42, 0.14) !important;
            }
            .service-drawer-modal .ui-modal-head {
              padding: 18px 24px;
              background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
              border-bottom: 1px solid #f1f5f9;
            }
            .service-drawer-modal .ui-modal-body {
              padding: 20px 24px;
              background: #f8fafc;
              display: flex;
              flex-direction: column;
              gap: 16px;
              overflow-y: auto;
            }
            .service-section-card {
              background: #ffffff;
              border: 1px solid #e2e8f0;
              border-radius: 12px;
              padding: 18px 20px;
              box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
              display: flex;
              flex-direction: column;
              gap: 14px;
              transition: border-color 0.15s ease;
            }
            .service-section-card:hover {
              border-color: #cbd5e1;
            }
            .service-section-header {
              display: flex;
              align-items: center;
              gap: 8px;
              padding-bottom: 8px;
              border-bottom: 1px solid #f1f5f9;
            }
            .service-section-badge {
              width: 26px;
              height: 26px;
              border-radius: 7px;
              background: var(--color-blue-50);
              color: var(--color-blue-600);
              border: 1px solid var(--color-blue-100);
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
            }
            .service-section-badge svg {
              display: block;
              margin: auto;
            }
            .service-section-tag {
              font-size: 11px;
              font-weight: 700;
              letter-spacing: 0.06em;
              color: #475569;
              text-transform: uppercase;
            }
            .service-section-subtitle {
              font-size: 12px;
              color: #64748b;
              margin-left: auto;
            }
            .service-drawer-modal .ui-input,
            .service-drawer-modal .ui-textarea {
              border-radius: 8px;
              border: 1px solid #e2e8f0;
              font-size: 13px;
              padding: 8px 12px;
              transition: all 0.15s ease;
              background: #ffffff;
              color: #0f172a;
            }
            .service-drawer-modal .ui-input {
              height: 38px;
            }
            .service-drawer-modal .price-input-field {
              padding-left: 36px !important;
            }
            .service-drawer-modal .code-input-field {
              padding-right: 32px !important;
            }
            .service-drawer-modal .ui-input:focus,
            .service-drawer-modal .ui-textarea:focus {
              border-color: var(--color-blue-600) !important;
              box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-blue-600) 12%, transparent) !important;
              outline: none;
            }
            .service-drawer-modal .ui-input.has-error,
            .service-drawer-modal .ui-textarea.has-error {
              border-color: #ef4444 !important;
              box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.15) !important;
            }
            .service-status-btn {
              flex: 1;
              padding: 12px 14px;
              border-radius: 9px;
              cursor: pointer;
              text-align: left;
              display: flex;
              align-items: flex-start;
              gap: 10px;
              transition: all 0.15s ease;
              position: relative;
            }
            .service-status-btn.is-active {
              border: 1.5px solid var(--color-blue-600) !important;
              background: var(--color-blue-50) !important;
              box-shadow: 0 2px 6px color-mix(in srgb, var(--color-blue-600) 12%, transparent);
            }
            .service-status-btn:not(.is-active) {
              border: 1px solid #e2e8f0;
              background: #ffffff;
            }
            .service-status-btn:not(.is-active):hover {
              border-color: #cbd5e1;
              background: #fafafa;
            }
            .service-radio-circle {
              width: 16px;
              height: 16px;
              border-radius: 50%;
              border: 2px solid #cbd5e1;
              margin-top: 2px;
              display: flex;
              align-items: center;
              justify-content: center;
              flex-shrink: 0;
              transition: all 0.15s ease;
            }
            .service-status-btn.is-active .service-radio-circle {
              border-color: var(--color-blue-600);
              background: var(--color-blue-600);
            }
            .service-radio-inner {
              width: 6px;
              height: 6px;
              border-radius: 50%;
              background: #ffffff;
            }
            .service-drawer-modal .ui-modal-foot {
              padding: 14px 24px;
              background: #ffffff;
              border-top: 1px solid #f1f5f9;
              display: flex;
              align-items: center;
              justify-content: flex-end;
              gap: 10px;
            }
          `}</style>

          <div className="ui-modal-body">
            {/* Section 1: Service Specification */}
            <div className="service-section-card">
              <div className="service-section-header">
                <div className="service-section-badge">
                  <FlaskConical size={14} />
                </div>
                <span className="service-section-tag">Service Specification</span>
                <span className="service-section-subtitle hidden sm:inline">
                  Test name, clinical code & category
                </span>
              </div>

              <div className="space-y-3.5">
                {/* Field 1: Diagnostic Service / Test Name */}
                <div>
                  <label
                    htmlFor="serviceNameInput"
                    className="mb-1.5 block cursor-pointer text-xs font-semibold text-slate-800"
                  >
                    Diagnostic Service / Test Name{' '}
                    <span className="font-bold text-rose-500">*</span>
                  </label>
                  <input
                    id="serviceNameInput"
                    className={`ui-input w-full ${nameError ? 'has-error' : ''}`}
                    type="text"
                    value={serviceName}
                    onChange={handleServiceNameChange}
                    onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                    placeholder="e.g. Complete Blood Count (CBC), Lipid Profile, Thyroid Panel"
                  />
                  {nameError && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                      <AlertCircle size={13} className="shrink-0 text-rose-600" />
                      <span>{nameError}</span>
                    </div>
                  )}
                </div>

                {/* Grid: Service Code & Service Category */}
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* Field 2: Service Code */}
                  <div>
                    <label
                      htmlFor="serviceCodeInput"
                      className="mb-1.5 block cursor-pointer text-xs font-semibold text-slate-800"
                    >
                      Service Code
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="serviceCodeInput"
                        className={`ui-input code-input-field w-full font-mono tracking-wide uppercase ${
                          serviceCodeError ? 'has-error' : ''
                        }`}
                        style={{ paddingRight: '32px' }}
                        type="text"
                        value={serviceCode}
                        onChange={handleServiceCodeChange}
                        onBlur={() => setTouched((prev) => ({ ...prev, service_code: true }))}
                        placeholder="e.g. CBC-001, LFT-02"
                        maxLength={50}
                      />
                      <Tag
                        size={13}
                        className="pointer-events-none absolute top-1/2 right-3 z-10 -translate-y-1/2 text-slate-400"
                      />
                    </div>
                    {serviceCodeError && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                        <AlertCircle size={13} className="shrink-0 text-rose-600" />
                        <span>{serviceCodeError}</span>
                      </div>
                    )}
                    <span className="mt-1 block text-[11px] text-slate-400">
                      Alphanumeric identifier or billing test code
                    </span>
                  </div>

                  {/* Field 3: Service Category */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="client-service-cat-select"
                        className="block cursor-pointer text-xs font-semibold text-slate-800"
                      >
                        Service Category
                      </label>
                      <button
                        type="button"
                        onClick={() => setCustomCategoryMode((prev) => !prev)}
                        className="cursor-pointer text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {customCategoryMode ? 'Select from list' : '+ Custom Category'}
                      </button>
                    </div>
                    {customCategoryMode ? (
                      <input
                        id="client-service-cat-select"
                        aria-label="Service Category"
                        className="ui-input w-full"
                        type="text"
                        value={serviceCategory}
                        onChange={(e) => setServiceCategory(e.target.value)}
                        placeholder="Type custom service category..."
                      />
                    ) : (
                      <SearchableSelect
                        id="client-service-cat-select"
                        aria-label="Service Category"
                        value={serviceCategory}
                        onChange={(val) => setServiceCategory(val)}
                        options={categoryOptions}
                        placeholder="Select service category..."
                        searchPlaceholder="Search category (e.g. Hematology, Biochemistry)..."
                        clearable
                        onClear={() => setServiceCategory('')}
                        accentTone="blue"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Clinical Specifications & Pricing */}
            <div className="service-section-card">
              <div className="service-section-header">
                <div className="service-section-badge">
                  <TestTube2 size={14} />
                </div>
                <span className="service-section-tag">Clinical Specifications & Pricing</span>
                <span className="service-section-subtitle hidden sm:inline">
                  Specimen type, tariff rate & guidelines
                </span>
              </div>

              <div className="space-y-3.5">
                {/* Field 4: Sample Type (Single Row) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="client-sample-type-select"
                      className="block cursor-pointer text-xs font-semibold text-slate-800"
                    >
                      Sample Type
                    </label>
                    <button
                      type="button"
                      onClick={() => setCustomSampleMode((prev) => !prev)}
                      className="cursor-pointer text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                    >
                      {customSampleMode ? 'Select from list' : '+ Custom Specimen'}
                    </button>
                  </div>
                  {customSampleMode ? (
                    <input
                      id="client-sample-type-select"
                      aria-label="Sample Type"
                      className="ui-input w-full"
                      type="text"
                      value={sampleType}
                      onChange={(e) => setSampleType(e.target.value)}
                      placeholder="Type custom specimen..."
                    />
                  ) : (
                    <SearchableSelect
                      id="client-sample-type-select"
                      aria-label="Sample Type"
                      value={sampleType}
                      onChange={(val) => setSampleType(val)}
                      options={sampleTypeOptions}
                      placeholder="Select sample type..."
                      searchPlaceholder="Search specimen (e.g. Whole Blood, Serum, Urine)..."
                      clearable
                      onClear={() => setSampleType('')}
                      accentTone="blue"
                    />
                  )}
                </div>

                {/* Field 5: Service Price (Single Row) */}
                <div>
                  <label
                    htmlFor="servicePriceInput"
                    className="mb-1.5 block cursor-pointer text-xs font-semibold text-slate-800"
                  >
                    Service Price (₹)
                  </label>
                  <div className="relative flex items-center">
                    <div className="pointer-events-none absolute top-1/2 left-3 z-10 flex -translate-y-1/2 items-center text-slate-400">
                      <IndianRupee size={14} />
                    </div>
                    <input
                      id="servicePriceInput"
                      className={`ui-input price-input-field w-full font-medium ${priceError ? 'has-error' : ''}`}
                      style={{ paddingLeft: '36px' }}
                      type="text"
                      inputMode="decimal"
                      value={servicePrice}
                      onChange={handlePriceChange}
                      onBlur={() => setTouched((prev) => ({ ...prev, price: true }))}
                      placeholder="0.00"
                    />
                  </div>
                  {priceError && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                      <AlertCircle size={13} className="shrink-0 text-rose-600" />
                      <span>{priceError}</span>
                    </div>
                  )}
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Standard lab billing charge / tariff
                  </span>
                </div>

                {/* Field 6: Description */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="serviceDescriptionInput"
                      className="block cursor-pointer text-xs font-semibold text-slate-800"
                    >
                      Description
                    </label>
                    <span
                      className={`flex items-center gap-1 text-[11px] ${
                        serviceDesc.length > 2000 ? 'font-bold text-rose-600' : 'text-slate-400'
                      }`}
                    >
                      <FileText size={11} /> {serviceDesc.length}/2000
                    </span>
                  </div>
                  <textarea
                    id="serviceDescriptionInput"
                    className="ui-textarea w-full"
                    rows={3}
                    value={serviceDesc}
                    onChange={(e) => setServiceDesc(e.target.value.slice(0, 2000))}
                    placeholder="Provide test overview, clinical indications, methodology, or preparation guidelines (e.g. 10-12 hours fasting required)..."
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Catalog Availability & Status */}
            <div className="service-section-card">
              <div className="service-section-header">
                <div className="service-section-badge">
                  <ShieldCheck size={14} />
                </div>
                <span className="service-section-tag">Catalog Availability & Status</span>
                <span className="service-section-subtitle hidden sm:inline">
                  Referral prescription visibility
                </span>
              </div>

              <div>
                <div className="mb-1.5 block text-xs font-semibold text-slate-800">
                  Service Catalog Status <span className="font-bold text-rose-500">*</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    className={`service-status-btn ${serviceStatus === 'ACTIVE' ? 'is-active' : ''}`}
                    onClick={() => {
                      setServiceStatus('ACTIVE');
                    }}
                  >
                    <div className="service-radio-circle">
                      {serviceStatus === 'ACTIVE' && <div className="service-radio-inner" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        Active in Catalog
                        <span className="inline-block rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                          Live
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Available for doctor prescriptions, linked lab attachments, and orders.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`service-status-btn ${serviceStatus === 'INACTIVE' ? 'is-active' : ''}`}
                    onClick={() => {
                      setServiceStatus('INACTIVE');
                    }}
                  >
                    <div className="service-radio-circle">
                      {serviceStatus === 'INACTIVE' && <div className="service-radio-inner" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        Inactive / Suspended
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          Disabled
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Temporarily paused. Hidden from doctor test requisition dropdowns.
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Docked Drawer Footer */}
          <div className="ui-modal-foot">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>{editingService ? 'Save Changes' : 'Create Diagnostic Service'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
