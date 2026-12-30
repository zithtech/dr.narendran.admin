import { App } from 'antd';
import { ArrowLeft, Eye, Pencil, Trash2, UserCog } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import { RecordAction, RecordCard } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { ActivityCell, StatusDot } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import UserAccountDrawer, { RoleBadge } from '../components/UserAccountDrawer';
import UserModal, { type UserAccount, type UserAccountBody } from '../components/UserModal';
import { usePermission } from '../context/PermissionContext';
import type { OnboardingStatusItem } from '../features/onboarding/onboardingEmailApi';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { ONBOARDING_STATUS_LABEL } from '../features/onboarding/OnboardingEmailStatusCell';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import { deleteWithView, saveWithView, usePagedResource } from '../hooks/usePagedResource';
import { formatDate, formatExportDate, timeAgo, titleCase } from '../lib/format';
import api from '../utils/api';
import { userStats } from './adminStats';

const FACETS: Facet<UserAccount>[] = [
  {
    id: 'role',
    label: 'Roles',
    allLabel: 'All roles',
    quick: true,
    value: (u) => u.role,
    optionLabel: titleCase,
    order: ['ADMIN', 'DOCTOR', 'PATIENT'],
  },
  { ...statusFacet<UserAccount>(), quick: true },
  addedFacet<UserAccount>(),
];

function getSafeReturnPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('/doctors') || trimmed.startsWith('/patients')) {
    return trimmed;
  }
  return null;
}

const COLUMN_GROUPS = [
  { id: 'account', label: 'Account details', description: 'Who logs in, and with which role.' },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether it is active, and recent changes.',
  },
  { id: 'email', label: 'Onboarding email', description: 'Whether the welcome email went out.' },
];

const DELETE_WARNING = 'Doctors or patients linked to it will lose app access.';

const changeLabel = (u: UserAccount) =>
  lastChangeOf(u) === u.created_at ? 'Account created' : 'Account updated';

export default function Users() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resource = usePagedResource<UserAccount>('user-accounts', 'user accounts');
  const onboardingStatus = useOnboardingEmailStatus('user-accounts', resource.server.refreshes);
  const { statusOf, counts: emailCounts } = onboardingStatus;
  const stats = useMemo(
    () => userStats(resource.server, emailCounts, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt, emailCounts],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isCreatable = canCreate('USERS');
  const isUpdatable = canUpdate('USERS');
  const isDeletable = canDelete('USERS');
  // The account in the view drawer, looked up in the list so it follows an edit.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((u) => u.id === viewingId) ?? null) : null;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);

  const shouldAutoCreate = searchParams.get('create') === 'true';
  const requestedRole = searchParams.get('role') || undefined;
  const safeReturnPath = getSafeReturnPath(searchParams.get('returnTo'));
  const returnModuleLabel = safeReturnPath?.startsWith('/doctors') ? 'Doctors' : 'Patients';
  const hasAutoOpenedRef = useRef(false);

  useEffect(() => {
    if (shouldAutoCreate && isCreatable && !hasAutoOpenedRef.current) {
      hasAutoOpenedRef.current = true;
      setEditingUser(null);
      setIsModalOpen(true);
    }
  }, [shouldAutoCreate, isCreatable]);

  const openEditor = (user: UserAccount | null) => {
    if (user ? !isUpdatable : !isCreatable) return;
    setEditingUser(user);
    setIsModalOpen(true);
  };

  // An edit answers with the table's row and that row's email status: no reloads after it.
  const saveUpdate = async (id: string, body: UserAccountBody) => {
    const response = await saveWithView(resource, id, (view) =>
      api.put<UserAccount & { list?: unknown; onboarding?: OnboardingStatusItem }>(
        `user-accounts/${id}`,
        body,
        view ? { params: view } : undefined,
      ),
    );
    // Without a list in the answer the table reloads, and the statuses with it.
    if (response.data.onboarding) onboardingStatus.put(response.data.onboarding);
    else if (response.data.list) onboardingStatus.refresh();
    return response;
  };

  // A delete answers with the page as it is now; the deleted row's status is just forgotten.
  const deleteAccount = async (u: UserAccount) => {
    const result = await deleteWithView(
      resource,
      (view) => api.delete(`user-accounts/${u.id}`, view ? { params: view } : undefined),
      { countsAsReload: false },
    );
    if (result.listUpdated) onboardingStatus.drop(u.id);
    return result;
  };

  const emailLabel = (u: UserAccount) => {
    const status = statusOf(u.id)?.status;
    return status ? ONBOARDING_STATUS_LABEL[status] : '—';
  };

  const columns: Column<UserAccount>[] = [
    {
      id: 'username',
      header: 'Account',
      group: 'account',
      hideable: false,
      sort: (u) => u.username.toLowerCase(),
      exportValue: (u) => u.username,
      cell: (u, openView) => (
        <NetworkNameCell
          name={u.username}
          sub={`${titleCase(u.role)} login`}
          onOpen={openView}
        />
      ),
    },
    {
      id: 'role',
      header: 'Role',
      group: 'account',
      sort: (u) => u.role,
      exportValue: (u) => titleCase(u.role),
      cell: (u) => <RoleBadge role={u.role} />,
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
      id: 'created',
      header: 'Created on',
      group: 'record',
      hideBelow: 'lg',
      sort: (u) => new Date(u.created_at).getTime(),
      exportValue: (u) => formatExportDate(u.created_at),
      cell: (u) => formatDate(u.created_at),
    },
    ...onboardingEmailColumns<UserAccount>(onboardingStatus, {
      canSend: isUpdatable,
      nameOf: (u) => u.username,
    }).map((c) => ({ ...c, group: 'email' })),
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: 'xl',
      sort: (u) => new Date(lastChangeOf(u)).getTime(),
      exportValue: (u) => `${changeLabel(u)} ${formatExportDate(lastChangeOf(u), true)}`,
      cell: (u) => <ActivityCell label={changeLabel(u)} when={timeAgo(lastChangeOf(u))} />,
    },
  ];

  return (
    <>
      {safeReturnPath && (
        <div
          data-testid="users-return-banner"
          className="mb-4 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="text-xs sm:text-sm text-blue-950 font-medium">
            Create a user account below, then return to{' '}
            <span className="font-bold">{returnModuleLabel}</span> to link it and complete record
            creation.
          </div>
          <button
            type="button"
            data-testid="return-to-module-btn"
            onClick={() => void navigate(safeReturnPath)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-100/60 transition-colors cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span>Return to {returnModuleLabel}</span>
          </button>
        </div>
      )}

      <DataView
        moduleSlug="USERS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip
              label="User account summary"
              items={stats}
              loading={!resource.syncedAt || !onboardingStatus.loaded}
            />
          )
        }
        title="User Accounts"
        subtitle="Login credentials and roles for the apps."
        icon={UserCog}
        noun="user account"
        nounPlural="user accounts"
        resource={resource}
        searchPlaceholder="Search username, role…"
        facets={FACETS}
        dateOf={(u) => u.created_at}
        dateLabel="Created"
        columns={columns}
        createLabel="Add User Account"
        extraActions={
          <SendAllPendingEmailsButton
            onFinished={onboardingStatus.refresh}
            labelClassName="hidden xl:inline"
          />
        }
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteAccount}
        onRowClick={(u) => setViewingId(u.id)}
        activeId={viewingId}
        nameOf={(u) => u.username}
        deleteWarning={DELETE_WARNING}
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(u, h) => (
          <RecordCard
            key={u.id}
            testId={`user-card-${u.id}`}
            icon={UserCog}
            name={u.username}
            sub={`${titleCase(u.role)} login`}
            badge={
              <>
                <StatusDot active={u.status === 'ACTIVE'} />
                <RoleBadge role={u.role} />
              </>
            }
            details={[
              { label: 'Created on', value: formatDate(u.created_at) },
              { label: 'Onboarding email', value: emailLabel(u) },
            ]}
            footer={`${changeLabel(u)} ${timeAgo(lastChangeOf(u))}`}
            selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
            onOpen={h.onView}
            actions={
              <>
                {h.isUpdateAllowed && h.onEdit && (
                  <RecordAction icon={Pencil} label={`Edit ${u.username}`} onClick={h.onEdit} />
                )}
                {h.isDeleteAllowed && h.onDelete && (
                  <RecordAction icon={Trash2} label={`Delete ${u.username}`} onClick={h.onDelete} />
                )}
                {h.onView && (
                  <RecordAction icon={Eye} label={`View ${u.username}`} onClick={h.onView} />
                )}
              </>
            }
          />
        )}
      />

      {viewing && (
        <UserAccountDrawer
          account={viewing}
          onboarding={statusOf(viewing.id)}
          onboardingLoaded={onboardingStatus.loaded}
          onClose={() => setViewingId(null)}
          onEdit={isUpdatable ? () => openEditor(viewing) : undefined}
          onDelete={
            isDeletable
              ? async () => {
                  // Without the page in its answer the list loads again, as after a row's delete.
                  const result = await deleteAccount(viewing);
                  if (!result.listUpdated) await resource.refresh();
                }
              : undefined
          }
          onSendEmail={isUpdatable ? () => onboardingStatus.send(viewing.id) : undefined}
          deleteWarning={DELETE_WARNING}
        />
      )}

      <UserModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        userAccount={editingUser}
        initialRole={editingUser ? undefined : requestedRole}
        saveUpdate={saveUpdate}
        onSave={(savedAccount) => {
          setIsModalOpen(false);
          if (!editingUser && safeReturnPath) {
            const sep = safeReturnPath.includes('?') ? '&' : '?';
            const nextUrl = savedAccount?.id
              ? `${safeReturnPath}${sep}linkedUserId=${encodeURIComponent(savedAccount.id)}`
              : safeReturnPath;
            void message.success(`Account created — returning to ${returnModuleLabel}`);
            void navigate(nextUrl);
            return;
          }
          if (editingUser) {
            // The edit's answer already updated the row (see saveUpdate).
            void message.success('Account updated');
            return;
          }
          void message.success('Account created');
          void resource.refresh();
        }}
      />
    </>
  );
}
