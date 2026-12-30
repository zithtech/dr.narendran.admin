import { App } from 'antd';
import { History, KeyRound, LayoutGrid, ListChecks } from 'lucide-react';
import { useState } from 'react';

import { formatDate, titleCase } from '../lib/format';
import { accessOf } from '../pages/adminStats';
import { plural } from '../pages/networkStats';
import { getErrorMessage } from '../utils/errors';
import { NAVIGATION_CATEGORIES, navPages } from './navigation/navigationConfig';
import type { Permission, Role } from './RoleModal';
import { CopyableCode } from './ui/CopyableCode';
import { ConfirmDialog } from './ui/Modal';
import { Badge } from './ui/primitives';
import type { ProfileRowData } from './ui/ProfileDrawer';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

/** Name and menu group of each module; the first place in the menu wins, as in the role form. */
const MODULES = new Map<string, { name: string; category: string }>();
for (const cat of NAVIGATION_CATEGORIES) {
  for (const m of navPages(cat.modules)) {
    const slug = m.slug.toUpperCase();
    if (!MODULES.has(slug)) MODULES.set(slug, { name: m.name, category: cat.name });
  }
}

/** What a permission allows, in the order of the role form's columns. */
function rightsOf(p: Permission): string[] {
  if (p.can_manage) return ['Full control'];
  return [
    p.can_read && 'View',
    (p.can_create ?? p.can_write) && 'Create',
    (p.can_update ?? p.can_write) && 'Edit',
    p.can_delete && 'Delete',
  ].filter((r): r is string => Boolean(r));
}

function permissionRow(p: Permission): ProfileRowData {
  const mod = MODULES.get(p.module_slug.toUpperCase());
  const rights = rightsOf(p);
  return {
    label: mod?.name ?? titleCase(p.module_slug.replace(/_/g, ' ')),
    value: (
      <span className="inline-flex flex-wrap justify-end gap-1">
        {rights.map((r) => (
          <Badge key={r} tone={r === 'View' ? 'neutral' : r === 'Delete' ? 'red' : 'blue'}>
            {r}
          </Badge>
        ))}
      </span>
    ),
    sub: mod?.category,
  };
}

/** The view drawer of a role, in the section layout. */
export default function RoleDrawer({
  role: r,
  onClose,
  onEdit,
  onDelete,
}: {
  role: Role;
  onClose: () => void;
  /** Left out without the right to edit. */
  onEdit?: (() => void) | undefined;
  /** Left out without the right to delete. */
  onDelete?: (() => Promise<unknown>) | undefined;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const type = r.is_system_role ? 'System' : 'Custom';
  const { isFull, modules, editable } = accessOf(r);
  const granted = (r.permissions ?? []).filter((p) => rightsOf(p).length > 0);
  const accessMain = isFull
    ? 'Full system access'
    : modules === 0
      ? 'No access'
      : plural(modules, 'module');
  const accessSub = isFull
    ? 'All modules'
    : modules === 0
      ? 'No module selected'
      : editable === 0
        ? 'View only'
        : `Can change ${editable === modules ? 'all' : editable}`;

  const attention: AttentionItem[] = [];
  if (!isFull && modules === 0) {
    attention.push({
      label: 'No module access',
      action: onEdit ? { label: 'Give access', onClick: onEdit } : undefined,
    });
  }
  if (!r.description?.trim()) {
    attention.push({
      label: 'No description',
      action: onEdit ? { label: 'Add description', onClick: onEdit } : undefined,
    });
  }

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Role"
        name={r.name}
        status={{ label: `${type} role`, active: r.is_system_role }}
        facts={[
          accessMain,
          accessSub,
          ...(r.created_at ? [`Created ${formatDate(r.created_at)}`] : []),
        ]}
        summary={{ title: r.name, lines: [`${type} role · ${accessMain}`, accessSub] }}
        attention={attention}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                Edit role
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="sd-btn is-danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </button>
            )}
          </>
        }
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Role details',
            icon: LayoutGrid,
            rows: [
              { label: 'Role name', value: <CopyableCode code={r.name} label="role name" /> },
              { label: 'Description', value: r.description?.trim(), empty: 'No description' },
              {
                label: 'Type',
                value: <Badge tone={r.is_system_role ? 'blue' : 'neutral'}>{type}</Badge>,
                sub: r.is_system_role ? 'Built into the app' : 'Added by an administrator',
              },
            ],
          },
          {
            id: 'access',
            nav: 'Access',
            title: 'Access summary',
            icon: KeyRound,
            rows: [
              { label: 'Modules it can open', value: isFull ? 'All modules' : String(modules) },
              {
                label: 'Modules it can change',
                value: isFull ? 'All modules' : String(editable),
              },
              {
                label: 'View-only modules',
                value: isFull ? 'None' : String(modules - editable),
              },
            ],
          },
          {
            id: 'permissions',
            nav: 'Permissions',
            title: `Module permissions (${isFull ? 'all' : granted.length})`,
            icon: ListChecks,
            count: isFull ? undefined : granted.length,
            rows: isFull ? [] : granted.map(permissionRow),
            children: isFull ? (
              <p className="m-0">This system role can open and change every module.</p>
            ) : granted.length === 0 ? (
              <p className="m-0">No module is given to this role yet.</p>
            ) : undefined,
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Record',
            icon: History,
            rows: [
              { label: 'Created on', value: r.created_at && formatDate(r.created_at) },
              { label: 'Added by', value: r.is_system_role ? 'The app' : 'An administrator' },
            ],
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete role?"
        message={
          <>
            <strong>{r.name}</strong> will be deleted.
          </>
        }
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('Role deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete role.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
