import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import React, { type ReactNode } from 'react';
import { useInRouterContext, useNavigate } from 'react-router';

export type LinkableRole = 'DOCTOR' | 'PATIENT';

export function buildUserAccountsReturnUrl(
  role: LinkableRole,
  returnPath: string,
): string {
  const params = new URLSearchParams({
    create: 'true',
    role,
    returnTo: returnPath,
  });
  return `/users?${params.toString()}`;
}

export function validateRequiredUserAccountLink(
  userAccountId: string,
  availableCount: number,
  roleLabel: 'Doctor' | 'Patient',
  entityLabel: 'doctor' | 'patient',
): string | undefined {
  if (availableCount === 0) {
    return `Please create a ${roleLabel} user account in User Accounts before creating a ${entityLabel} record.`;
  }
  if (!userAccountId || !userAccountId.trim()) {
    return `Please select an existing ${roleLabel} user account to link to this ${entityLabel} record.`;
  }
  return undefined;
}

interface NavigateButtonProps {
  targetUrl: string;
  onBeforeNavigate?: (() => void) | undefined;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
}

function RouterNavigateAction({
  targetUrl,
  onBeforeNavigate,
  children,
  className,
  style,
  testId,
}: NavigateButtonProps) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid={testId}
      className={className}
      style={style}
      onClick={() => {
        onBeforeNavigate?.();
        void navigate(targetUrl);
      }}
    >
      {children}
    </button>
  );
}

function FallbackNavigateAction({
  targetUrl,
  onBeforeNavigate,
  children,
  className,
  style,
  testId,
}: NavigateButtonProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={className}
      style={style}
      onClick={() => {
        onBeforeNavigate?.();
        window.location.assign(targetUrl);
      }}
    >
      {children}
    </button>
  );
}

function SafeNavigateButton(props: NavigateButtonProps) {
  const inRouter = useInRouterContext();
  return inRouter ? <RouterNavigateAction {...props} /> : <FallbackNavigateAction {...props} />;
}

export interface UserAccountPrerequisiteSectionProps {
  isCreateMode: boolean;
  isChecking: boolean;
  roleLabel: 'Doctor' | 'Patient';
  expectedRole: LinkableRole;
  entityLabel: 'doctor' | 'patient';
  entityPluralLabel: 'doctors' | 'patients';
  totalRoleAccountsCount: number;
  availableAccountsCount: number;
  userAccountId: string;
  returnPath: string;
  onCloseDrawer?: (() => void) | undefined;
  error?: string | undefined;
  children?: ReactNode;
}

export function UserAccountPrerequisiteSection({
  isCreateMode,
  isChecking,
  roleLabel,
  expectedRole,
  entityLabel,
  entityPluralLabel,
  totalRoleAccountsCount,
  availableAccountsCount,
  userAccountId,
  returnPath,
  onCloseDrawer,
  error,
  children,
}: UserAccountPrerequisiteSectionProps) {
  if (!isCreateMode) return null;

  const targetUrl = buildUserAccountsReturnUrl(expectedRole, returnPath);

  if (isChecking) {
    return (
      <div
        data-testid="user-account-checking-banner"
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 12,
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 12.5,
          color: '#475569',
        }}
      >
        <Loader2 size={15} className="animate-spin" style={{ color: '#2563eb', flexShrink: 0 }} />
        <span>Checking existing {roleLabel} user accounts…</span>
      </div>
    );
  }

  if (availableAccountsCount === 0) {
    const title =
      totalRoleAccountsCount === 0
        ? 'User Account Must Be Created First'
        : 'New User Account Required';
    const explanation =
      totalRoleAccountsCount === 0
        ? `No active ${roleLabel} user account has been created yet. You must create a user account first before creating a ${entityLabel} record.`
        : `All existing ${roleLabel} user accounts are already linked to other ${entityPluralLabel}. Create a new user account in User Accounts before creating this ${entityLabel} record.`;

    return (
      <div
        role="alert"
        data-testid="user-account-prerequisite-banner"
        style={{
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          border: '1px solid #f59e0b',
          borderRadius: 12,
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11, flex: '1 1 280px' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: '#fef3c7',
              border: '1px solid #fcd34d',
              color: '#b45309',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AlertCircle size={18} />
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#78350f' }}>
              {title}
            </div>
            <p style={{ margin: '3px 0 0', fontSize: 12.2, lineHeight: 1.45, color: '#92400e' }}>
              {explanation}
            </p>
          </div>
        </div>

        <SafeNavigateButton
          testId="go-to-user-accounts-btn"
          targetUrl={targetUrl}
          onBeforeNavigate={onCloseDrawer}
          style={{
            background: '#2563eb',
            color: '#ffffff',
            border: 'none',
            borderRadius: 8,
            padding: '8px 14px',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            cursor: 'pointer',
            flexShrink: 0,
            boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)',
          }}
        >
          <UserPlus size={14} />
          <span>Go to User Accounts</span>
          <ArrowRight size={14} />
        </SafeNavigateButton>
      </div>
    );
  }

  const isLinked = Boolean(userAccountId && userAccountId.trim());

  return (
    <div
      data-testid="user-account-link-banner"
      style={{
        background: '#ffffff',
        border: `1.5px solid ${error ? '#ef4444' : isLinked ? '#86efac' : '#bfdbfe'}`,
        borderRadius: 12,
        padding: '16px 18px',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          paddingBottom: 8,
          borderBottom: '1px solid #f1f5f9',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 26,
              height: 26,
              borderRadius: 7,
              background: isLinked ? '#dcfce7' : '#eff6ff',
              color: isLinked ? '#16a34a' : '#2563eb',
              border: `1px solid ${isLinked ? '#bbf7d0' : '#dbeafe'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isLinked ? <CheckCircle2 size={14} /> : <ShieldCheck size={14} />}
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: '#475569',
              textTransform: 'uppercase',
            }}
          >
            User Account Link <span style={{ color: '#ef4444' }}>*</span>
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 999,
              background: isLinked ? '#dcfce7' : '#eff6ff',
              color: isLinked ? '#15803d' : '#1d4ed8',
            }}
          >
            {isLinked
              ? 'Account Linked'
              : `${availableAccountsCount} ${roleLabel} ${availableAccountsCount === 1 ? 'account' : 'accounts'} available`}
          </span>
        </div>

        <SafeNavigateButton
          testId="go-to-user-accounts-btn"
          targetUrl={targetUrl}
          onBeforeNavigate={onCloseDrawer}
          style={{
            background: '#f8fafc',
            color: '#1d4ed8',
            border: '1px solid #cbd5e1',
            borderRadius: 7,
            padding: '5px 10px',
            fontSize: 11.5,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            cursor: 'pointer',
          }}
        >
          <UserPlus size={13} />
          <span>Create in User Accounts</span>
        </SafeNavigateButton>
      </div>

      <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.4 }}>
        {isLinked
          ? `This ${entityLabel} record will be linked to the selected user account instead of creating a duplicate account.`
          : `An existing ${roleLabel} user account is available. Link the user account below to proceed with creating this ${entityLabel} record.`}
      </p>

      {children}

      {error && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            color: '#dc2626',
            fontSize: 11.5,
            fontWeight: 500,
          }}
        >
          <AlertCircle size={13} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

