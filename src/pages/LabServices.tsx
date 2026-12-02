import { App } from 'antd';
import { Clock, FlaskConical, Pencil, TestTube2, Trash2 } from 'lucide-react';
import { useState } from 'react';

import LabServiceModal, { type LabService } from '../components/LabServiceModal';
import { type Column, DataView, type Facet, PrimaryCell } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { ActivityCell, Badge, cx, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { tenure, timeAgo } from '../lib/format';
import api from '../utils/api';

const FACETS: Facet<LabService>[] = [
  statusFacet<LabService>(),
  {
    id: 'category',
    label: 'Category',
    allLabel: 'All categories',
    value: (s) => s.category || s.service_category || 'Uncategorized',
  },
  addedFacet<LabService>(),
];

export default function LabServices() {
  const resource = useResource<LabService>('lab-services', 'lab-services');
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
      sort: (s) => s.name.toLowerCase(),
      cell: (s) => (
        <PrimaryCell
          name={s.name}
          {...(isUpdatable ? { onOpen: () => openEditor(s) } : {})}
        />
      ),
    },
    {
      id: 'service_code',
      header: 'Service Code',
      hideBelow: 'lg',
      sort: (s) => s.service_code || '',
      cell: (s) =>
        s.service_code ? (
          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
            {s.service_code}
          </span>
        ) : (
          <span className="text-xs text-slate-400 italic">—</span>
        ),
    },
    {
      id: 'service_category',
      header: 'Service Category',
      sort: (s) => (s.category || s.service_category || '').toLowerCase(),
      cell: (s) => {
        const cat = s.category || s.service_category;
        return cat ? (
          <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
            {cat}
          </span>
        ) : (
          <span className="text-xs text-slate-400 italic">—</span>
        );
      },
    },
    {
      id: 'sample_type',
      header: 'Sample Type',
      hideBelow: 'lg',
      sort: (s) => (s.sample_type || '').toLowerCase(),
      cell: (s) =>
        s.sample_type ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <TestTube2 size={12.5} className="text-sky-600 shrink-0" />
            <span>{s.sample_type}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400 italic">—</span>
        ),
    },
    {
      id: 'service_price',
      header: 'Service Price',
      sort: (s) => Number(s.price ?? s.service_price ?? 0),
      cell: (s) => {
        const raw = s.price ?? s.service_price;
        const num = Number(raw);
        if (raw === null || raw === undefined || isNaN(num) || num <= 0) {
          return <span className="text-xs text-slate-400 font-medium">₹0.00</span>;
        }
        return (
          <span className="font-semibold text-slate-900 text-xs">
            ₹{num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        );
      },
    },
    {
      id: 'status',
      header: 'Status',
      sort: (s) => s.status,
      cell: (s) => <StatusDot active={s.status === 'ACTIVE'} />,
    },
    {
      id: 'tenure',
      header: 'Added',
      hideBelow: 'xl',
      sort: (s) => -new Date(s.created_at).getTime(),
      cell: (s) => tenure(s.created_at, 'New service'),
    },
    {
      id: 'activity',
      header: 'Last activity',
      hideBelow: 'xl',
      sort: (s) => new Date(s.updated_at || s.created_at).getTime(),
      cell: (s) =>
        s.updated_at && s.updated_at !== s.created_at ? (
          <ActivityCell label="Service updated" when={timeAgo(s.updated_at)} />
        ) : (
          <ActivityCell label="Service added" when={timeAgo(s.created_at)} />
        ),
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="LAB_SERVICES"
        title="Lab Services"
        subtitle="Master list of all services/tests offered by linked labs."
        icon={FlaskConical}
        noun="service"
        nounPlural="services"
        resource={resource}
        searchPlaceholder="Search service name, code, category, sample…"
        searchFields={(s) => [
          s.name,
          s.service_code || '',
          s.category || s.service_category || '',
          s.sample_type || '',
        ]}
        facets={FACETS}
        dateOf={(s) => s.created_at}
        columns={columns}
        createLabel="Add Diagnostic Service"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(s) => api.delete(`lab-services/${s.id}`)}
        nameOf={(s) => s.name}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(s, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => {
          const categoryLabel = s.category || s.service_category || null;
          return (
            <div
              key={s.id}
              data-testid={`lab-service-card-${s.id}`}
              className={cx(
                'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs',
                isSel ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
              )}
            >
              {/* Header: Checkbox + Icon + Name & Code + Status */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5 shrink-0"
                      checked={isSel}
                      onChange={toggleRow}
                      aria-label={`Select ${s.name}`}
                    />
                  )}
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                    <TestTube2 size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={isUpdatable ? () => openEditor(s) : undefined}
                      className={cx(
                        'font-semibold text-slate-900 text-sm tracking-tight text-left leading-snug break-words min-w-0 block',
                        isUpdatable ? 'hover:text-blue-600 cursor-pointer' : 'cursor-default',
                      )}
                    >
                      {s.name}
                    </button>
                    {s.service_code && (
                      <span className="font-mono text-[11px] text-slate-500 block mt-0.5">
                        {s.service_code}
                      </span>
                    )}
                  </div>
                </div>
                <StatusDot active={s.status === 'ACTIVE'} />
              </div>

              {/* Category & Sample Type */}
              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
                {categoryLabel ? (
                  <Badge tone="neutral">{categoryLabel}</Badge>
                ) : (
                  <span className="text-[11px] text-slate-400 italic">Uncategorized</span>
                )}
                {s.sample_type && <Badge tone="blue">{s.sample_type}</Badge>}
              </div>

              {/* Added Tenure */}
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Clock size={12} className="text-slate-400 shrink-0" />
                <span>Added {tenure(s.created_at, 'New service')}</span>
              </div>

              {/* Footer: Last activity & Actions */}
              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] text-slate-400">
                  {s.updated_at && s.updated_at !== s.created_at ? (
                    <ActivityCell label="Service updated" when={timeAgo(s.updated_at)} />
                  ) : (
                    <ActivityCell label="Service added" when={timeAgo(s.created_at)} />
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isUpdateAllowed && onEdit && (
                    <button
                      type="button"
                      onClick={onEdit}
                      aria-label={`Edit ${s.name}`}
                      title="Edit Service"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {isDeleteAllowed && onDelete && (
                    <button
                      type="button"
                      onClick={onDelete}
                      aria-label={`Delete ${s.name}`}
                      title="Delete Service"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        }}
      />

      <LabServiceModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        service={editingService}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingService ? 'Service updated' : 'Service created');
          void resource.refresh();
        }}
      />
    </>
  );
}
