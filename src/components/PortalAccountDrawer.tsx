import { App } from 'antd';
import { Copy, KeyRound, Mail, Pencil, RefreshCw, Send, ShieldCheck, User } from 'lucide-react';
import React, { useRef, useState } from 'react';

import {
  actionWithEmailNotice,
  type Notice,
  readEmailDelivery,
  resendNotice,
} from '../lib/emailDelivery';
import { getClientPortalLoginUrl } from '../utils/appUrl';
import { noSpaceEmailHandlers } from '../utils/emailInput';
import { getErrorMessage } from '../utils/errors';
import { Drawer } from './ui/Drawer';
import { Field, Section, StatusSegment, SwitchRow } from './ui/Modal';
import { Alert, Badge } from './ui/primitives';

export interface ExistingPortalAccount {
  id: string;
  username: string;
  email: string;
  status: string;
  must_change_password: boolean;
  last_login_at?: string | null;
  created_at: string;
  login_url?: string;
  role?: string;
  lab_name?: string;
}

export function generateSecurePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let pwd = '';
  for (let i = 0; i < 10; i++) {
    pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pwd;
}

export function suggestPortalUsername(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
}

export interface PortalAccountDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  drawerLabel: string;
  className?: string;
  title: string;
  subtitle: string;
  existingAccount: ExistingPortalAccount | null;
  /** 'manage' opens the overview/details view first; 'edit' opens the edit form directly. */
  initialExistingView?: 'manage' | 'edit';
  /** Optional top section rendered in create mode (e.g. Linked Lab selector in Client Portals). */
  createTopSlot?: React.ReactNode;
  /** Whether the credential & access sections should be shown/submittable in create mode. */
  showCreateFields?: boolean;
  /** Seed values when opening create mode or switching the selected lab. */
  seedKey?: string;
  initialUsername?: string;
  initialEmail?: string;
  onCreateAccount: (payload: {
    username: string;
    email: string;
    password: string;
    sendEmail: boolean;
  }) => Promise<unknown>;
  onUpdateAccount: (payload: {
    username: string;
    email: string;
    status: 'ACTIVE' | 'INACTIVE';
  }) => Promise<Partial<ExistingPortalAccount> | void>;
  /** Each resolves to the response body, which says what happened to the email. */
  onResetPassword: (payload: { newPassword: string; sendEmail: boolean }) => Promise<unknown>;
  onResendInvite: () => Promise<unknown>;
  onAfterMutate?: () => void;
}

export default function PortalAccountDrawer(props: PortalAccountDrawerProps) {
  if (!props.isOpen) return null;

  const instanceKey = props.existingAccount
    ? `${props.initialExistingView ?? 'manage'}-${props.existingAccount.id}-${props.existingAccount.username}-${props.existingAccount.email}-${props.existingAccount.status}-${String(props.existingAccount.must_change_password)}`
    : `create-${props.seedKey ?? ''}`;

  return <PortalAccountDrawerBody key={instanceKey} {...props} />;
}

function PortalAccountDrawerBody({
  isOpen,
  onClose,
  drawerLabel,
  className = 'lab-portal-drawer',
  title,
  subtitle,
  existingAccount,
  initialExistingView = 'manage',
  createTopSlot,
  showCreateFields = true,
  initialUsername = '',
  initialEmail = '',
  onCreateAccount,
  onUpdateAccount,
  onResetPassword,
  onResendInvite,
  onAfterMutate,
}: PortalAccountDrawerProps) {
  const { message } = App.useApp();

  // Create form state
  const [username, setUsername] = useState(initialUsername);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(() => generateSecurePassword());
  const [sendEmail, setSendEmail] = useState(true);

  // Manage / overview state (kept responsive immediately after inline updates/resets)
  const [accountView, setAccountView] = useState<ExistingPortalAccount | null>(existingAccount);

  // Reset password state
  const [showResetSection, setShowResetSection] = useState(false);
  const [newPassword, setNewPassword] = useState(() => generateSecurePassword());

  // Edit details state
  const [showEditSection, setShowEditSection] = useState(false);
  const [editUsername, setEditUsername] = useState(
    (existingAccount?.username?.trim() ? existingAccount.username : existingAccount?.email) ?? '',
  );
  const [editEmail, setEditEmail] = useState(existingAccount?.email ?? '');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'INACTIVE'>(
    existingAccount?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
  );

  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  const isDirectEditMode = Boolean(accountView) && initialExistingView === 'edit';
  const portalLoginUrl = accountView?.login_url ?? getClientPortalLoginUrl();

  const notifySuccess = (text: string) => {
    Promise.resolve(message.success(text)).catch(() => undefined);
  };
  const notify = ({ type, text }: Notice) => {
    Promise.resolve(message[type](text)).catch(() => undefined);
  };

  const copyToClipboard = (text: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    notifySuccess(`${label} copied to clipboard!`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submittingRef.current || !showCreateFields) return;
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (cleanUsername.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (!cleanEmail.includes('@')) {
      setError('A valid email address is required.');
      return;
    }
    if (cleanPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setError('');

    try {
      const created = await onCreateAccount({
        username: cleanUsername,
        email: cleanEmail,
        password: cleanPassword,
        sendEmail,
      });

      notify(
        actionWithEmailNotice(
          'Client portal created',
          'invitation email',
          sendEmail ? readEmailDelivery(created) : 'not_requested',
        ),
      );
      onAfterMutate?.();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create client portal account.'));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    const cleanNewPassword = newPassword.trim();
    if (cleanNewPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    setActionLoading(true);
    setError('');

    try {
      const reset = await onResetPassword({ newPassword: cleanNewPassword, sendEmail: true });
      setAccountView((prev) => (prev ? { ...prev, must_change_password: true } : prev));
      notify(
        actionWithEmailNotice('Password reset', 'login details email', readEmailDelivery(reset)),
      );
      setShowResetSection(false);
      onAfterMutate?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = editUsername.trim();
    const cleanEmail = editEmail.trim().toLowerCase();

    if (cleanUsername.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (!cleanEmail.includes('@')) {
      setError('A valid email address is required.');
      return;
    }

    setActionLoading(true);
    setError('');

    try {
      const updated = await onUpdateAccount({
        username: cleanUsername,
        email: cleanEmail,
        status: editStatus,
      });
      setAccountView((prev) =>
        prev
          ? {
              ...prev,
              username: updated?.username ?? cleanUsername.toLowerCase(),
              email: updated?.email ?? cleanEmail,
              status: updated?.status ?? editStatus,
            }
          : prev,
      );
      notifySuccess('Client portal account updated successfully.');
      onAfterMutate?.();
      if (isDirectEditMode) {
        onClose();
      } else {
        setShowEditSection(false);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update client portal account.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleResendInvite = async () => {
    setActionLoading(true);
    setError('');

    try {
      const notice = resendNotice(readEmailDelivery(await onResendInvite()));
      if (notice.type === 'error') setError(notice.text);
      else notify(notice);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to resend invitation email.'));
    } finally {
      setActionLoading(false);
    }
  };

  const openEditSection = () => {
    if (!accountView) return;
    setEditUsername(accountView.username || accountView.email || '');
    setEditEmail(accountView.email || '');
    setEditStatus(accountView.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE');
    setShowResetSection(false);
    setShowEditSection(true);
    setError('');
  };

  const openResetSection = () => {
    setNewPassword(generateSecurePassword());
    setShowEditSection(false);
    setShowResetSection(true);
    setError('');
  };

  const renderResetPasswordBox = () => (
    <div
      style={{
        border: '1px solid var(--ui-border)',
        borderRadius: '10px',
        padding: '14px',
        background: 'var(--ui-surface-2)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div>
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ui-text)' }}>
          Generate & Send New Password
        </div>
        <div style={{ fontSize: '12px', color: 'var(--ui-muted)', marginTop: '2px' }}>
          A new temporary password will be generated and emailed to {accountView?.email}.
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <div className="ui-input-icon" style={{ flex: 1, minWidth: 0 }}>
          <KeyRound size={15} />
          <input
            type="text"
            aria-label="New temporary password"
            className="ui-input"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              fontWeight: 600,
            }}
          />
        </div>
        <button
          type="button"
          className="ui-btn"
          onClick={() => setNewPassword(generateSecurePassword())}
          title="Regenerate"
          aria-label="Regenerate temporary password"
        >
          <RefreshCw size={13} />
        </button>
        <button
          type="button"
          className="ui-btn"
          onClick={() => copyToClipboard(newPassword, 'Password')}
          title="Copy"
          aria-label="Copy temporary password"
        >
          <Copy size={13} />
        </button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '8px' }}>
        <button
          type="button"
          className="ui-btn ui-btn-sm"
          onClick={() => setShowResetSection(false)}
          disabled={actionLoading}
        >
          Cancel
        </button>
        <button
          type="button"
          className="ui-btn ui-btn-sm ui-btn-primary"
          onClick={() => {
            handleResetPassword().catch(() => undefined);
          }}
          disabled={actionLoading}
        >
          {actionLoading ? 'Updating…' : 'Confirm & Send Email'}
        </button>
      </div>
    </div>
  );

  const directEditFooter = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div>
        <button
          type="button"
          className="ui-btn"
          onClick={() => {
            handleResendInvite().catch(() => undefined);
          }}
          disabled={actionLoading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Send size={13} />
          <span>{actionLoading ? 'Sending…' : 'Resend Login Link'}</span>
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onClose} disabled={actionLoading} className="ui-btn">
          Cancel
        </button>
        <button
          type="submit"
          form="client-portal-edit-form"
          disabled={actionLoading}
          className="ui-btn ui-btn-primary"
        >
          {actionLoading ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </div>
  );

  const existingAccountFooter = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div>
        <button
          type="button"
          className="ui-btn"
          onClick={() => {
            handleResendInvite().catch(() => undefined);
          }}
          disabled={actionLoading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Send size={13} />
          <span>{actionLoading ? 'Sending…' : 'Resend Login Link'}</span>
        </button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {!showEditSection && !showResetSection && (
          <>
            <button
              type="button"
              className="ui-btn"
              onClick={openEditSection}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Pencil size={13} />
              <span>Edit Details</span>
            </button>
            <button
              type="button"
              className="ui-btn"
              onClick={openResetSection}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <KeyRound size={13} />
              <span>Reset Password</span>
            </button>
          </>
        )}
        <button type="button" onClick={onClose} className="ui-btn ui-btn-primary">
          Done
        </button>
      </div>
    </div>
  );

  const createAccountFooter = (
    <div className="flex w-full items-center justify-end gap-2">
      <button type="button" onClick={onClose} disabled={loading} className="ui-btn">
        Cancel
      </button>
      <button
        type="submit"
        form="lab-portal-create-form"
        disabled={loading || !showCreateFields}
        className="ui-btn ui-btn-primary"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
      >
        {loading ? (
          'Creating…'
        ) : (
          <>
            <ShieldCheck size={14} />
            <span>Create Portal</span>
          </>
        )}
      </button>
    </div>
  );

  const isActive = accountView?.status === 'ACTIVE';

  const footer = accountView
    ? isDirectEditMode
      ? directEditFooter
      : existingAccountFooter
    : createAccountFooter;

  return (
    <Drawer
      open={isOpen}
      onClose={loading || actionLoading ? () => undefined : onClose}
      size="md"
      className={className}
      label={drawerLabel}
      icon={<ShieldCheck size={20} />}
      title={title}
      subtitle={subtitle}
      footer={footer}
    >
      {accountView ? (
        isDirectEditMode ? (
          /* ── Direct Edit Mode (Client Portals Edit button) ── */
          <form
            id="client-portal-edit-form"
            onSubmit={(e) => {
              handleSaveDetails(e).catch(() => undefined);
            }}
            autoComplete="off"
          >
            <div className="flex flex-col gap-4">
              {error && <Alert>{error}</Alert>}

              {accountView.lab_name && (
                <Section title="Linked Lab">
                  <Field label="Lab Name">
                    <input
                      className="ui-input bg-slate-50"
                      type="text"
                      value={accountView.lab_name}
                      readOnly
                    />
                  </Field>
                </Section>
              )}

              <Section title="Account Credentials">
                <Field
                  label="Portal username"
                  required
                  hint="The laboratory will use this username to sign into their portal."
                >
                  <div className="ui-input-icon">
                    <User size={15} />
                    <input
                      type="text"
                      required
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value.replace(/\s+/g, ''))}
                      placeholder="e.g. city_center_lab"
                      className="ui-input"
                      autoComplete="off"
                    />
                  </div>
                </Field>

                <Field
                  label="Registered email"
                  required
                  hint="Login credentials and portal updates will be sent to this email."
                >
                  <div className="ui-input-icon">
                    <Mail size={15} />
                    <input
                      type="email"
                      required
                      value={editEmail}
                      {...noSpaceEmailHandlers(setEditEmail)}
                      placeholder="lab@example.com"
                      className="ui-input"
                      autoComplete="off"
                    />
                  </div>
                </Field>

                <Field label="Status">
                  <StatusSegment value={editStatus} onChange={setEditStatus} />
                </Field>
              </Section>

              <Section title="Password Security">
                <div
                  style={{
                    border: '1px solid var(--ui-border)',
                    borderRadius: '10px',
                    padding: '12px 14px',
                    background: 'var(--ui-surface-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-600">Password Status:</span>
                    <Badge tone={accountView.must_change_password ? 'amber' : 'green'}>
                      {accountView.must_change_password ? 'Change Required' : 'Active'}
                    </Badge>
                  </div>
                  {!showResetSection && (
                    <button
                      type="button"
                      className="ui-btn ui-btn-sm"
                      onClick={openResetSection}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <KeyRound size={13} />
                      <span>Reset Password</span>
                    </button>
                  )}
                </div>

                {showResetSection && renderResetPasswordBox()}
              </Section>
            </div>
          </form>
        ) : (
          /* ── Manage / Details Mode (Linked Labs Manage button) ── */
          <div>
            <div className="flex flex-col gap-4">
              {error && <Alert>{error}</Alert>}

              <Section title="Account Overview">
                <div
                  style={{
                    border: '1px solid var(--ui-border)',
                    borderRadius: '10px',
                    background: 'var(--ui-surface-2)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <ShieldCheck
                        size={18}
                        style={{ color: isActive ? 'var(--ui-primary)' : 'var(--ui-muted)' }}
                      />
                      <span
                        style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--ui-text)' }}
                      >
                        {isActive ? 'Portal Account Active' : 'Portal Account Inactive'}
                      </span>
                    </div>
                    <Badge tone={isActive ? 'green' : 'amber'}>{accountView.status}</Badge>
                  </div>

                  <div className="ui-grid-2" style={{ gap: '14px', fontSize: '12.5px' }}>
                    {accountView.lab_name && (
                      <div>
                        <span
                          style={{
                            color: 'var(--ui-muted)',
                            display: 'block',
                            fontSize: '11.5px',
                            marginBottom: '2px',
                          }}
                        >
                          Linked Lab
                        </span>
                        <span style={{ fontWeight: 600, color: 'var(--ui-text)' }}>
                          {accountView.lab_name}
                        </span>
                      </div>
                    )}
                    <div>
                      <span
                        style={{
                          color: 'var(--ui-muted)',
                          display: 'block',
                          fontSize: '11.5px',
                          marginBottom: '2px',
                        }}
                      >
                        Portal Username
                      </span>
                      <span
                        style={{
                          fontFamily:
                            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                          fontWeight: 600,
                          color: 'var(--ui-text)',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {accountView.username}
                      </span>
                    </div>
                    <div>
                      <span
                        style={{
                          color: 'var(--ui-muted)',
                          display: 'block',
                          fontSize: '11.5px',
                          marginBottom: '2px',
                        }}
                      >
                        Registered Email
                      </span>
                      <span
                        style={{
                          color: 'var(--ui-text)',
                          fontWeight: 500,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {accountView.email}
                      </span>
                    </div>
                    <div>
                      <span
                        style={{
                          color: 'var(--ui-muted)',
                          display: 'block',
                          fontSize: '11.5px',
                          marginBottom: '2px',
                        }}
                      >
                        Created Date
                      </span>
                      <span style={{ color: 'var(--ui-text-2)' }}>
                        {new Date(accountView.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div>
                      <span
                        style={{
                          color: 'var(--ui-muted)',
                          display: 'block',
                          fontSize: '11.5px',
                          marginBottom: '2px',
                        }}
                      >
                        Password Status
                      </span>
                      <Badge tone={accountView.must_change_password ? 'amber' : 'green'}>
                        {accountView.must_change_password ? 'Change Required' : 'Active'}
                      </Badge>
                    </div>
                  </div>
                </div>
              </Section>

              {showEditSection && (
                <Section title="Edit Account Details">
                  <form
                    onSubmit={(e) => {
                      handleSaveDetails(e).catch(() => undefined);
                    }}
                    style={{
                      border: '1px solid var(--ui-border)',
                      borderRadius: '10px',
                      padding: '14px',
                      background: 'var(--ui-surface-2)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                    autoComplete="off"
                  >
                    <Field
                      label="Portal username"
                      required
                      hint="The laboratory will use this username to sign into their portal."
                    >
                      <div className="ui-input-icon">
                        <User size={15} />
                        <input
                          type="text"
                          required
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value.replace(/\s+/g, ''))}
                          placeholder="e.g. city_center_lab"
                          className="ui-input"
                          autoComplete="off"
                        />
                      </div>
                    </Field>

                    <Field
                      label="Registered email"
                      required
                      hint="Login credentials and portal updates will be sent to this email."
                    >
                      <div className="ui-input-icon">
                        <Mail size={15} />
                        <input
                          type="email"
                          required
                          value={editEmail}
                          {...noSpaceEmailHandlers(setEditEmail)}
                          placeholder="lab@example.com"
                          className="ui-input"
                          autoComplete="off"
                        />
                      </div>
                    </Field>

                    <Field label="Status">
                      <StatusSegment value={editStatus} onChange={setEditStatus} />
                    </Field>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        className="ui-btn ui-btn-sm"
                        onClick={() => setShowEditSection(false)}
                        disabled={actionLoading}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="ui-btn ui-btn-sm ui-btn-primary"
                        disabled={actionLoading}
                      >
                        {actionLoading ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                </Section>
              )}

              <Section title="Portal Access">
                <Field
                  label="Dedicated portal login URL"
                  hint="Share this link with laboratory staff to sign in."
                >
                  <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <input
                      type="text"
                      readOnly
                      value={portalLoginUrl}
                      className="ui-input"
                      style={{
                        flex: '1 1 100%',
                        minWidth: 0,
                        fontFamily:
                          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                        fontSize: '12.5px',
                        background: 'var(--ui-surface-2)',
                        color: 'var(--ui-text-2)',
                      }}
                    />
                    <button
                      type="button"
                      className="ui-btn w-full justify-center sm:w-auto"
                      onClick={() => copyToClipboard(portalLoginUrl, 'Portal Login URL')}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Copy size={13} />
                      <span>Copy link</span>
                    </button>
                  </div>
                </Field>

                {showResetSection && renderResetPasswordBox()}
              </Section>
            </div>
          </div>
        )
      ) : (
        /* ── Create New Portal Account Form ── */
        <form
          id="lab-portal-create-form"
          onSubmit={(e) => {
            handleCreate(e).catch(() => undefined);
          }}
          autoComplete="off"
        >
          <div className="flex flex-col gap-4">
            {error && <Alert>{error}</Alert>}

            {createTopSlot}

            {showCreateFields && (
              <>
                <Section title="Account Credentials">
                  <Field
                    label="Portal username"
                    required
                    hint="The laboratory will use this username to sign into their portal."
                  >
                    <div className="ui-input-icon">
                      <User size={15} />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                        placeholder="e.g. city_center_lab"
                        className="ui-input"
                        autoComplete="off"
                      />
                    </div>
                  </Field>

                  <Field
                    label="Registered email"
                    required
                    hint="Login credentials and portal updates will be sent to this email."
                  >
                    <div className="ui-input-icon">
                      <Mail size={15} />
                      <input
                        type="email"
                        required
                        value={email}
                        {...noSpaceEmailHandlers(setEmail)}
                        placeholder="lab@example.com"
                        className="ui-input"
                        autoComplete="off"
                      />
                    </div>
                  </Field>

                  <Field
                    label="Auto-generated password"
                    required
                    hint="User will be prompted to change this password on their first login."
                  >
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <div className="ui-input-icon" style={{ flex: '1 1 100%', minWidth: 0 }}>
                        <KeyRound size={15} />
                        <input
                          type="text"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="ui-input"
                          style={{
                            fontFamily:
                              'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                            fontWeight: 600,
                            letterSpacing: '0.04em',
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setPassword(generateSecurePassword())}
                        className="ui-btn flex-1 justify-center sm:flex-none"
                        title="Generate another password"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <RefreshCw size={13} />
                        <span>Regenerate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(password, 'Password')}
                        className="ui-btn flex-1 justify-center sm:flex-none"
                        title="Copy password"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Copy size={13} />
                        <span>Copy</span>
                      </button>
                    </div>
                  </Field>
                </Section>

                <Section title="Access & Notification">
                  <Field
                    label="Dedicated portal login URL"
                    hint="Share this URL with the laboratory staff."
                  >
                    <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                      <input
                        type="text"
                        readOnly
                        value={portalLoginUrl}
                        className="ui-input"
                        style={{
                          flex: '1 1 100%',
                          minWidth: 0,
                          fontFamily:
                            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                          fontSize: '12.5px',
                          background: 'var(--ui-surface-2)',
                          color: 'var(--ui-text-2)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(portalLoginUrl, 'Portal Login URL')}
                        className="ui-btn w-full justify-center sm:w-auto"
                        title="Copy Link"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Copy size={13} />
                        <span>Copy link</span>
                      </button>
                    </div>
                  </Field>

                  <SwitchRow
                    checked={sendEmail}
                    onChange={setSendEmail}
                    title="Send login instructions via email"
                    description={`Email the portal URL and temporary credentials to ${email || 'the laboratory'}`}
                  />
                </Section>
              </>
            )}
          </div>
        </form>
      )}
    </Drawer>
  );
}
