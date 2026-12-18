import api from '../utils/api';
import { getAppOrigin } from '../utils/appUrl';
import PortalAccountDrawer, {
  type ExistingPortalAccount,
  suggestPortalUsername,
} from './PortalAccountDrawer';

export interface LabWithPortal {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  portal_account?:
    | {
        id: string;
        username: string;
        email: string;
        status: string;
        must_change_password: boolean;
        last_login_at?: string | null;
        created_at: string;
      }
    | null
    | undefined;
}

interface CreateLabPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  lab: LabWithPortal | null;
  onSuccess: () => void;
}

export default function CreateLabPortalModal({
  isOpen,
  onClose,
  lab,
  onSuccess,
}: CreateLabPortalModalProps) {
  if (!lab) return null;

  const existingAccount: ExistingPortalAccount | null = lab.portal_account
    ? {
        ...lab.portal_account,
        lab_name: lab.name,
      }
    : null;

  return (
    <PortalAccountDrawer
      isOpen={isOpen}
      onClose={onClose}
      drawerLabel="Linked Labs"
      className="lab-portal-drawer"
      title={existingAccount ? 'Lab Client Portal Details' : 'Create Lab Client Portal'}
      subtitle={
        existingAccount
          ? `Manage access and credentials for ${lab.name}`
          : `Set up dedicated portal credentials for ${lab.name}`
      }
      existingAccount={existingAccount}
      seedKey={lab.id}
      initialUsername={suggestPortalUsername(lab.name || 'lab')}
      initialEmail={lab.email ?? ''}
      onCreateAccount={async (payload) => {
        const res = await api.post<unknown>(`labs/${lab.id}/portal-account`, {
          username: payload.username,
          email: payload.email,
          password: payload.password,
          sendEmail: payload.sendEmail,
          portalBaseUrl: getAppOrigin(),
        });
        return res.data;
      }}
      onUpdateAccount={async (payload) => {
        const res = await api.put<{ account?: Partial<ExistingPortalAccount> }>(
          `labs/${lab.id}/portal-account`,
          {
            username: payload.username,
            email: payload.email,
            status: payload.status,
            portalBaseUrl: getAppOrigin(),
          },
        );
        return res.data?.account;
      }}
      onResetPassword={async (payload) => {
        const res = await api.post<unknown>(`labs/${lab.id}/portal-account/reset-password`, {
          newPassword: payload.newPassword,
          sendEmail: payload.sendEmail,
          portalBaseUrl: getAppOrigin(),
        });
        return res.data;
      }}
      onResendInvite={async () => {
        const res = await api.post<unknown>(`labs/${lab.id}/portal-account/resend-invite`, {
          portalBaseUrl: getAppOrigin(),
        });
        return res.data;
      }}
      onAfterMutate={onSuccess}
    />
  );
}
