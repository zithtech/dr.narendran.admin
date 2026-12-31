import { App } from 'antd';
import { Eye, FlaskConical, Pencil, TestTube2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import LabServiceModal, { type LabService } from '../components/LabServiceModal';
import { ChangeCell, lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import { RecordAction, RecordCard } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { deleteWithView, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { filled, formatExportDate, formatRupees, tenure, timeAgo } from '../lib/format';
import api from '../utils/api';
import { labServiceStats, serviceCategory, servicePrice } from './operationsStats';

const FACETS: Facet<LabService>[] = [
  { ...statusFacet<LabService>(), quick: true },
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    quick: true,
    value: (s) => serviceCategory(s) ?? 'Uncategorized',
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

/** `inClientPortal`: the portal keeps its own layout and colours. */
export default function LabServices({ inClientPortal = false }: { inClientPortal?: boolean }) {
  const resource = usePagedResource<LabService>('lab-services', 'lab-services');
  const stats = useMemo(
    () => labServiceStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('LAB_SERVICES');
  const isUpdatable = canUpdate('LAB_SERVICES');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<LabService | null>(null);

  const openEditor = (s: LabService | null) => {
    if (s ? !isUpdatable : !isCreatable) return;
    setEditingService(s);
    setIsModalOpen(true);
  };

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
      cell: (s, openView) => (
        <NetworkNameCell
          name={s.name}
          {...(s.service_code
            ? { code: s.service_code, codeLabel: 'service code' }
            : { sub: 'No code' })}
          onOpen={openView}
        />
      ),
    },
    {
      id: 'service_category',
      header: 'Service Category',
      group: 'details',
      sort: (s) => (serviceCategory(s) ?? '').toLowerCase(),
      exportValue: serviceCategory,
      cell: (s) =>
        serviceCategory(s) ? (
          <span className="font-medium text-slate-900">{serviceCategory(s)}</span>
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
      sort: servicePrice,
      exportValue: servicePrice,
      cell: (s) => (
        <span
          className={
            servicePrice(s) > 0
              ? 'font-semibold text-slate-900 tabular-nums'
              : 'ui-muted tabular-nums'
          }
        >
          {formatRupees(servicePrice(s))}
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
        moduleSlug="LAB_SERVICES"
        {...(!inClientPortal && {
          layout: 'workspace',
          accent: 'teal',
          viewProfile: (s: LabService) => ({
            name: s.name,
            sub: s.service_code,
            status: activeStatus(s.status === 'ACTIVE'),
          }),
          // Nothing to count when the list itself failed to load; the table shows the error.
          summary:
            resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Lab service summary" items={stats} loading={!resource.syncedAt} />
            ),
        })}
        columnGroups={COLUMN_GROUPS}
        title="Lab Services"
        subtitle="Master list of all services/tests offered by linked labs."
        icon={FlaskConical}
        noun="service"
        nounPlural="services"
        resource={resource}
        searchPlaceholder="Search name, code, category…"
        facets={FACETS}
        dateOf={(s) => s.created_at}
        columns={columns}
        createLabel="Add Diagnostic Service"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        rowOpensView
        // The answer brings the page as it is after the delete: no second request.
        onDelete={(s) =>
          deleteWithView(resource, (view) =>
            api.delete(`lab-services/${s.id}`, view ? { params: view } : undefined),
          )
        }
        nameOf={(s) => s.name}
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
              { label: 'Category', value: serviceCategory(s) ?? 'Uncategorized' },
              { label: 'Sample type', value: filled(s.sample_type) ?? 'Not specified' },
              { label: 'Price', value: formatRupees(servicePrice(s)) },
              { label: 'Added', value: tenure(s.created_at, 'New service') },
            ]}
            footer={`${lastChangeOf(s) === s.created_at ? 'Added' : 'Updated'} ${timeAgo(lastChangeOf(s))}`}
            actions={
              <>
                {h.isUpdateAllowed && h.onEdit && (
                  <RecordAction icon={Pencil} label={`Edit ${s.name}`} onClick={h.onEdit} />
                )}
                {h.isDeleteAllowed && h.onDelete && (
                  <RecordAction icon={Trash2} label={`Delete ${s.name}`} onClick={h.onDelete} />
                )}
                {h.onView && (
                  <RecordAction icon={Eye} label={`View ${s.name}`} onClick={h.onView} />
                )}
              </>
            }
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            onOpen={h.onView}
          />
        )}
      />

      <LabServiceModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        service={editingService}
        // An edit answers with its row and the list's figures: shown in place, no reload.
        saveUpdate={(id, body) =>
          saveWithView(resource, id, (view) =>
            api.put<LabService>(`lab-services/${id}`, body, view ? { params: view } : undefined),
          )
        }
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingService ? 'Service updated' : 'Service created');
          // A new service has to be placed in the list's order: load the page.
          if (!editingService) void resource.refresh();
        }}
      />
    </>
  );
}
