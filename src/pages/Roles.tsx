import { App } from 'antd';
import { Eye, Pencil, Shield, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { NetworkNameCell } from '../components/NetworkListParts';
import { RecordAction, RecordCard, TwoLineCell } from '../components/RecordCard';
import RoleDrawer from '../components/RoleDrawer';
import RoleModal, { type Role } from '../components/RoleModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { Badge } from '../components/ui/primitives';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import {
  deleteWithView,
  fetchPagedList,
  saveWithView,
  usePagedResource,
  withRows,
} from '../hooks/usePagedResource';
import { formatDate, formatExportDate } from '../lib/format';
import api from '../utils/api';
import { accessOf, roleStats } from './adminStats';
import { plural } from './networkStats';

type RoleRow = Role & { id: string };

const typeOf = (r: Role) => (r.is_system_role ? 'System' : 'Custom');

/** "12 modules" with "Can change 5" under it. */
function accessText(r: Role): { main: string; sub: string } {
  const { isFull, modules, editable } = accessOf(r);
  if (isFull) return { main: 'Full system access', sub: 'All modules' };
  if (modules === 0) return { main: 'No access', sub: 'No module selected' };
  return {
    main: plural(modules, 'module'),
    sub: editable === 0 ? 'View only' : `Can change ${editable === modules ? 'all' : editable}`,
  };
}

const ACCESS_LABEL: Record<string, string> = {
  edit: 'Can change data',
  view: 'View only',
  none: 'No access',
};

const FACETS: Facet<RoleRow>[] = [
  {
    id: 'type',
    label: 'Type',
    allLabel: 'All types',
    quick: true,
    value: typeOf,
    order: ['System', 'Custom'],
  },
  {
    id: 'access',
    label: 'Access',
    allLabel: 'Any access',
    quick: true,
    value: (r) => {
      const { isFull, modules, editable } = accessOf(r);
      return isFull || editable > 0 ? 'edit' : modules > 0 ? 'view' : 'none';
    },
    optionLabel: (v) => ACCESS_LABEL[v] ?? v,
    order: ['edit', 'view', 'none'],
  },
];

const COLUMN_GROUPS = [
  { id: 'role', label: 'Role details', description: 'The role and when it was created.' },
  { id: 'access', label: 'Access', description: 'What people with this role may open.' },
];

function TypeBadge({ role }: { role: Role }) {
  return <Badge tone={role.is_system_role ? 'blue' : 'neutral'}>{typeOf(role)}</Badge>;
}

export default function Roles() {
  const rawResource = usePagedResource<Role>('rbac/roles', 'roles');
  const resource = useMemo(
    // Roles are identified by their name.
    () => withRows(rawResource, (r): RoleRow => ({ ...r, id: r.name })),
    [rawResource],
  );
  const stats = useMemo(
    () => roleStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );

  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();
  const isCreatable = canCreate('ROLES');
  const isUpdatable = canUpdate('ROLES');
  const isDeletable = canDelete('ROLES');
  // The role in the view drawer, looked up in the list so it follows an edit.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = viewingId ? (resource.items.find((r) => r.id === viewingId) ?? null) : null;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  /** Says a role was saved only once the server lists it. The table holds just one page. */
  const confirmSaved = async (name: string, verb: 'created' | 'updated') => {
    const same = (r: Role) => r.name.trim().toLowerCase() === name.trim().toLowerCase();
    try {
      const [found, listed] = await Promise.all([
        fetchPagedList<Role>('rbac/roles', {
          page: 1,
          perPage: 100,
          search: name.trim(),
          filters: {},
          from: null,
          to: null,
          sort: null,
        }),
        rawResource.server.reload(),
      ]);
      if (!found.items.some(same)) {
        void message.error(`Role "${name}" was saved but is not in the roles list.`);
      } else if (!listed) {
        // The table shows the error of its reload; the save itself succeeded.
        void message.warning(
          `Role ${verb}, but the roles list could not be refreshed. Use Refresh to reload it.`,
        );
      } else {
        void message.success(`Role ${verb}`);
      }
    } catch {
      // The check failed; the save itself succeeded on the server.
      void message.warning(
        `Role ${verb}, but the roles list could not be refreshed. Use Refresh to reload it.`,
      );
    }
  };

  const openEditor = (r: Role | null) => {
    if (r ? !isUpdatable : !isCreatable) return;
    setEditingRole(r);
    setIsModalOpen(true);
  };

  // Edits and deletes send the table's view; their answers bring the row or the page, so
  // the table does not load it again. (Rows carry their name as `id`.)
  const withView = (view: Record<string, string | number | undefined> | undefined) =>
    view ? { params: view } : undefined;
  const saveUpdate = (roleName: string, body: Record<string, unknown>) =>
    saveWithView(rawResource, roleName, (view) =>
      api.put(`rbac/roles/${encodeURIComponent(roleName)}`, body, withView(view)),
    );

  // DataView asks first and reports the result.
  const deleteRole = async (r: Role) => {
    const result = await deleteWithView(rawResource, (view) =>
      api.delete(`rbac/roles/${encodeURIComponent(r.name)}`, withView(view)),
    );
    window.dispatchEvent(new Event('rbac-roles-changed'));
    return result;
  };

  const columns: Column<RoleRow>[] = [
    {
      id: 'name',
      header: 'Role',
      group: 'role',
      hideable: false,
      sort: (r) => r.name.toLowerCase(),
      exportAs: [
        { header: 'Role Name', value: (r) => r.name },
        { header: 'Description', value: (r) => r.description },
      ],
      cell: (r, openView) => (
        <div className="max-w-64 xl:max-w-md" title={r.description || undefined}>
          <NetworkNameCell
            name={r.name}
            sub={r.description || 'No description'}
            onOpen={openView}
          />
        </div>
      ),
    },
    {
      id: 'type',
      header: 'Type',
      group: 'role',
      sort: typeOf,
      exportValue: typeOf,
      cell: (r) => <TypeBadge role={r} />,
    },
    {
      id: 'permissions',
      header: 'Permissions',
      group: 'access',
      sort: (r) => (accessOf(r).isFull ? Number.MAX_SAFE_INTEGER : accessOf(r).modules),
      exportValue: (r) => `${accessText(r).main} (${accessText(r).sub})`,
      cell: (r) => <TwoLineCell {...accessText(r)} />,
    },
    {
      id: 'created',
      header: 'Created on',
      group: 'role',
      hideBelow: 'lg',
      sort: (r) => (r.created_at ? new Date(r.created_at).getTime() : 0),
      exportValue: (r) => formatExportDate(r.created_at),
      cell: (r) => formatDate(r.created_at),
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ROLES"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Role summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Roles & Permissions"
        subtitle="Manage dynamic roles and access control across modules."
        icon={Shield}
        noun="role"
        nounPlural="roles"
        resource={resource}
        searchPlaceholder="Search role, description…"
        facets={FACETS}
        dateOf={(r) => r.created_at}
        dateLabel="Created"
        columns={columns}
        createLabel="Add Role"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteRole}
        onRowClick={(r) => setViewingId(r.id)}
        activeId={viewingId}
        nameOf={(r) => r.name}
        minTableWidth={680}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r, h) => {
          const access = accessText(r);
          return (
            <RecordCard
              key={r.id}
              testId={`role-card-${r.id}`}
              icon={Shield}
              name={r.name}
              sub={r.description || 'No description'}
              badge={<TypeBadge role={r} />}
              details={[
                { label: 'Permissions', value: access.main, sub: access.sub },
                { label: 'Created on', value: formatDate(r.created_at) },
              ]}
              footer={r.is_system_role ? 'Built into the app' : 'Added by an administrator'}
              selection={h.showCheckCol ? { checked: h.isSel, onToggle: h.toggleRow } : undefined}
              onOpen={h.onView}
              actions={
                <>
                  {h.isUpdateAllowed && h.onEdit && (
                    <RecordAction icon={Pencil} label={`Edit ${r.name}`} onClick={h.onEdit} />
                  )}
                  {h.isDeleteAllowed && h.onDelete && (
                    <RecordAction icon={Trash2} label={`Delete ${r.name}`} onClick={h.onDelete} />
                  )}
                  {h.onView && (
                    <RecordAction icon={Eye} label={`View ${r.name}`} onClick={h.onView} />
                  )}
                </>
              }
            />
          );
        }}
      />

      {viewing && (
        <RoleDrawer
          role={viewing}
          onClose={() => setViewingId(null)}
          onEdit={isUpdatable ? () => openEditor(viewing) : undefined}
          onDelete={
            isDeletable
              ? async () => {
                  // Without the page in its answer the list loads again, as after a row's delete.
                  const result = await deleteRole(viewing);
                  if (!result.listUpdated) await resource.refresh();
                }
              : undefined
          }
        />
      )}

      <RoleModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        role={editingRole}
        saveUpdate={saveUpdate}
        onSave={(savedName) => {
          setIsModalOpen(false);
          // An edit's answer already updated the row (see saveUpdate).
          if (editingRole) void message.success('Role updated');
          else void confirmSaved(savedName, 'created');
        }}
      />
    </>
  );
}
