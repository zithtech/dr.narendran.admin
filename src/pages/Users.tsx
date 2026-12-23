import { App } from 'antd';
import { ArrowLeft, Eye, Pencil, Trash2, UserCog } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { lastChangeOf, NetworkNameCell } from '../components/NetworkListParts';
import { RecordAction, RecordCard } from '../components/RecordCard';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { ActivityCell, Badge, type BadgeTone, StatusDot } from '../components/ui/primitives';
import { activeStatus } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import UserModal, { type UserAccount } from '../components/UserModal';
import { usePermission } from '../context/PermissionContext';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { ONBOARDING_STATUS_LABEL } from '../features/onboarding/OnboardingEmailStatusCell';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import { useResource } from '../hooks/useResource';
import { formatDate, formatExportDate, timeAgo, titleCase } from '../lib/format';
import api from '../utils/api';
import { userStats } from './adminStats';

const ROLE_TONE: Record<string, BadgeTone> = {
  ADMIN: 'violet',
  SUPER_ADMIN: 'violet',
  DOCTOR: 'blue',
  PATIENT: 'green',
};

function RoleBadge({ role }: { role: string }) {
  return <Badge tone={ROLE_TONE[role.toUpperCase()] ?? 'amber'}>{titleCase(role)}</Badge>;
}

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

const changeLabel = (u: UserAccount) =>
  lastChangeOf(u) === u.created_at ? 'Account created' : 'Account updated';

export default function Users() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resource = useResource<UserAccount>('user-accounts', 'user accounts');
  const onboardingStatus = useOnboardingEmailStatus('user-accounts', resource.syncedAt);
  const { statusOf } = onboardingStatus;
  const stats = useMemo(
    () => userStats(resource.items, (id) => statusOf(id)?.status, new Date(resource.syncedAt ?? 0)),
    [resource.items, resource.syncedAt, statusOf],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('USERS');
  const isUpdatable = canUpdate('USERS');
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
      cell: (u) => (
        <NetworkNameCell
          name={u.username}
          sub={`${titleCase(u.role)} login`}
          onOpen={isUpdatable ? () => openEditor(u) : undefined}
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
        searchFields={(u) => [u.username, u.role]}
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
        onDelete={(u) => api.delete(`user-accounts/${u.id}`)}
        nameOf={(u) => u.username}
        deleteWarning="Doctors or patients linked to it will lose app access."
        viewProfile={(u) => ({
          name: u.username,
          sub: `${titleCase(u.role)} login`,
          status: activeStatus(u.status === 'ACTIVE'),
        })}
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
            onOpen={isUpdatable ? () => openEditor(u) : undefined}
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

      <UserModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        userAccount={editingUser}
        initialRole={editingUser ? undefined : requestedRole}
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
          void message.success(editingUser ? 'Account updated' : 'Account created');
          void resource.refresh();
        }}
      />
    </>
  );
}
