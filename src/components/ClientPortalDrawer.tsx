import { App } from 'antd';
import { History, KeyRound, LayoutGrid } from 'lucide-react';
import { useState } from 'react';

import { filled, formatDate, timeAgo } from '../lib/format';
import { getErrorMessage } from '../utils/errors';
import type { ClientPortalUser } from './ClientPortalModal';
import { CopyableCode } from './ui/CopyableCode';
import { ConfirmDialog } from './ui/Modal';
import { StatusDot } from './ui/primitives';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

/** The view drawer of a Client Portal login, in the section layout. */
export default function ClientPortalDrawer({
  portal: u,
  name,
  role,
  loginUrl,
  loginLabel,
  onClose,
  onCopyLink,
  onOpenLogin,
  onResend,
  onEdit,
  onDelete,
  deleteWarning,
}: {
  portal: ClientPortalUser;
  name: string;
  role: string;
  loginUrl: string;
  /** "Has logged in", "Never logged in" or "Not recorded". */
  loginLabel: string;
  onClose: () => void;
  onCopyLink: () => void;
  onOpenLogin: () => void;
  /** Left out without the right to edit. */
  onResend?: (() => void) | undefined;
  /** Left out without the right to edit. */
  onEdit?: (() => void) | undefined;
  /** Left out without the right to delete. */
  onDelete?: (() => Promise<unknown>) | undefined;
  deleteWarning: string;
}) {
  const { message } = App.useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isActive = u.status === 'ACTIVE';
  const lastLogin = u.last_login_at ? `Last login ${timeAgo(u.last_login_at)}` : loginLabel;

  const attention: AttentionItem[] = [];
  if (!isActive) {
    attention.push({
      label: 'Portal is inactive',
      action: onEdit ? { label: 'Activate', onClick: onEdit } : undefined,
    });
  }
  if (!u.lab_id && !u.lab_name) {
    attention.push({
      label: 'No linked lab',
      action: onEdit ? { label: 'Link a lab', onClick: onEdit } : undefined,
    });
  }
  if (!u.last_login_at && !u.legacy) {
    attention.push({
      label: 'Never logged in',
      action: onResend ? { label: 'Resend invitation', onClick: onResend } : undefined,
    });
  }

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Client portal"
        name={name}
        status={{ label: isActive ? 'Active' : 'Inactive', active: isActive }}
        facts={[filled(u.username) ?? u.email, role, lastLogin]}
        summary={{
          title: name,
          lines: [`${role} · ${isActive ? 'Active' : 'Inactive'}`, lastLogin],
        }}
        attention={attention}
        actions={
          <>
            {onEdit && (
              <button type="button" className="sd-btn is-primary" onClick={onEdit}>
                Edit portal
              </button>
            )}
            <button type="button" className="sd-btn" onClick={onCopyLink}>
              Copy login link
            </button>
            {onResend && (
              <button type="button" className="sd-btn" onClick={onResend}>
                Resend invitation
              </button>
            )}
            <button
              type="button"
              className="sd-btn"
              title="Open the login page in a new tab"
              onClick={onOpenLogin}
            >
              Open login page
            </button>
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
            title: 'Portal details',
            icon: LayoutGrid,
            rows: [
              { label: 'Linked lab', value: filled(u.lab_name), empty: 'No linked lab' },
              { label: 'Email', value: <CopyableCode code={u.email} label="email" /> },
              {
                label: 'Username',
                value: filled(u.username) && (
                  <CopyableCode code={u.username ?? ''} label="username" />
                ),
                empty: 'No username',
              },
              { label: 'Role', value: role },
            ],
          },
          {
            id: 'login',
            nav: 'Login',
            title: 'Login',
            icon: KeyRound,
            rows: [
              {
                label: 'Login link',
                value: <CopyableCode code={loginUrl} label="login link" />,
              },
              {
                label: 'Last login',
                value: u.last_login_at ? formatDate(u.last_login_at) : null,
                sub: u.last_login_at ? timeAgo(u.last_login_at) : undefined,
                empty: loginLabel,
              },
              {
                label: 'Password',
                value: u.must_change_password
                  ? 'To be changed at the first login'
                  : 'Set by the lab',
              },
            ],
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Status & changes',
            icon: History,
            rows: [
              { label: 'Status', value: <StatusDot active={isActive} /> },
              { label: 'Created on', value: formatDate(u.created_at) },
              { label: 'Portal ID', value: <CopyableCode code={u.id} label="portal ID" /> },
            ],
          },
        ]}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete portal access?"
        message={
          <>
            The Client Portal login of <strong>{name}</strong> will be deleted.
          </>
        }
        warning={deleteWarning}
        onConfirm={async () => {
          try {
            await onDelete?.();
            void message.success('Portal access deleted');
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            void message.error(getErrorMessage(err, 'Failed to delete portal access.'));
            setConfirmDelete(false);
          }
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  );
}
