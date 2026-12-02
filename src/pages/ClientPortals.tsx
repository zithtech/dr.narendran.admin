import { App } from 'antd';
import { Calendar, Copy, ExternalLink, Mail, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { type Column, DataView, PrimaryCell } from '../components/ui/DataView';
import { cx, StatusDot } from '../components/ui/primitives';
import ClientPortalModal, { type ClientPortalUser } from '../components/ClientPortalModal';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { formatDate } from '../lib/format';
import api from '../utils/api';

export default function ClientPortals() {
  const resource = useResource<ClientPortalUser>('client-portals', 'client portals');
  const { message, modal } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('CLIENT_PORTALS');
  const isUpdatable = canUpdate('CLIENT_PORTALS');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ClientPortalUser | null>(null);

  const openEditor = (u: ClientPortalUser | null) => {
    if (u ? !isUpdatable : !isCreatable) return;
    setEditingUser(u);
    setIsModalOpen(true);
  };

  const getPortalUrl = (u: ClientPortalUser) => {
    return u.portal_token
      ? `${window.location.origin}/client/login?portal_token=${u.portal_token}`
      : `${window.location.origin}/client/login`;
  };

  const copyPortalLink = (u: ClientPortalUser) => {
    const url = getPortalUrl(u);
    navigator.clipboard.writeText(url);
    void message.success(`Copied unique Client Portal link for ${u.email}`);
  };

  const resendInvite = async (u: ClientPortalUser) => {
    try {
      await api.post(`client-portals/${u.id}/resend-invite`);
      void message.success(`Invitation email with unique login link resent to ${u.email}`);
      void resource.refresh();
    } catch (err: any) {
      void message.error(err.response?.data?.error || 'Failed to resend invitation email');
    }
  };

  const deletePortalUser = (u: ClientPortalUser): Promise<void> => {
    return new Promise((resolve) => {
      modal.confirm({
        title: `Revoke Portal Access: ${u.email}`,
        content: 'Are you sure you want to delete this credential? The user will immediately lose access to the portal.',
        okText: 'Revoke Access',
        okType: 'danger',
        onOk: async () => {
          try {
            await api.delete(`client-portals/${u.id}`);
            void message.success('Portal access revoked');
            void resource.refresh();
            resolve();
          } catch (err: any) {
            void message.error(err.response?.data?.error || 'Failed to delete credential');
            resolve();
          }
        },
        onCancel: () => resolve(),
      });
    });
  };

  const columns: Column<ClientPortalUser>[] = [
    {
      id: 'email',
      header: 'Email / Credential',
      sort: (u) => u.email.toLowerCase(),
      cell: (u) => (
        <PrimaryCell
          name={u.email}
          sub={`Portal Role: ${u.role}`}
          {...(isUpdatable ? { onOpen: () => openEditor(u) } : {})}
        />
      ),
    },
    {
      id: 'role',
      header: 'Assigned Role',
      sort: (u) => u.role,
      cell: (u) => (
        <span className="px-2.5 py-1 text-xs rounded-full bg-sky-100 text-sky-800 font-medium">
          {u.role}
        </span>
      ),
    },
    {
      id: 'portal_link',
      header: 'Unique Portal Login Link',
      cell: (u) => {
        const url = getPortalUrl(u);
        return (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyPortalLink(u)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded transition-colors"
              title="Copy unique login URL"
            >
              <Copy size={13} />
              <span>Copy Link</span>
            </button>

            {isUpdatable && (
              <button
                type="button"
                onClick={() => void resendInvite(u)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded transition-colors"
                title="Resend invitation email"
              >
                <Mail size={13} />
                <span>Resend Email</span>
              </button>
            )}

            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center p-1 text-gray-400 hover:text-sky-600 transition-colors"
              title="Open client portal login in new tab"
            >
              <ExternalLink size={14} />
            </a>
          </div>
        );
      },
    },
    {
      id: 'status',
      header: 'Status',
      sort: (u) => u.status,
      cell: (u) => <StatusDot active={u.status === 'ACTIVE'} />,
    },
    {
      id: 'created',
      header: 'Created On',
      hideBelow: 'lg',
      sort: (u) => new Date(u.created_at).getTime(),
      cell: (u) => formatDate(u.created_at),
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="CLIENT_PORTALS"
        title="Client Portals"
        subtitle="Manage credentials, unique portal login links, and email invites for external clients and lab partners."
        icon={ExternalLink}
        noun="portal access"
        nounPlural="portal credentials"
        resource={resource}
        searchPlaceholder="Search email or role..."
        searchFields={(u) => [u.email, u.role]}
        facets={[]}
        dateOf={(u) => u.created_at}
        columns={columns}
        createLabel="New portal access"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deletePortalUser}
        nameOf={(u) => u.email}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(u, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => {
          const portalUrl = getPortalUrl(u);
          return (
            <div
              key={u.id}
              data-testid={`client-portal-card-${u.id}`}
              className={cx(
                'bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col gap-2.5 h-full min-w-0 transition-all text-xs',
                isSel ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300' : 'hover:border-slate-300',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer mt-0.5 shrink-0"
                      checked={isSel}
                      onChange={toggleRow}
                      aria-label={`Select ${u.email}`}
                    />
                  )}
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                    <Mail size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => openEditor(u)}
                      className="font-semibold text-slate-900 hover:text-blue-600 text-sm tracking-tight text-left leading-snug break-all min-w-0 block cursor-pointer"
                    >
                      {u.email}
                    </button>
                    {u.role && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                        {u.role}
                      </span>
                    )}
                  </div>
                </div>
                <StatusDot active={u.status === 'ACTIVE'} />
              </div>

              {portalUrl && (
                <div className="flex items-center justify-between gap-2 bg-slate-50/80 p-2 rounded-lg border border-slate-100 min-w-0">
                  <span className="font-mono text-[11px] text-slate-600 truncate min-w-0 flex-1" title={portalUrl}>
                    {portalUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(portalUrl);
                      void message.success('Portal URL copied');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-[11px] font-medium shrink-0 cursor-pointer"
                    title="Copy Portal URL"
                    aria-label={`Copy portal URL for ${u.email}`}
                  >
                    <Copy size={11} />
                    <span>Copy</span>
                  </button>
                </div>
              )}

              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <Calendar size={12} className="text-slate-400 shrink-0" />
                  <span>Created {formatDate(u.created_at)}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isUpdateAllowed && onEdit && (
                    <button
                      type="button"
                      onClick={onEdit}
                      aria-label={`Edit ${u.email}`}
                      title="Edit Portal Access"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {isDeleteAllowed && onDelete && (
                    <button
                      type="button"
                      onClick={onDelete}
                      aria-label={`Delete ${u.email}`}
                      title="Delete Portal Access"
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

      <ClientPortalModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        user={editingUser}
        onSave={() => {
          setIsModalOpen(false);
          void resource.refresh();
        }}
      />
    </>
  );
}
