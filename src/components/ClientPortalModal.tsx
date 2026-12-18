import { App } from 'antd';
import { Building2, Copy, Mail, Send, Sparkles } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import api from '../utils/api';
import { getAppOrigin, getClientPortalLoginUrl } from '../utils/appUrl';
import { noSpaceEmailHandlers } from '../utils/emailInput';
import { getErrorMessage } from '../utils/errors';
import { Field, Modal, Section, StatusSegment } from './ui/Modal';
import { Alert } from './ui/primitives';

export interface ClientPortalUser {
  id: string;
  lab_id?: string;
  lab_name?: string;
  username?: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE';
  portal_token?: string;
  login_url?: string;
  last_login_at?: string | null;
  /** An older account without a lab; its logins are not recorded. */
  legacy?: boolean;
  created_at: string;
}

interface AvailableLab {
  id: string;
  name: string;
  email?: string | null;
}

interface ClientPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: ClientPortalUser | null;
  onSave: () => void;
}

function suggestUsername(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
}

export default function ClientPortalModal({ isOpen, onClose, user, onSave }: ClientPortalModalProps) {
  const { message } = App.useApp();

  const [availableLabs, setAvailableLabs] = useState<AvailableLab[]>([]);
  const [labsLoading, setLabsLoading] = useState(false);
  const [labId, setLabId] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || user) return;
    let active = true;
    setLabsLoading(true);
    void api
      .get<AvailableLab[]>('client-portals/available-labs')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setAvailableLabs(list);
        if (list.length > 0 && list[0]) {
          setLabId(list[0].id);
          setUsername(suggestUsername(list[0].name || 'lab'));
          setEmail(list[0].email || '');
        } else {
          setLabId('');
          setUsername('');
          setEmail('');
        }
      })
      .catch(() => {
        if (active) setAvailableLabs([]);
      })
      .finally(() => {
        if (active) setLabsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, user]);

  useEffect(() => {
    if (user) {
      setLabId(user.lab_id || '');
      setUsername(user.username || user.email || '');
      setEmail(user.email || '');
      setPassword('');
      setStatus(user.status);
    } else {
      setPassword('');
      setStatus('ACTIVE');
    }
    setError('');
  }, [user, isOpen]);

  const handleSelectLab = (selectedId: string) => {
    setLabId(selectedId);
    const chosen = availableLabs.find((l) => l.id === selectedId);
    if (chosen) {
      setUsername(suggestUsername(chosen.name || 'lab'));
      setEmail(chosen.email || '');
    }
  };

  const uniquePortalUrl = user?.login_url || getClientPortalLoginUrl();

  const handleCopyLink = () => {
    void navigator.clipboard.writeText(uniquePortalUrl);
    void message.success('Client Portal login link copied to clipboard!');
  };

  const handleResendInvite = async () => {
    if (!user) return;
    setResending(true);
    try {
      await api.post(`client-portals/${user.id}/resend-invite`, {
        portalBaseUrl: getAppOrigin(),
      });
      void message.success(`Invitation email with portal login link resent to ${user.email}`);
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to resend invite email.'));
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user && !labId) {
      setError('Please select an existing Linked Lab first.');
      return;
    }
    if (!username.trim() || username.trim().length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!user && (!password || password.length < 6)) {
      setError('Password must be at least 6 characters when creating a new portal.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const url = user ? `client-portals/${user.id}` : `client-portals`;
      const method = user ? 'PUT' : 'POST';

      await api({
        method,
        url,
        data: {
          ...(labId ? { lab_id: labId } : {}),
          username: username.trim(),
          email: cleanEmail,
          password: password || undefined,
          status,
          portalBaseUrl: getAppOrigin(),
        },
      });

      if (!user) {
        void message.success(`Client portal created for linked lab! Link sent to ${cleanEmail}`);
      } else {
        void message.success('Client portal account updated successfully.');
      }

      onSave();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to save portal credential.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      variant="drawer"
      title={user ? 'Edit Linked Lab Client Portal' : 'Create Client Portal for Linked Lab'}
      description="Client portals are directly linked to existing Linked Labs created under the Linked Labs module."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="ui-modal-form" autoComplete="off">
        <div className="ui-modal-body">
          {error && <Alert>{error}</Alert>}

          {!user && !labsLoading && availableLabs.length === 0 && (
            <div className="mb-4 p-3 bg-amber-50 text-amber-800 border border-amber-200 rounded text-sm flex items-start gap-2">
              <Building2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <div>
                <strong>No available Linked Labs found.</strong>
                <p className="mt-1 opacity-90 m-0">
                  Every existing Linked Lab already has a Client Portal, or no Linked Labs have been created yet. Create a lab under <strong>Linked Labs</strong> first.
                </p>
              </div>
            </div>
          )}

          {user && (
            <div className="mb-4 p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-blue-600" />
                  Client Portal Login Link
                </span>
                <button
                  type="button"
                  onClick={handleResendInvite}
                  disabled={resending}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer"
                >
                  <Send size={12} />
                  <span>{resending ? 'Sending…' : 'Resend Email'}</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={uniquePortalUrl}
                  className="w-full min-w-0 text-xs font-mono bg-white border border-blue-200 rounded px-2.5 py-1.5 text-gray-700 select-all"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  title="Copy link"
                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer"
                >
                  <Copy size={13} />
                  <span>Copy</span>
                </button>
              </div>
            </div>
          )}

          <Section title="Linked Lab">
            {user ? (
              <Field label="Lab Name">
                <input
                  className="ui-input bg-slate-50"
                  type="text"
                  value={user.lab_name || 'Linked Lab'}
                  readOnly
                />
              </Field>
            ) : (
              <Field label="Select Existing Linked Lab" required>
                <select
                  className="ui-select"
                  value={labId}
                  onChange={(e) => handleSelectLab(e.target.value)}
                  required
                  disabled={labsLoading || availableLabs.length === 0}
                >
                  {availableLabs.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </Section>

          <Section title="Lab Portal Credentials">
            <Field label="Portal Username" required>
              <input
                className="ui-input"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                required
                placeholder="lab_username"
                autoComplete="off"
              />
            </Field>
            <Field label="Email Address" required>
              <input
                className="ui-input"
                type="email"
                value={email}
                {...noSpaceEmailHandlers(setEmail)}
                required
                placeholder="lab@example.com"
                autoComplete="off"
              />
            </Field>
            <Field
              label="Password"
              required={!user}
              {...(user ? { hint: 'Leave blank to keep the current password.' } : {})}
            >
              <input
                className="ui-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!user}
                placeholder={user ? '••••••••' : 'Minimum 6 characters'}
                autoComplete="new-password"
              />
            </Field>

            {!user && (
              <div className="mt-2 p-2.5 bg-blue-50/70 border border-blue-200/60 rounded text-xs text-blue-800 flex items-start gap-2">
                <Mail size={15} className="flex-shrink-0 text-blue-600 mt-0.5" />
                <span>
                  Creates the dedicated Lab Client Portal credential for the selected Linked Lab and sends login details via email.
                </span>
              </div>
            )}
          </Section>

          <Section title="Portal Status">
            <Field label="Status">
              <StatusSegment value={status} onChange={setStatus} />
            </Field>
          </Section>
        </div>

        <div className="ui-modal-foot">
          <button type="button" onClick={onClose} className="ui-btn">
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || (!user && availableLabs.length === 0)}
            className="ui-btn ui-btn-primary"
          >
            {loading ? 'Saving…' : user ? 'Save changes' : 'Create & Send Invite'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
