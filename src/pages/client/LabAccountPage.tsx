import { App } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  AlertCircle,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { CopyableCode } from '../../components/ui/CopyableCode';
import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../components/ui/FormDrawerParts';
import { HeartbeatLoader } from '../../components/ui/HeartbeatLoader';
import { Modal } from '../../components/ui/Modal';
import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Badge, cx, StatusDot } from '../../components/ui/primitives';
import { useMainScrolled } from '../../hooks/useMainScrolled';
import { usePageRefresh } from '../../hooks/usePageRefresh';
import { timeAgo, titleCase } from '../../lib/format';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { getUploadSizeError } from '../../utils/uploadLimits';

/** A titled card (same look as the Web App's Settings sections). */
function InfoCard({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col rounded-xl border border-slate-200/80 bg-white shadow-2xs transition-colors hover:border-slate-300/80">
      <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
            <Icon size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm leading-5 font-bold text-slate-900">{title}</h2>
            {description && <p className="text-[11.5px] leading-4 text-slate-500">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className="flex-1 px-4 py-3">{children}</div>
    </section>
  );
}

/** One label / value line inside an InfoCard. */
function InfoRow({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-slate-100 py-2.5 text-xs last:border-b-0">
      <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-slate-500">
        {Icon && <Icon size={13} className="text-slate-400" aria-hidden="true" />}
        {label}
      </span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

/** A date with how long ago it was underneath, e.g. "Dec 18, 2026, 12:16 PM" / "2 hours ago". */
function WhenValue({
  iso,
  format,
}: {
  iso: string | null | undefined;
  format: (iso?: string | null) => string;
}) {
  if (!iso) return <span className="text-slate-400 italic">Not recorded</span>;
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="font-semibold text-slate-900">{format(iso)}</span>
      <span className="mt-0.5 text-[11px] text-slate-400">{timeAgo(iso)}</span>
    </span>
  );
}

/** Show / hide button placed inside a FormDrawerField password control. */
function eyeToggle(shown: boolean, onToggle: () => void, label: string) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="absolute top-0 right-3 flex h-[38px] cursor-pointer items-center text-slate-400 hover:text-slate-600"
      aria-label={label}
    >
      {shown ? <EyeOff size={14} /> : <Eye size={14} />}
    </button>
  );
}

export interface AccountInfo {
  id: string;
  username: string;
  email: string;
  status: string;
  must_change_password: boolean;
  last_login_at?: string | null;
  created_at: string;
  lab_id: string;
  lab_name: string;
  lab_phone?: string | null;
}

export default function LabAccountPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'security' | 'facility'>('overview');

  // Custom Avatar / Photo Upload State
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [pageRef, scrolled] = useMainScrolled<HTMLDivElement>();
  const [customAvatar, setCustomAvatar] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  // Change Password Drawer State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // The first load starts with `loading` on; a Refresh keeps the page shown, as its skeleton.
  const fetchAccount = useCallback(async () => {
    try {
      const res = await api.get<AccountInfo>('lab-portal/account');
      setAccount(res.data);

      if (res.data?.id) {
        const storedAvatar = localStorage.getItem(`labUserAvatar_${res.data.id}`);
        if (storedAvatar) {
          setCustomAvatar(storedAvatar);
        }
      }
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to load account information.'));
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchAccount();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchAccount]);

  const { refreshing, refresh: refreshPage } = usePageRefresh(fetchAccount);

  // Handle Photo / Avatar Upload
  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      void message.error('Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }

    const sizeError = getUploadSizeError(file);
    if (sizeError) {
      void message.error(sizeError);
      return;
    }

    setIsUploadingAvatar(true);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setCustomAvatar(dataUrl);
      if (account?.id) {
        localStorage.setItem(`labUserAvatar_${account.id}`, dataUrl);
      }
      setIsUploadingAvatar(false);
      void message.success('Profile avatar updated successfully!');
    };
    reader.onerror = () => {
      setIsUploadingAvatar(false);
      void message.error('Failed to read image file.');
    };
    reader.readAsDataURL(file);

    if (avatarInputRef.current) {
      avatarInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = () => {
    setCustomAvatar(null);
    if (account?.id) {
      localStorage.removeItem(`labUserAvatar_${account.id}`);
    }
    void message.success('Profile avatar removed.');
  };

  // Handle Password Update Form Submit
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    const mustChange = Boolean(account?.must_change_password);

    if (!mustChange && !currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await api.post('lab-portal/auth/change-password', {
        currentPassword: currentPassword.trim() || undefined,
        newPassword: newPassword.trim(),
      });

      // Update cached user object so must_change_password is now false
      const userJson = localStorage.getItem('labClientUser');
      if (userJson) {
        try {
          const user = JSON.parse(userJson) as Record<string, unknown>;
          localStorage.setItem(
            'labClientUser',
            JSON.stringify({ ...user, must_change_password: false }),
          );
        } catch {
          // Ignore parsing error
        }
      }

      if (account) {
        setAccount({ ...account, must_change_password: false });
      }

      void message.success('Password updated successfully!');
      setIsPasswordModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setPasswordError(getErrorMessage(err, 'Failed to update password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return 'Not recorded';
    try {
      return new Date(isoString).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return isoString;
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 py-24 text-slate-400">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        <span className="text-xs font-medium text-slate-500">Loading account details…</span>
      </div>
    );
  }

  // Same letters as the avatar in the top bar: first letters of the first two name parts.
  const [firstPart, secondPart] = (account?.username ?? '').split(/[\s@._-]+/).filter(Boolean);
  const initials = (
    firstPart?.[0] && secondPart?.[0]
      ? firstPart[0] + secondPart[0]
      : (firstPart?.slice(0, 2) ?? 'LU')
  ).toUpperCase();
  const statusLabel = titleCase(account?.status ?? 'ACTIVE');
  const memberSince = account?.created_at
    ? new Date(account.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null;
  const isActive = (account?.status ?? 'ACTIVE').toUpperCase() === 'ACTIVE';

  const openPasswordDrawer = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setIsPasswordModalOpen(true);
  };

  const tabs: { value: 'overview' | 'security' | 'facility'; label: string; icon: LucideIcon }[] = [
    { value: 'overview', label: 'Account Overview', icon: User },
    { value: 'security', label: 'Security & Encryption', icon: ShieldCheck },
    { value: 'facility', label: 'Linked Facility', icon: Building2 },
  ];

  return (
    <div
      ref={pageRef}
      className={cx(
        'ui-page ui-theme-teal ui-busy-host w-full space-y-3 pb-12',
        refreshing && 'is-busy',
      )}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing account details…" />
      <PageHeader
        className={cx('ui-page-head-sticky', scrolled && 'is-scrolled')}
        icon={User}
        title="My Client Portal Account"
        subtitle="Registered credentials, facility association, and session authentication for this laboratory user."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                void refreshPage();
              }}
              disabled={loading || refreshing}
              aria-busy={refreshing}
              aria-label="Refresh"
              title="Refresh account details"
              className={headerButtonClass.icon}
            >
              <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => {
                void navigate('/client/profile');
              }}
              className={headerButtonClass.secondary}
            >
              <Building2 size={13} className="text-blue-600" />
              <span>Facility Profile</span>
            </button>
          </>
        }
        primaryAction={
          <button type="button" onClick={openPasswordDrawer} className={headerButtonClass.primary}>
            <KeyRound size={13} />
            <span>Change Password</span>
          </button>
        }
      />

      {/* ── Account summary card with avatar upload ── */}
      <section className="flex flex-col justify-between gap-3.5 rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          {/* Avatar / Photo with Hover Overlay Controls */}
          <div className="group relative shrink-0">
            <input
              type="file"
              ref={avatarInputRef}
              onChange={handleAvatarFileChange}
              accept="image/png,image/jpeg,image/webp,image/jpg"
              style={{ display: 'none' }}
              aria-label="Upload Profile Avatar"
            />

            {customAvatar ? (
              <img
                src={customAvatar}
                alt={account?.username ?? 'User Avatar'}
                className="h-13 w-13 rounded-xl border border-slate-200 bg-white object-cover shadow-2xs"
              />
            ) : (
              <div className="flex h-13 w-13 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-lg font-bold text-blue-700 shadow-2xs select-none">
                {initials}
              </div>
            )}

            {/* Avatar Hover / Action Button */}
            <div className="absolute inset-0 flex items-center justify-center gap-1 rounded-xl bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={isUploadingAvatar}
                title={customAvatar ? 'Change Photo' : 'Upload Photo'}
                aria-label="Upload or Change Photo"
                className="cursor-pointer rounded-md bg-white p-1 text-slate-800 shadow-xs transition-colors hover:bg-slate-100"
              >
                {isUploadingAvatar ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Camera size={12} />
                )}
              </button>
              {customAvatar && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  disabled={isUploadingAvatar}
                  title="Remove Photo"
                  aria-label="Remove Custom Photo"
                  className="cursor-pointer rounded-md bg-white p-1 text-rose-600 shadow-xs transition-colors hover:bg-rose-50"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base leading-tight font-bold tracking-tight text-slate-900">
                {account?.username ?? 'Laboratory User'}
              </h2>
              <StatusDot active={isActive} label={statusLabel} />
              <Badge tone="blue">
                <ShieldCheck size={11} className="mr-1 inline" />
                <span>Verified Lab Client</span>
              </Badge>
              <Badge mono>Client Portal</Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Mail size={12} className="shrink-0 text-slate-400" />
                <span className="truncate">{account?.email ?? 'No email associated'}</span>
              </span>
              {memberSince && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={12} className="text-slate-400" />
                  <span>Member since {memberSince}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Status Summary Pills */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:self-auto">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <Building2 size={13} className="text-blue-600" />
            <span>Facility:</span>
            <strong className="ml-0.5 max-w-[140px] truncate font-bold text-slate-900">
              {account?.lab_name ?? '—'}
            </strong>
          </div>
          <div
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700"
            title={formatDate(account?.last_login_at)}
          >
            <Clock size={13} className="text-blue-600" />
            <span>Last Login:</span>
            <span className="ml-0.5 font-medium text-slate-800">
              {account?.last_login_at ? timeAgo(account.last_login_at) : 'Not recorded'}
            </span>
          </div>
        </div>
      </section>

      {/* ── Section tabs (Web App tab style) ── */}
      <div
        className="ui-scroll-x flex shrink-0 gap-1 border-b border-slate-200"
        role="tablist"
        aria-label="Account sections"
      >
        {tabs.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={activeTab === value}
            onClick={() => setActiveTab(value)}
            className={cx(
              'ui-tap inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
              activeTab === value
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            <Icon size={13} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ── TAB 1: Account Overview (3 Structured Cards) ── */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <InfoCard
            icon={User}
            title="Identity & Credentials"
            description="How you sign in to this portal."
          >
            <InfoRow label="Portal Username" icon={User}>
              <span className="truncate font-semibold text-slate-900">
                {account?.username ?? '—'}
              </span>
            </InfoRow>
            <InfoRow label="Official Email" icon={Mail}>
              {account?.email ? (
                <a
                  href={`mailto:${account.email}`}
                  className="inline-flex items-center gap-1 truncate font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <Mail size={11} className="text-slate-400" />
                  <span>{account.email}</span>
                </a>
              ) : (
                <span className="text-slate-400 italic">Not configured</span>
              )}
            </InfoRow>
            <InfoRow label="Account Status" icon={CheckCircle2}>
              <StatusDot active={isActive} label={statusLabel} />
            </InfoRow>
            <InfoRow label="Password" icon={KeyRound}>
              {account?.must_change_password ? (
                <button
                  type="button"
                  onClick={openPasswordDrawer}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-amber-700 hover:underline"
                >
                  <ShieldAlert size={12} className="text-amber-600" />
                  <span>Temporary · change now</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 size={12} className="text-emerald-600" />
                  <span>Personal password set</span>
                </span>
              )}
            </InfoRow>
          </InfoCard>

          <InfoCard
            icon={Building2}
            title="Linked Facility"
            description="The laboratory this account works for."
          >
            <InfoRow label="Facility Name" icon={Building2}>
              <span className="truncate font-semibold text-slate-900">
                {account?.lab_name ?? '—'}
              </span>
            </InfoRow>
            <InfoRow label="Contact Phone" icon={Phone}>
              {account?.lab_phone ? (
                <a
                  href={`tel:${account.lab_phone}`}
                  className="inline-flex items-center gap-1 truncate font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <Phone size={11} className="text-slate-400" />
                  <span>{account.lab_phone}</span>
                </a>
              ) : (
                <span className="text-slate-400 italic">Not set</span>
              )}
            </InfoRow>
            <InfoRow label="Facility ID" icon={Hash}>
              {account?.lab_id ? (
                <CopyableCode
                  code={account.lab_id}
                  label="facility ID"
                  codeClassName="max-w-[150px] truncate"
                />
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </InfoRow>
            <InfoRow label="Facility Profile" icon={ExternalLink}>
              <button
                type="button"
                onClick={() => {
                  void navigate('/client/profile');
                }}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 hover:underline"
              >
                <span>View Profile</span>
                <ExternalLink size={10} />
              </button>
            </InfoRow>
          </InfoCard>

          <InfoCard
            icon={Calendar}
            title="Session & Audit Log"
            description="Sign-in activity and how it is protected."
          >
            <InfoRow label="Account Created" icon={Calendar}>
              <WhenValue iso={account?.created_at} format={formatDate} />
            </InfoRow>
            <InfoRow label="Last Login" icon={Clock}>
              <WhenValue iso={account?.last_login_at} format={formatDate} />
            </InfoRow>
            <InfoRow label="Sign-in Security" icon={Lock}>
              <span className="font-semibold text-slate-800">Argon2id + JWT Bearer</span>
            </InfoRow>
            <InfoRow label="Protection" icon={Shield}>
              <StatusDot active label="Protected" />
            </InfoRow>
          </InfoCard>
        </div>
      )}

      {/* ── TAB 2: Security & Encryption Management ── */}
      {activeTab === 'security' && (
        <InfoCard
          icon={ShieldCheck}
          title="Security & Authentication Management"
          description="Protect sensitive patient referral and clinical report data by using strong passphrases and rotating passwords."
          action={
            <button
              type="button"
              onClick={openPasswordDrawer}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 sm:self-auto"
            >
              <KeyRound size={13} />
              <span>Update Password</span>
            </button>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 font-bold text-slate-800">
                  <Lock size={14} className="text-blue-600" />
                  <span>Session Credentials Standard</span>
                </div>
                <p className="leading-normal text-slate-600">
                  This portal utilizes Argon2id password hashing alongside cryptographic JSON Web
                  Tokens (JWT) for secure session exchange between your browser and Dr. Narendran
                  clinical database.
                </p>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 font-bold text-slate-800">
                  <Shield size={14} className="text-blue-600" />
                  <span>Zero-Cleartext Guarantee</span>
                </div>
                <p className="leading-normal text-slate-600">
                  Credentials are never stored or transmitted in plain text. Temporary passwords
                  assigned by hospital administrators must be rotated upon first sign-in.
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 sm:flex-row sm:items-center">
              <span>
                Portal Session Encryption:{' '}
                <strong className="font-bold text-slate-800">Argon2id + JWT Bearer</strong>
              </span>
              <Badge tone="green">
                <Shield size={11} className="mr-1 inline" />
                <span>Active Protection</span>
              </Badge>
            </div>
          </div>
        </InfoCard>
      )}

      {/* ── TAB 3: Linked Clinical Facility ── */}
      {activeTab === 'facility' && (
        <InfoCard
          icon={Building2}
          title="Linked Clinical Diagnostic Facility"
          description="Organization records, address coordinates, and diagnostic catalog assigned to this client account."
          action={
            <button
              type="button"
              onClick={() => {
                void navigate('/client/profile');
              }}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 sm:self-auto"
            >
              <span>Manage Facility Profile</span>
              <ExternalLink size={12} />
            </button>
          }
        >
          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
              <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Facility Display Name
              </div>
              <div className="text-sm font-bold text-slate-900">{account?.lab_name ?? '—'}</div>
              <div className="text-slate-500">
                Internal Reference ID:{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {account?.lab_id ?? '—'}
                </span>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3.5">
              <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Registered Contact Channel
              </div>
              <div className="text-sm font-bold text-slate-900">
                {account?.lab_phone ?? 'Phone number not recorded'}
              </div>
              <div className="text-slate-500">
                To update operating hours or physical street address, open the Laboratory Profile
                editor.
              </div>
            </div>
          </div>
        </InfoCard>
      )}

      {/* ── Change Password drawer (Web App form-drawer pattern) ── */}
      <Modal
        open={isPasswordModalOpen}
        onClose={() => {
          if (!savingPassword) setIsPasswordModalOpen(false);
        }}
        variant="drawer"
        size="md"
        className="ui-form-drawer"
        title={
          <FormDrawerTitle
            icon={<KeyRound size={19} />}
            title="Change Account Password"
            subtitle="Update your client portal login credentials to keep facility records protected."
          />
        }
      >
        <form
          noValidate
          onSubmit={(e) => {
            void handlePasswordSubmit(e);
          }}
          className="ui-modal-form"
        >
          <div className="ui-modal-body">
            {passwordError && (
              <div className="ui-alert" role="alert">
                <AlertCircle size={15} />
                <div className="flex-1 font-medium">{passwordError}</div>
              </div>
            )}

            {account?.must_change_password && (
              <div className="ui-form-warning">
                <ShieldAlert size={16} />
                <div>
                  <strong className="block text-amber-900">First-Time Login Requirement</strong>
                  <span className="text-[11px] leading-relaxed">
                    You are currently authenticated using an auto-generated temporary password.
                    Please configure a new permanent password to secure your account.
                  </span>
                </div>
              </div>
            )}

            <FormDrawerSection
              icon={<KeyRound size={13} />}
              title="Password Credentials"
              extra={
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Secure portal authentication
                </span>
              }
            >
              <div className="ui-form-grid">
                {/* Current Password (if not first-time login) */}
                {!account?.must_change_password && (
                  <FormDrawerField
                    label="Current Password"
                    htmlFor="currentPasswordInput"
                    icon={<Lock size={15} />}
                    required
                    full
                  >
                    <input
                      id="currentPasswordInput"
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter your current account password"
                      className="ui-input"
                      style={{ paddingRight: 36 }}
                    />
                    {eyeToggle(
                      showCurrentPassword,
                      () => setShowCurrentPassword(!showCurrentPassword),
                      showCurrentPassword ? 'Hide current password' : 'Show current password',
                    )}
                  </FormDrawerField>
                )}

                <FormDrawerField
                  label="New Password"
                  htmlFor="newPasswordInput"
                  icon={<KeyRound size={15} />}
                  required
                >
                  <input
                    id="newPasswordInput"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter minimum 6 characters"
                    className="ui-input"
                    style={{ paddingRight: 36 }}
                  />
                  {eyeToggle(
                    showNewPassword,
                    () => setShowNewPassword(!showNewPassword),
                    showNewPassword ? 'Hide new password' : 'Show new password',
                  )}
                </FormDrawerField>

                <FormDrawerField
                  label="Confirm New Password"
                  htmlFor="confirmPasswordInput"
                  icon={<Lock size={15} />}
                  required
                >
                  <input
                    id="confirmPasswordInput"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="ui-input"
                    style={{ paddingRight: 36 }}
                  />
                  {eyeToggle(
                    showConfirmPassword,
                    () => setShowConfirmPassword(!showConfirmPassword),
                    showConfirmPassword
                      ? 'Hide confirmation password'
                      : 'Show confirmation password',
                  )}
                </FormDrawerField>
              </div>
            </FormDrawerSection>

            <FormDrawerSection
              icon={<ShieldCheck size={13} />}
              title="Security Requirements"
              extra={
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Password hygiene & compliance
                </span>
              }
            >
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>
                    Must be at least <strong>6 characters</strong> in length
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>Use a combination of letters, numbers, and symbols for high security</span>
                </div>
                <div className="flex items-start gap-2">
                  <div className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>
                    Do not share portal credentials or temporary passcodes with unauthorized staff
                  </span>
                </div>
              </div>
            </FormDrawerSection>
          </div>

          <div className="ui-modal-foot">
            <span className="ui-form-foot-note">Fields marked * are required.</span>
            <div className="ui-form-foot-actions">
              <button
                type="button"
                className="ui-btn"
                onClick={() => setIsPasswordModalOpen(false)}
                disabled={savingPassword}
              >
                Cancel
              </button>
              <button type="submit" className="ui-btn ui-btn-primary" disabled={savingPassword}>
                {savingPassword ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>Updating Password…</span>
                  </>
                ) : (
                  <>
                    <Check size={14} aria-hidden="true" />
                    <span>Save New Password</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
