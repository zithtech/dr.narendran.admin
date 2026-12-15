import { App } from 'antd';
import { ArrowLeft, Calendar, Pencil, Trash2, UserCog } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { type Column, DataView, type Facet, PrimaryCell } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { ActivityCell, Badge, type BadgeTone, cx, StatusDot } from '../components/ui/primitives';
import UserModal, { type UserAccount } from '../components/UserModal';
import { usePermission } from '../context/PermissionContext';
import { onboardingEmailColumns } from '../features/onboarding/onboardingEmailColumn';
import { SendAllPendingEmailsButton } from '../features/onboarding/SendAllPendingEmailsButton';
import { useOnboardingEmailStatus } from '../features/onboarding/useOnboardingEmailStatus';
import { useResource } from '../hooks/useResource';
import { formatDate, timeAgo, titleCase } from '../lib/format';
import api from '../utils/api';

const ROLE_TONE: Record<string, BadgeTone> = {
  ADMIN: 'violet',
  SUPER_ADMIN: 'violet',
  DOCTOR: 'blue',
  PATIENT: 'green',
};

function getRoleTone(role: string): BadgeTone {
  return ROLE_TONE[(role || '').toUpperCase()] ?? 'amber';
}

const FACETS: Facet<UserAccount>[] = [
  {
    id: 'role',
    label: 'Roles',
    allLabel: 'All roles',
    value: (u) => u.role,
    optionLabel: titleCase,
    order: ['ADMIN', 'DOCTOR', 'PATIENT'],
  },
  statusFacet<UserAccount>(),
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

export default function Users() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resource = useResource<UserAccount>('user-accounts', 'user accounts');
  const onboardingStatus = useOnboardingEmailStatus('user-accounts', resource.syncedAt);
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

  const columns: Column<UserAccount>[] = [
    {
      id: 'username',
      header: 'Account',
      sort: (u) => u.username.toLowerCase(),
      cell: (u) => (
        <PrimaryCell
          name={u.username}
          sub={`${titleCase(u.role)} login`}
          {...(isUpdatable ? { onOpen: () => openEditor(u) } : {})}
        />
      ),
    },
    {
      id: 'role',
      header: 'Role',
      sort: (u) => u.role,
      cell: (u) => <Badge tone={getRoleTone(u.role)}>{titleCase(u.role)}</Badge>,
    },
    {
      id: 'status',
      header: 'Status',
      sort: (u) => u.status,
      cell: (u) => <StatusDot active={u.status === 'ACTIVE'} />,
    },
    {
      id: 'created',
      header: 'Created',
      hideBelow: 'lg',
      sort: (u) => new Date(u.created_at).getTime(),
      cell: (u) => formatDate(u.created_at),
    },
    ...onboardingEmailColumns<UserAccount>(onboardingStatus, {
      canSend: isUpdatable,
      nameOf: (u) => u.username,
    }),
    {
      id: 'activity',
      header: 'Last activity',
      hideBelow: 'xl',
      sort: (u) => new Date(u.updated_at || u.created_at).getTime(),
      cell: (u) =>
        u.updated_at && u.updated_at !== u.created_at ? (
          <ActivityCell label="Account updated" when={timeAgo(u.updated_at)} />
        ) : (
          <ActivityCell label="Account created" when={timeAgo(u.created_at)} />
        ),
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
        extraActions={<SendAllPendingEmailsButton onFinished={onboardingStatus.refresh} />}
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(u) => api.delete(`user-accounts/${u.id}`)}
        nameOf={(u) => u.username}
        deleteWarning="Doctors or patients linked to it will lose app access."
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(u, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => (
          <div
            key={u.id}
            data-testid={`user-card-${u.id}`}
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
                    aria-label={`Select ${u.username}`}
                  />
                )}
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                  <UserCog size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => openEditor(u)}
                    className="font-semibold text-slate-900 hover:text-blue-600 text-sm tracking-tight text-left leading-snug break-words min-w-0 block cursor-pointer"
                  >
                    {u.username}
                  </button>
                  <div className="mt-1">
                    <Badge tone={getRoleTone(u.role)}>{titleCase(u.role)}</Badge>
                  </div>
                </div>
              </div>
              <StatusDot active={u.status === 'ACTIVE'} />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              <Calendar size={12} className="text-slate-400 shrink-0" />
              <span>Created {formatDate(u.created_at)}</span>
            </div>

            <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11px] text-slate-400">
                {u.updated_at && u.updated_at !== u.created_at ? (
                  <ActivityCell label="Account updated" when={timeAgo(u.updated_at)} />
                ) : (
                  <ActivityCell label="Account created" when={timeAgo(u.created_at)} />
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isUpdateAllowed && onEdit && (
                  <button
                    type="button"
                    onClick={onEdit}
                    aria-label={`Edit ${u.username}`}
                    title="Edit Account"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    <Pencil size={13} />
                  </button>
                )}
                {isDeleteAllowed && onDelete && (
                  <button
                    type="button"
                    onClick={onDelete}
                    aria-label={`Delete ${u.username}`}
                    title="Delete Account"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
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
