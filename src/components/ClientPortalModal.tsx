import { Building2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import api from '../utils/api';
import { getAppOrigin } from '../utils/appUrl';
import PortalAccountDrawer, {
  type ExistingPortalAccount,
  suggestPortalUsername,
} from './PortalAccountDrawer';
import { Field, Section } from './ui/Modal';

export interface ClientPortalUser {
  id: string;
  lab_id?: string;
  lab_name?: string;
  username?: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE';
  must_change_password?: boolean;
  last_login_at?: string | null;
  portal_token?: string;
  login_url?: string;
  /** An older account without a lab; its logins are not recorded. */
  legacy?: boolean;
  created_at: string;
}

interface AvailableLab {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  status?: string | null;
}

interface ClientPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: ClientPortalUser | null;
  /** After a change is saved: which one, so the list knows whether to load its page again. */
  onSave: (change: PortalChange) => void;
  /** Saves an edit instead of a plain PUT, e.g. so the list shows it without reloading. */
  saveUpdate?:
    | ((id: string, body: Record<string, unknown>) => Promise<{ data: Partial<ExistingPortalAccount> }>)
    | undefined;
}

export type PortalChange = 'created' | 'updated' | 'password';

export default function ClientPortalModal(props: ClientPortalModalProps) {
  if (!props.isOpen) return null;

  const instanceKey = props.user ? `edit-${props.user.id}` : 'create';
  return <ClientPortalModalBody key={instanceKey} {...props} />;
}

function ClientPortalModalBody({
  isOpen,
  onClose,
  user,
  onSave,
  saveUpdate,
}: ClientPortalModalProps) {
  // The change saved last; the drawer reports every one through onAfterMutate.
  const lastChange = useRef<PortalChange>('created');
  const [availableLabs, setAvailableLabs] = useState<AvailableLab[] | null>(null);
  const [labId, setLabId] = useState('');

  useEffect(() => {
    if (!isOpen || user) return;
    let active = true;
    api
      .get<AvailableLab[]>('client-portals/available-labs')
      .then((res) => {
        if (!active) return;
        setAvailableLabs(Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {
        if (active) setAvailableLabs([]);
      });
    return () => {
      active = false;
    };
  }, [isOpen, user]);

  const labsLoading = !user && availableLabs === null;
  const labsList = availableLabs ?? [];
  const selectedLab = labsList.find((l) => l.id === labId);
  const showDetails = Boolean(user) || Boolean(selectedLab);

  const existingAccount: ExistingPortalAccount | null = user
    ? {
        id: user.id,
        username: user.username ?? user.email ?? '',
        email: user.email ?? '',
        status: user.status,
        must_change_password: Boolean(user.must_change_password),
        last_login_at: user.last_login_at ?? null,
        created_at: user.created_at,
        ...(user.login_url ? { login_url: user.login_url } : {}),
        role: user.role,
        ...(user.lab_name ? { lab_name: user.lab_name } : {}),
      }
    : null;

  const createTopSlot = (
    <>
      {!labsLoading && labsList.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>No available Linked Labs found.</strong>
            <p className="m-0 mt-1 opacity-90">
              Every existing Linked Lab already has a Client Portal, or no Linked Labs have been
              created yet. Create a lab under <strong>Linked Labs</strong> first.
            </p>
          </div>
        </div>
      )}

      <Section title="Linked Lab">
        <Field label="Select Existing Linked Lab" required>
          <select
            className="ui-select"
            value={labId}
            onChange={(e) => setLabId(e.target.value)}
            required
            disabled={labsLoading || labsList.length === 0}
            aria-label="Linked Lab"
          >
            <option value="" disabled>
              {labsLoading ? 'Loading linked labs…' : 'Select a linked lab'}
            </option>
            {labsList.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        {selectedLab && (selectedLab.email ?? selectedLab.phone) && (
          <p className="m-0 text-xs text-slate-500" data-testid="selected-lab-contact">
            {[selectedLab.email, selectedLab.phone].filter(Boolean).join(' · ')}
          </p>
        )}
      </Section>
    </>
  );

  return (
    <PortalAccountDrawer
      isOpen={isOpen}
      onClose={onClose}
      drawerLabel="Client Portals"
      className="client-portal-drawer"
      title={existingAccount ? 'Edit Client Portal' : 'Create Client Portal'}
      subtitle={
        existingAccount
          ? `Update credentials and access status for ${existingAccount.lab_name ?? existingAccount.email}`
          : selectedLab
            ? `Set up dedicated portal credentials for ${selectedLab.name}`
            : 'Select a Linked Lab and set up dedicated portal credentials.'
      }
      existingAccount={existingAccount}
      initialExistingView="edit"
      createTopSlot={createTopSlot}
      showCreateFields={showDetails}
      seedKey={selectedLab?.id ?? ''}
      initialUsername={selectedLab ? suggestPortalUsername(selectedLab.name || 'lab') : ''}
      initialEmail={selectedLab?.email ?? ''}
      onCreateAccount={async (payload) => {
        lastChange.current = 'created';
        const res = await api<unknown>({
          method: 'POST',
          url: 'client-portals',
          data: {
            ...(labId ? { lab_id: labId } : {}),
            username: payload.username,
            email: payload.email,
            password: payload.password,
            status: 'ACTIVE',
            sendEmail: payload.sendEmail,
            portalBaseUrl: getAppOrigin(),
          },
        });
        return res.data;
      }}
      onUpdateAccount={async (payload) => {
        if (!user) return;
        lastChange.current = 'updated';
        const data = {
          ...(user.lab_id ? { lab_id: user.lab_id } : {}),
          username: payload.username,
          email: payload.email,
          status: payload.status,
          portalBaseUrl: getAppOrigin(),
        };
        const res = saveUpdate
          ? await saveUpdate(user.id, data)
          : await api<Partial<ExistingPortalAccount>>({
              method: 'PUT',
              url: `client-portals/${user.id}`,
              data,
            });
        return res.data;
      }}
      onResetPassword={async (payload) => {
        if (!user) return;
        lastChange.current = 'password';
        const res = await api.post<unknown>(`client-portals/${user.id}/reset-password`, {
          newPassword: payload.newPassword,
          sendEmail: payload.sendEmail,
          portalBaseUrl: getAppOrigin(),
        });
        return res.data;
      }}
      onResendInvite={async () => {
        if (!user) return;
        const res = await api.post<unknown>(`client-portals/${user.id}/resend-invite`, {
          portalBaseUrl: getAppOrigin(),
        });
        return res.data;
      }}
      onAfterMutate={() => onSave(lastChange.current)}
    />
  );
}
