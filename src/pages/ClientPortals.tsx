import { App } from 'antd';
import { Calendar, Copy, ExternalLink, Mail } from 'lucide-react';

import { type ClientPortalUser } from '../components/ClientPortalModal';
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

  const getPortalUrl = (u: ClientPortalUser) => u.login_url || getClientPortalLoginUrl(u.portal_token);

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
          <span className="inline-block w-fit px-2 py-0.5 text-[11px] rounded-full bg-sky-100 text-sky-800 font-medium">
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded transition-colors cursor-pointer"
              title="Copy unique login URL"
            >
              <Copy size={13} />
              <span>Copy Link</span>
            </button>

            {isUpdatable && (
              <button
                type="button"
                onClick={() => void resendInvite(u)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded transition-colors cursor-pointer"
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
    <DataView
      moduleSlug="CLIENT_PORTALS"
      canCreate={false}
      canUpdate={false}
      canDelete={false}
      title="Client Portals"
      subtitle="View dedicated client portals linked to your Linked Labs."
      icon={ExternalLink}
      noun="portal access"
      nounPlural="portal credentials"
      resource={resource}
      searchPlaceholder="Search lab name, username, or email..."
      searchFields={(u) => [u.lab_name || '', u.email, u.username || '', u.role]}
      facets={[]}
      dateOf={(u) => u.created_at}
      columns={columns}
      nameOf={(u) => u.lab_name || u.email}
      minTableWidth={760}
      enableDesktopCardView
      desktopViewModePlacement="header"
      renderMobileCard={(u, { isSel, toggleRow, showCheckCol }) => {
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
                  <div className="font-semibold text-slate-900 text-sm tracking-tight text-left leading-snug break-all min-w-0">
                    {u.lab_name || u.email}
                  </div>
                  <div className="text-[11px] text-slate-500 break-all">{u.email}</div>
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
            </div>
          </div>
        );
      }}
    />
  );
}
