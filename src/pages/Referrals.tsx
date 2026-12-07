import { App } from 'antd';
import { Briefcase, Calendar, Mail, MapPin, Pencil, Phone, Trash2, UserCheck } from 'lucide-react';
import { useRef, useState } from 'react';

import ReferralModal, { type Referral } from '../components/ReferralModal';
import {
  type Column,
  DataView,
  DeleteCancelledError,
  type Facet,
  PrimaryCell,
} from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { Badge, cx, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { formatDate } from '../lib/format';
import api from '../utils/api';

const FACETS: Facet<Referral>[] = [
  statusFacet<Referral>(),
  {
    id: 'gender',
    label: 'Gender',
    allLabel: 'All genders',
    value: (r) => (r.gender ? r.gender.charAt(0).toUpperCase() + r.gender.slice(1).toLowerCase() : null),
  },
  addedFacet<Referral>(),
];

export default function Referrals() {
  const resource = useResource<Referral>('referrals', 'referrals');
  const { message, modal } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();

  const isCreatable = canCreate('REFERRALS');
  const isUpdatable = canUpdate('REFERRALS');
  const isDeletable = canDelete('REFERRALS');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReferral, setEditingReferral] = useState<Referral | null>(null);

  const openEditor = (r: Referral | null) => {
    if (r ? !isUpdatable : !isCreatable) return;
    setEditingReferral(r);
    setIsModalOpen(true);
  };

  // Referrals whose final confirmation is open or whose delete request is running;
  // a repeated click must not stack another confirmation or send a second request.
  const deletingIds = useRef(new Set<string>());

  /**
   * Second (final) confirmation, run after DataView's own "Delete referral?" dialog.
   * Resolves only once the API has deleted the record. Cancel rejects with
   * DeleteCancelledError so DataView keeps the row and reports nothing; an API error
   * rejects with that error so DataView shows it instead of a success message.
   */
  const deleteReferral = (r: Referral): Promise<void> => {
    if (deletingIds.current.has(r.id)) return Promise.reject(new DeleteCancelledError());
    deletingIds.current.add(r.id);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (error?: unknown) => {
        if (settled) return;
        settled = true;
        deletingIds.current.delete(r.id);
        if (error === undefined) resolve();
        else reject(error instanceof Error ? error : new Error(String(error)));
      };

      modal.confirm({
        title: `Delete referral partner ${r.name}?`,
        content: 'Are you sure you want to delete this referral record? This action cannot be undone.',
        okText: 'Delete',
        okType: 'danger',
        // Esc, the close icon and the mask all count as Cancel; only OK deletes.
        onOk: async () => {
          try {
            await api.delete(`referrals/${r.id}`);
            finish();
          } catch (err) {
            finish(err);
          }
        },
        onCancel: () => finish(new DeleteCancelledError()),
        // Covers a dialog destroyed without either button (e.g. navigating away).
        afterClose: () => finish(new DeleteCancelledError()),
      });
    });
  };

  const columns: Column<Referral>[] = [
    {
      id: 'name',
      header: 'Referral Partner',
      sort: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <PrimaryCell
          name={r.name}
          sub={r.occupation || 'Healthcare Partner'}
          avatarSrc={r.profile_image_url || undefined}
          {...(isUpdatable ? { onOpen: () => openEditor(r) } : {})}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact Details',
      cell: (r) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#475569' }}>
          {r.phone && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Phone size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
              <span style={{ fontWeight: 500 }}>{r.phone}</span>
            </div>
          )}
          {r.email && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b' }}>
              <Mail size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
              <span>{r.email}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'gender',
      header: 'Gender',
      hideBelow: 'lg',
      sort: (r) => r.gender || '',
      cell: (r) =>
        r.gender ? (
          <Badge tone={r.gender.toLowerCase() === 'female' ? 'violet' : r.gender.toLowerCase() === 'male' ? 'blue' : 'neutral'}>
            {r.gender}
          </Badge>
        ) : (
          <span style={{ color: '#94a3b8' }}>—</span>
        ),
    },
    {
      id: 'occupation',
      header: 'Occupation / Role',
      hideBelow: 'lg',
      sort: (r) => r.occupation || '',
      cell: (r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#334155' }}>
          {r.occupation ? (
            <>
              <Briefcase size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
              <span>{r.occupation}</span>
            </>
          ) : (
            <span style={{ color: '#94a3b8' }}>—</span>
          )}
        </div>
      ),
    },
    {
      id: 'location',
      header: 'Location',
      cell: (r) => {
        const parts = [r.city, r.state, r.pincode].filter(Boolean);
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: '#64748b' }}>
            {parts.length > 0 ? (
              <>
                <MapPin size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
                <span>{parts.join(', ')}</span>
              </>
            ) : (
              <span style={{ color: '#94a3b8' }}>—</span>
            )}
          </div>
        );
      },
    },
    {
      id: 'status',
      header: 'Status',
      sort: (r) => r.status,
      cell: (r) => <StatusDot active={r.status === 'ACTIVE'} />,
    },
    {
      id: 'added',
      header: 'Added on',
      hideBelow: 'xl',
      sort: (r) => new Date(r.created_at).getTime(),
      cell: (r) => <span style={{ color: '#64748b', fontSize: 12.5 }}>{formatDate(r.created_at)}</span>,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="REFERRALS"
        fallbackSlugs={['HOSPITALS', 'DOCTORS']}
        title="Referrals"
        subtitle="Manage patient referrals, partner doctors, and clinical network directory."
        icon={UserCheck}
        noun="referral"
        nounPlural="referrals"
        resource={resource}
        searchPlaceholder="Search by name, phone, occupation, city..."
        searchFields={(r) => [
          r.name,
          r.phone || '',
          r.email || '',
          r.occupation || '',
          r.city || '',
          r.state || '',
          r.pincode || '',
          r.gender || '',
        ]}
        facets={FACETS}
        dateOf={(r) => r.created_at}
        columns={columns}
        createLabel="Add Referral"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        {...(isDeletable ? { onDelete: deleteReferral } : {})}
        nameOf={(r) => r.name}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => {
          const locationText = [r.address_line_1, r.address_line_2, r.city, r.state, r.pincode]
            .filter(Boolean)
            .join(', ');
          const initials = r.name
            .split(' ')
            .filter(Boolean)
            .map((part) => part[0])
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'RP';
          const occupationLabel = r.occupation?.trim() ? r.occupation : null;
          const genderLabel = r.gender?.trim()
            ? r.gender.trim().charAt(0).toUpperCase() + r.gender.trim().slice(1).toLowerCase()
            : null;
          const genderTone =
            r.gender?.toLowerCase() === 'female'
              ? 'violet'
              : r.gender?.toLowerCase() === 'male'
                ? 'blue'
                : 'neutral';

          return (
            <div
              key={r.id}
              data-testid={`referral-card-${r.id}`}
              className={cx(
                'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs',
                isSel ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
              )}
            >
              {/* Card Header: Checkbox + Avatar + Partner Name & Role + Status & Actions */}
              <div className="flex items-start justify-between gap-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5 shrink-0"
                      checked={isSel}
                      onChange={toggleRow}
                      aria-label={`Select ${r.name}`}
                    />
                  )}
                  {r.profile_image_url ? (
                    <img
                      src={r.profile_image_url}
                      alt={r.name}
                      className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center font-semibold text-xs shrink-0 shadow-2xs">
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={isUpdatable ? () => openEditor(r) : undefined}
                      className={cx(
                        'font-semibold text-slate-900 text-sm tracking-tight text-left leading-snug break-words min-w-0 block',
                        isUpdatable ? 'hover:text-blue-600 cursor-pointer' : 'cursor-default',
                      )}
                    >
                      {r.name}
                    </button>
                    <span className="text-[11.5px] text-slate-500 block mt-0.5 break-words">
                      {occupationLabel ?? 'Healthcare Partner'}
                    </span>
                  </div>
                </div>

                {/* Status & Edit / Delete Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusDot active={r.status === 'ACTIVE'} />
                  {isUpdateAllowed && onEdit && (
                    <button
                      type="button"
                      onClick={onEdit}
                      aria-label={`Edit ${r.name}`}
                      title="Edit Referral"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer border border-transparent hover:border-blue-200"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {isDeleteAllowed && onDelete && (
                    <button
                      type="button"
                      onClick={onDelete}
                      aria-label={`Delete ${r.name}`}
                      title="Delete Referral"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer border border-transparent hover:border-rose-200"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Metadata Pills: Gender & Occupation / Role */}
              {(genderLabel ?? occupationLabel) && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {genderLabel && <Badge tone={genderTone}>{genderLabel}</Badge>}
                  {occupationLabel && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 text-[11px] font-medium">
                      <Briefcase size={11} className="text-slate-500 shrink-0" />
                      <span className="break-words">{occupationLabel}</span>
                    </span>
                  )}
                </div>
              )}

              {/* Contact Details: Phone & Email */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-100 text-slate-600 min-w-0">
                {r.phone ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Phone size={12} className="text-slate-400 shrink-0" />
                    <a
                      href={`tel:${r.phone}`}
                      className="text-slate-700 hover:text-blue-600 font-medium truncate"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {r.phone}
                    </a>
                  </div>
                ) : (
                  <div className="text-slate-400 italic text-[11px] flex items-center gap-1.5">
                    <Phone size={12} className="text-slate-300 shrink-0" />
                    <span>No phone provided</span>
                  </div>
                )}
                {r.email ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Mail size={12} className="text-slate-400 shrink-0" />
                    <a
                      href={`mailto:${r.email}`}
                      className="text-slate-700 hover:text-blue-600 font-medium break-all min-w-0"
                      title={r.email}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {r.email}
                    </a>
                  </div>
                ) : null}
              </div>

              {/* Location / Address */}
              <div className="flex items-start gap-1.5 text-slate-600 bg-slate-50/70 p-2 rounded-lg border border-slate-100 min-w-0">
                <MapPin size={13} className="text-slate-400 shrink-0 mt-0.5" />
                <span className="text-[11.5px] leading-relaxed text-slate-700 break-words min-w-0 flex-1">
                  {locationText ? (
                    locationText
                  ) : (
                    <span className="text-slate-400 italic">No location provided</span>
                  )}
                </span>
              </div>

              {/* Card Footer: Added On Date */}
              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Calendar size={12} className="text-slate-400 shrink-0" />
                  <span>Added {formatDate(r.created_at)}</span>
                </div>
              </div>
            </div>
          );
        }}
      />

      <ReferralModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        referral={editingReferral}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingReferral ? 'Referral updated successfully' : 'Referral registered successfully');
          void resource.refresh();
        }}
      />
    </>
  );
}
