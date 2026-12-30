import { App } from 'antd';
import { Copy, ExternalLink, Eye, Globe, Mail, Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import ClientPortalDrawer from '../components/ClientPortalDrawer';
import ClientPortalModal, { type ClientPortalUser } from '../components/ClientPortalModal';
import { NetworkNameCell } from '../components/NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { ActivityCell, StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { deleteWithView, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { readEmailDelivery, resendNotice } from '../lib/emailDelivery';
import { filled, formatDate, formatExportDate, timeAgo } from '../lib/format';
import api from '../utils/api';
import { getAppOrigin, getClientPortalLoginUrl } from '../utils/appUrl';
import { copyText } from '../utils/copyText';
import { getErrorMessage } from '../utils/errors';
import { portalStats } from './adminStats';

const LOGIN_LABEL: Record<string, string> = {
  used: 'Has logged in',
  never: 'Never logged in',
  unknown: 'Not recorded',
};
const loginStateOf = (u: ClientPortalUser) =>
  u.last_login_at ? 'used' : u.legacy ? 'unknown' : 'never';

const DELETE_WARNING =
  'The lab will no longer be able to sign in to its Client Portal. The Linked Lab itself is kept, and a new portal can be created for it later.';

const roleOf = (u: ClientPortalUser) => u.role || 'Lab Admin';
const nameOf = (u: ClientPortalUser) => filled(u.lab_name) ?? u.email;
const portalUrlOf = (u: ClientPortalUser) =>
  filled(u.login_url) ?? getClientPortalLoginUrl(u.portal_token);

const FACETS: Facet<ClientPortalUser>[] = [
  { ...statusFacet<ClientPortalUser>(), quick: true },
  {
    id: 'login',
    label: 'Login',
    allLabel: 'Any login',
    quick: true,
    value: loginStateOf,
    optionLabel: (v) => LOGIN_LABEL[v] ?? v,
    order: ['used', 'never', 'unknown'],
  },
  { id: 'role', label: 'Role', allLabel: 'All roles', value: roleOf },
  addedFacet<ClientPortalUser>(),
];

const COLUMN_GROUPS = [
  {
    id: 'portal',
    label: 'Portal details',
    description: 'The lab and the account it logs in with.',
  },
  { id: 'record', label: 'Status & logins', description: 'Whether it is active and in use.' },
];

const COLUMNS: Column<ClientPortalUser>[] = [
  {
    id: 'email',
    header: 'Linked lab',
    group: 'portal',
    hideable: false,
    sort: (u) => nameOf(u).toLowerCase(),
    exportAs: [
      { header: 'Linked Lab', value: (u) => u.lab_name },
      { header: 'Email', value: (u) => u.email },
    ],
    cell: (u, openView) => (
      <NetworkNameCell
        name={nameOf(u)}
        sub={u.lab_name ? u.email : 'No linked lab'}
        onOpen={openView}
      />
    ),
  },
  {
    id: 'role',
    header: 'Username & role',
    group: 'portal',
    sort: (u) => (filled(u.username) ?? roleOf(u)).toLowerCase(),
    exportAs: [
      { header: 'Username', value: (u) => u.username },
      { header: 'Role', value: roleOf },
    ],
    cell: (u) => <TwoLineCell main={u.username} sub={roleOf(u)} empty="No username" />,
  },
  {
    id: 'status',
    header: 'Status',
    group: 'record',
    sort: (u) => u.status,
    exportValue: (u) => (u.status === 'ACTIVE' ? 'Active' : 'Inactive'),
    cell: (u) => <StatusDot active={u.status === 'ACTIVE'} />,
  },
  {
    id: 'login',
    header: 'Last login',
    group: 'record',
    hideBelow: 'lg',
    sort: (u) => (u.last_login_at ? new Date(u.last_login_at).getTime() : 0),
    exportValue: (u) =>
      u.last_login_at
        ? formatExportDate(u.last_login_at, true)
        : (LOGIN_LABEL[loginStateOf(u)] ?? ''),
    cell: (u) =>
      u.last_login_at ? (
        <ActivityCell label={formatDate(u.last_login_at)} when={timeAgo(u.last_login_at)} />
      ) : (
        <span className="ui-muted">{LOGIN_LABEL[loginStateOf(u)]}</span>
      ),
  },
  {
    id: 'created',
    header: 'Created on',
    group: 'record',
    hideBelow: 'xl',
    sort: (u) => new Date(u.created_at).getTime(),
    exportValue: (u) => formatExportDate(u.created_at),
    cell: (u) => formatDate(u.created_at),
  },
];

export default function ClientPortals() {
  const resource = usePagedResource<ClientPortalUser>('client-portals', 'client portals');
  const stats = useMemo(
    () => portalStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canUpdate, canDelete } = usePermission();
  const isUpdatable = canUpdate('CLIENT_PORTALS');
  const isDeletable = canDelete('CLIENT_PORTALS');
  // The portal in the view drawer, looked up in the list so it follows an edit.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((u) => u.id === viewingId) ?? null) : null;
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ClientPortalUser | null>(null);

  const activeEditing = editing
    ? (resource.items.find((item) => item.id === editing.id) ?? editing)
    : null;

  const openEditor = (u: ClientPortalUser | null) => {
    setEditing(u);
    setEditorOpen(true);
  };

  const copyPortalLink = async (u: ClientPortalUser) => {
    if (await copyText(portalUrlOf(u))) {
      void message.success(`Copied the Client Portal link for ${u.email}`);
    } else {
      void message.error('The link could not be copied.');
    }
  };

  const resendInvite = async (u: ClientPortalUser) => {
    try {
      const res = await api.post(`client-portals/${u.id}/resend-invite`, {
        portalBaseUrl: getAppOrigin(),
      });
      const notice = resendNotice(readEmailDelivery(res.data), u.email);
      void message[notice.type](notice.text);
      void resource.refresh();
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to resend invitation email'));
    }
  };

  // The answer brings the page as it is after the delete: no second request.
  const deletePortal = (u: ClientPortalUser) =>
    deleteWithView(resource, (view) =>
      api.delete(`client-portals/${u.id}`, view ? { params: view } : undefined),
    );
  const openLogin = (u: ClientPortalUser) =>
    window.open(portalUrlOf(u), '_blank', 'noopener,noreferrer');

  const actionsFor = (u: ClientPortalUser) => (
    <span className="inline-flex items-center gap-1">
      <RecordAction
        icon={Copy}
        label={`Copy login link for ${nameOf(u)}`}
        text="Copy link"
        onClick={() => {
          void copyPortalLink(u);
        }}
      />
      {isUpdatable && (
        <RecordAction
          icon={Mail}
          label={`Resend invitation email to ${nameOf(u)}`}
          text="Resend email"
          onClick={() => {
            void resendInvite(u);
          }}
        />
      )}
      <RecordAction
        icon={ExternalLink}
        label={`Open the login page of ${nameOf(u)} in a new tab`}
        onClick={() => openLogin(u)}
      />
    </span>
  );

  return (
    <>
      <DataView
        moduleSlug="CLIENT_PORTALS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Client portal summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Client Portals"
        subtitle="Manage dedicated client portals linked to your Linked Labs."
        icon={Globe}
        noun="portal access"
        nounPlural="portal credentials"
        createLabel="Create Client Portal"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        // The answer brings the page as it is after the delete: no second request.
        onDelete={deletePortal}
        deleteWarning={DELETE_WARNING}
        resource={resource}
        searchPlaceholder="Search lab, username, email…"
        facets={FACETS}
        dateOf={(u) => u.created_at}
        dateLabel="Created"
        columns={COLUMNS}
        nameOf={nameOf}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        keepDefaultActions
        onRowClick={(u) => setViewingId(u.id)}
        activeId={viewingId}
        rowActions={actionsFor}
        renderMobileCard={(u, helpers) => (
          <RecordCard
            key={u.id}
            testId={`client-portal-card-${u.id}`}
            icon={Globe}
            name={nameOf(u)}
            sub={u.lab_name ? u.email : 'No linked lab'}
            badge={<StatusDot active={u.status === 'ACTIVE'} />}
            selection={
              helpers.showCheckCol
                ? { checked: helpers.isSel, onToggle: helpers.toggleRow }
                : undefined
            }
            details={[
              { label: 'Username', value: filled(u.username) ?? 'No username', sub: roleOf(u) },
              {
                label: 'Last login',
                value: u.last_login_at
                  ? formatDate(u.last_login_at)
                  : (LOGIN_LABEL[loginStateOf(u)] ?? ''),
              },
            ]}
            footer={`Created ${formatDate(u.created_at)}`}
            onOpen={helpers.onView}
            actions={
              <>
                {helpers.onView && (
                  <RecordAction
                    icon={Eye}
                    label={`View ${nameOf(u)}`}
                    onClick={helpers.onView}
                  />
                )}
                {actionsFor(u)}
                {helpers.isUpdateAllowed && helpers.onEdit && (
                  <RecordAction
                    icon={Pencil}
                    label={`Edit ${nameOf(u)}`}
                    onClick={helpers.onEdit}
                  />
                )}
                {helpers.isDeleteAllowed && helpers.onDelete && (
                  <RecordAction
                    icon={Trash2}
                    label={`Delete ${nameOf(u)}`}
                    iconClassName="text-rose-600"
                    onClick={helpers.onDelete}
                  />
                )}
              </>
            }
          />
        )}
      />

      {viewing && (
        <ClientPortalDrawer
          portal={viewing}
          name={nameOf(viewing)}
          role={roleOf(viewing)}
          loginUrl={portalUrlOf(viewing)}
          loginLabel={LOGIN_LABEL[loginStateOf(viewing)] ?? ''}
          onClose={() => setViewingId(null)}
          onCopyLink={() => {
            void copyPortalLink(viewing);
          }}
          onOpenLogin={() => openLogin(viewing)}
          onResend={
            isUpdatable
              ? () => {
                  void resendInvite(viewing);
                }
              : undefined
          }
          onEdit={isUpdatable ? () => openEditor(viewing) : undefined}
          onDelete={
            isDeletable
              ? async () => {
                  // Without the page in its answer the list loads again, as after a row's delete.
                  const result = await deletePortal(viewing);
                  if (!result.listUpdated) await resource.refresh();
                }
              : undefined
          }
          deleteWarning={DELETE_WARNING}
        />
      )}

      <ClientPortalModal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        user={activeEditing}
        // An edit answers with its row and the list's figures: shown in place, no reload.
        saveUpdate={(id, body) =>
          saveWithView(resource, id, (view) =>
            api.put<ClientPortalUser>(`client-portals/${id}`, body, view ? { params: view } : undefined),
          )
        }
        onSave={(change) => {
          // A new portal has to be placed in the list's order, and a password reset is shown
          // by the page (it waits for the first login again): load the page.
          if (change !== 'updated') void resource.refresh();
        }}
      />
    </>
  );
}
