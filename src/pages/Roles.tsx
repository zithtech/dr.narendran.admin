import { App } from 'antd';
import { Pencil, Shield, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import RoleModal, { type Role } from '../components/RoleModal';
import { type Column, DataView, PrimaryCell } from '../components/ui/DataView';
import { cx } from '../components/ui/primitives';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import api from '../utils/api';

export default function Roles() {
  const rawResource = useResource<Role>('rbac/roles', 'rbac/roles');
  const resource = {
    ...rawResource,
    items: rawResource.items.map(r => ({ ...r, id: r.name }))
  };

  const { message, modal } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('ROLES');
  const isUpdatable = canUpdate('ROLES');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  // A save waiting for the list to reload: the toast confirms the role is listed.
  const pendingSaveRef = useRef<{
    name: string;
    verb: 'created' | 'updated';
    syncedBefore: number | null;
  } | null>(null);

  useEffect(() => {
    const pendingSave = pendingSaveRef.current;
    if (!pendingSave || rawResource.loading) return;
    if (rawResource.syncedAt === pendingSave.syncedBefore) {
      // The reload failed; the save itself succeeded on the server.
      void message.warning(
        `Role ${pendingSave.verb}, but the roles list could not be refreshed. Use Refresh to reload it.`,
      );
    } else if (
      rawResource.items.some((r) => r.name.trim().toLowerCase() === pendingSave.name.trim().toLowerCase())
    ) {
      void message.success(`Role ${pendingSave.verb}`);
    } else {
      void message.error(`Role "${pendingSave.name}" was saved but is not in the roles list.`);
    }
    pendingSaveRef.current = null;
  }, [rawResource.loading, rawResource.syncedAt, rawResource.items, message]);

  const openEditor = (r: Role | null) => {
    if (r ? !isUpdatable : !isCreatable) return;
    setEditingRole(r);
    setIsModalOpen(true);
  };

  const deleteRole = (r: Role): Promise<void> => {
    return new Promise((resolve) => {
      modal.confirm({
        title: `Delete Role: ${r.name}`,
        content: 'Are you sure you want to delete this role?',
        okText: 'Delete',
        okType: 'danger',
        onOk: async () => {
          try {
            await api.delete(`rbac/roles/${encodeURIComponent(r.name)}`);
            window.dispatchEvent(new Event('rbac-roles-changed'));
            void message.success('Role deleted');
            void resource.refresh();
            resolve();
          } catch (err: any) {
            void message.error(err.response?.data?.error || 'Failed to delete role');
            resolve();
          }
        },
        onCancel: () => resolve(),
      });
    });
  };

  const columns: Column<Role>[] = [
    {
      id: 'name',
      header: 'Role Name',
      sort: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <PrimaryCell
          name={r.name}
          sub={r.description}
          {...(isUpdatable ? { onOpen: () => openEditor(r) } : {})}
        />
      ),
    },
    {
      id: 'type',
      header: 'Type',
      sort: (r) => r.is_system_role ? 1 : 0,
      cell: (r) => (
        <span className={`px-2 py-1 text-xs rounded-full ${r.is_system_role ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
          {r.is_system_role ? 'System' : 'Custom'}
        </span>
      ),
    },
    {
      id: 'permissions',
      header: 'Permissions',
      cell: (r) => {
        if (r.is_system_role && (!r.permissions || r.permissions.length === 0)) {
          return (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded-md bg-purple-50 text-purple-700 border border-purple-200">
              Full System Access (All Modules)
            </span>
          );
        }
        const accessibleCount =
          r.permissions?.filter(
            (p) =>
              p.can_manage || p.can_read || p.can_create || p.can_update || p.can_delete || p.can_write,
          ).length || 0;
        return (
          <span className="text-xs text-slate-600 font-medium">
            {accessibleCount} module{accessibleCount === 1 ? '' : 's'} accessible
          </span>
        );
      },
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="ROLES"
        title="Roles & Permissions"
        subtitle="Manage dynamic roles and access control across modules."
        icon={Shield}
        noun="role"
        nounPlural="roles"
        resource={resource}
        searchPlaceholder="Search roles..."
        searchFields={(r) => [r.name]}
        facets={[]}
        dateOf={(r) => r.name}
        columns={columns}
        createLabel="Add Role"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={deleteRole}
        nameOf={(r) => r.name}
        minTableWidth={680}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r, { isSel, toggleRow, onEdit, onDelete, isUpdateAllowed, isDeleteAllowed, showCheckCol }) => {
          const isFullSystem = r.is_system_role && (!r.permissions || r.permissions.length === 0);
          const accessibleCount =
            r.permissions?.filter(
              (p) =>
                p.can_manage || p.can_read || p.can_create || p.can_update || p.can_delete || p.can_write,
            ).length ?? 0;

          return (
            <div
              key={r.id}
              data-testid={`role-card-${r.id}`}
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
                      aria-label={`Select ${r.name}`}
                    />
                  )}
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                    <Shield size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    {isUpdatable ? (
                      <button
                        type="button"
                        onClick={() => openEditor(r)}
                        className="font-semibold text-slate-900 hover:text-blue-600 text-sm tracking-tight text-left leading-snug break-words min-w-0 block cursor-pointer"
                      >
                        {r.name}
                      </button>
                    ) : (
                      <div className="font-semibold text-slate-900 text-sm tracking-tight text-left leading-snug break-words min-w-0 block">
                        {r.name}
                      </div>
                    )}
                    {r.description && (
                      <p className="text-[11.5px] text-slate-500 mt-0.5 line-clamp-2 break-words m-0">
                        {r.description}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-full shrink-0 ${
                    r.is_system_role ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {r.is_system_role ? 'System' : 'Custom'}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100">
                {isFullSystem ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                    Full System Access (All Modules)
                  </span>
                ) : (
                  <span className="text-xs text-slate-600 font-medium">
                    {accessibleCount} module{accessibleCount === 1 ? '' : 's'} accessible
                  </span>
                )}
              </div>

              <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-end gap-1">
                {isUpdateAllowed && onEdit && (
                  <button
                    type="button"
                    onClick={onEdit}
                    aria-label={`Edit ${r.name}`}
                    title="Edit Role"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    <Pencil size={13} />
                  </button>
                )}
                {isDeleteAllowed && onDelete && (
                  <button
                    type="button"
                    onClick={onDelete}
                    aria-label={`Delete ${r.name}`}
                    title="Delete Role"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        }}
      />

      <RoleModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        role={editingRole}
        onSave={(savedName) => {
          setIsModalOpen(false);
          pendingSaveRef.current = {
            name: savedName,
            verb: editingRole ? 'updated' : 'created',
            syncedBefore: rawResource.syncedAt,
          };
          void rawResource.refresh();
        }}
      />
    </>
  );
}
