import { App } from 'antd';
import { Calendar, Copy, ExternalLink, Mail, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import ClientPortalModal, { type ClientPortalUser } from '../components/ClientPortalModal';
import { type Column, DataView, PrimaryCell } from '../components/ui/DataView';
import { cx, StatusDot } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { formatDate } from '../lib/format';
import api from '../utils/api';
import { getAppOrigin, getClientPortalLoginUrl } from '../utils/appUrl';

export default function ClientPortals() {
  const resource = useResource<ClientPortalUser>('client-portals', 'client portals');
  const { message } = App.useApp();
  const { canUpdate } = usePermission();
  const isUpdatable = canUpdate('CLIENT_PORTALS');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ClientPortalUser | null>(null);

  const activeEditing = editing
    ? (resource.items.find((item) => item.id === editing.id) ?? editing)
    : null;

  const openEditor = (u: ClientPortalUser | null) => {
    setEditing(u);
    setEditorOpen(true);
  };

  const getPortalUrl = (u: ClientPortalUser) =>
    u.login_url || getClientPortalLoginUrl(u.portal_token);

  const copyPortalLink = (u: ClientPortalUser) => {
    const url = getPortalUrl(u);
    void navigator.clipboard.writeText(url);
    void message.success(`Copied unique Client Portal link for ${u.email}`);
  };

  const resendInvite = async (u: ClientPortalUser) => {
    try {
      await api.post(`client-portals/${u.id}/resend-invite`, {
        portalBaseUrl: getAppOrigin(),
      });
      void message.success(`Invitation email with unique login link resent to ${u.email}`);
      void resource.refresh();
    } catch (err: any) {
      void message.error(err.response?.data?.error || 'Failed to resend invitation email');
    }
  };

  const columns: Column<ClientPortalUser>[] = [
    {
      id: 'email',
      header: 'Linked Lab & Email',
      sort: (u) => (u.lab_name || u.email).toLowerCase(),
      cell: (u) => (
        <PrimaryCell
          name={u.lab_name || u.email}
          sub={`${u.email}${u.username ? ` · Username: ${u.username}` : ''}`}
          {...(isUpdatable ? { onOpen: () => openEditor(u) } : {})}
        />
      ),
    },
    {
      id: 'role',
      header: 'Portal Username / Role',
      sort: (u) => u.username || u.role,
      cell: (u) => (
        <div className="flex flex-col gap-0.5">
          {u.username && <span className="font-mono text-xs text-slate-800">{u.username}</span>}
          <span className="inline-block w-fit rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
            {u.role || 'Lab Admin'}
          </span>
        </div>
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100"
              title="Copy unique login URL"
            >
              <Copy size={13} />
              <span>Copy Link</span>
            </button>

            {isUpdatable && (
              <button
                type="button"
                onClick={() => void resendInvite(u)}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100"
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
              className="inline-flex items-center p-1 text-gray-400 transition-colors hover:text-sky-600"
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
        subtitle="Create and manage dedicated client portals for your Linked Labs."
        icon={ExternalLink}
        noun="portal access"
        nounPlural="portal credentials"
        resource={resource}
        searchPlaceholder="Search lab name, username, or email..."
        searchFields={(u) => [u.lab_name || '', u.email, u.username || '', u.role]}
        facets={[]}
        dateOf={(u) => u.created_at}
        columns={columns}
        createLabel="Create Client Portal"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(u) => api.delete(`client-portals/${u.id}`)}
        deleteWarning="The lab will no longer be able to sign in to its Client Portal. The Linked Lab itself is kept, and a new portal can be created for it later."
        nameOf={(u) => u.lab_name || u.email}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(
          u,
          { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol },
        ) => {
          const portalUrl = getPortalUrl(u);
          return (
            <div
              key={u.id}
              data-testid={`client-portal-card-${u.id}`}
              className={cx(
                'flex h-full min-w-0 flex-col gap-2.5 rounded-xl border border-slate-200/90 bg-white p-3.5 text-xs shadow-2xs transition-all sm:p-4',
                isSel
                  ? 'border-blue-400 bg-blue-50/20 ring-1 ring-blue-300'
                  : 'hover:border-slate-300',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  {showCheckCol && (
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      checked={isSel}
                      onChange={toggleRow}
                      aria-label={`Select ${u.email}`}
                    />
                  )}
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600">
                    <Mail size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="min-w-0 text-left text-sm leading-snug font-semibold tracking-tight break-all text-slate-900">
                      {u.lab_name || u.email}
                    </div>
                    <div className="text-[11px] break-all text-slate-500">
                      {u.email}
                      {u.username ? ` · ${u.username}` : ''}
                    </div>
                    {u.role && (
                      <span className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {u.role}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <StatusDot active={u.status === 'ACTIVE'} />
                  {isUpdateAllowed && onEdit && (
                    <button
                      type="button"
                      className="cursor-pointer rounded-lg border border-transparent p-1.5 text-slate-400 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600"
                      onClick={onEdit}
                      aria-label={`Edit portal for ${u.lab_name?.trim() ? u.lab_name : u.email}`}
                      title="Edit Client Portal"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  {isDeleteAllowed && onDelete && (
                    <button
                      type="button"
                      className="cursor-pointer rounded-lg border border-transparent p-1.5 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      onClick={onDelete}
                      aria-label={`Delete portal for ${u.lab_name?.trim() ? u.lab_name : u.email}`}
                      title="Delete Client Portal"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>

              {portalUrl && (
                <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 p-2">
                  <span
                    className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-600"
                    title={portalUrl}
                  >
                    {portalUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(portalUrl);
                      void message.success('Portal URL copied');
                    }}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title="Copy Portal URL"
                    aria-label={`Copy portal URL for ${u.email}`}
                  >
                    <Copy size={11} />
                    <span>Copy</span>
                  </button>
                </div>
              )}

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <Calendar size={12} className="shrink-0 text-slate-400" />
                  <span>Created {formatDate(u.created_at)}</span>
                </div>
                {isUpdateAllowed && (
                  <button
                    type="button"
                    onClick={() => void resendInvite(u)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] font-medium text-gray-700 transition-colors hover:bg-gray-100"
                    title="Resend invitation email"
                  >
                    <Mail size={11} />
                    <span>Resend Email</span>
                  </button>
                )}
              </div>
            </div>
          );
        }}
      />
      <ClientPortalModal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        user={activeEditing}
        onSave={() => {
          void resource.refresh();
        }}
      />
    </>
  );
}
