import { App, Spin } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Badge, cx } from '../../components/ui/primitives';
import { useMainScrolled } from '../../hooks/useMainScrolled';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';

/** Text input styling shared with the Web App's settings forms (room for icon + eye toggle). */
const inputClass =
  'w-full h-9.5 pl-8 pr-9 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs';

/** A titled card holding one group of fields (same look as the Web App's Settings sections). */
function PasswordSection({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200/80 bg-white shadow-2xs">
      <div className="flex min-w-0 items-center gap-2.5 border-b border-slate-100 px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
          <Icon size={15} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm leading-5 font-bold text-slate-900">{title}</h2>
          <p className="text-[11.5px] leading-4 text-slate-500">{description}</p>
        </div>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default function LabChangePasswordPage() {
  const navigate = useNavigate();
  const [pageRef, scrolled] = useMainScrolled<HTMLDivElement>();
  const { message } = App.useApp();

  const userJson = localStorage.getItem('labClientUser');
  const user = userJson ? (JSON.parse(userJson) as Record<string, unknown>) : null;
  const isFirstLogin = Boolean(user?.must_change_password);
  const textOf = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
  const accountName = textOf(user?.username) ?? textOf(user?.name) ?? 'Laboratory User';
  const accountEmail = textOf(user?.email);
  const accountInitials =
    accountName
      .split(/s+/)
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'LU';
  const labJson = localStorage.getItem('labClientLab');
  const labName = (() => {
    try {
      return textOf((labJson ? (JSON.parse(labJson) as Record<string, unknown>) : null)?.name);
    } catch {
      return null;
    }
  })();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Dynamic Password Strength Evaluation
  const strength = useMemo(() => {
    if (!newPassword) return { score: 0, label: 'None', color: 'bg-slate-200' };

    let score = 0;
    if (newPassword.length >= 6) score += 1;
    if (/[a-zA-Z]/.test(newPassword) && /\d/.test(newPassword)) score += 1;
    if (/[^a-zA-Z0-9]/.test(newPassword)) score += 1;
    if (newPassword.length >= 10) score += 1;

    switch (score) {
      case 1:
        return { score: 1, label: 'Weak', color: 'bg-rose-500' };
      case 2:
        return { score: 2, label: 'Fair', color: 'bg-amber-500' };
      case 3:
        return { score: 3, label: 'Good', color: 'bg-blue-500' };
      case 4:
        return { score: 4, label: 'Strong', color: 'bg-emerald-500' };
      default:
        return { score: 0, label: 'Weak', color: 'bg-rose-500' };
    }
  }, [newPassword]);

  const hasLength = newPassword.length >= 6;
  const hasLettersAndDigits = /[a-zA-Z]/.test(newPassword) && /\d/.test(newPassword);
  const passwordsMatch = Boolean(confirmPassword && newPassword === confirmPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isFirstLogin && !currentPassword) {
      setFormError('Please enter your current password.');
      void message.error('Please enter your current password.');
      return;
    }

    if (newPassword.length < 6) {
      setFormError('New password must be at least 6 characters long.');
      void message.error('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setFormError('New password and confirmation do not match.');
      void message.error('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<{ token?: string }>('lab-portal/auth/change-password', {
        currentPassword: currentPassword || undefined,
        newPassword,
      });

      // The change ends every session of the account; this one goes on with the new token.
      if (res.data?.token) localStorage.setItem('labClientToken', res.data.token);

      // Update cached user object so must_change_password is now false
      if (user) {
        localStorage.setItem(
          'labClientUser',
          JSON.stringify({ ...user, must_change_password: false }),
        );
      }

      setSuccess(true);
      void message.success('Password changed successfully!');

      // Redirect to dashboard after a short pause
      setTimeout(() => {
        void navigate('/client/dashboard');
      }, 1200);
    } catch (err: unknown) {
      const errMsg = getErrorMessage(err, 'Failed to update password.');
      setFormError(errMsg);
      void message.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const requirementRow = (met: boolean, text: string) => (
    <div className="flex items-center gap-1.5">
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-full text-[10px] ${
          met ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-400'
        }`}
      >
        <Check size={9} />
      </span>
      <span className={met ? 'font-medium text-slate-700' : 'text-slate-500'}>{text}</span>
    </div>
  );

  return (
    <div ref={pageRef} className="ui-page ui-theme-teal w-full space-y-3 pb-12">
      {/* Stays at the top while the page scrolls, like the other portal pages' headers. */}
      <PageHeader
        className={cx('ui-page-head-sticky', scrolled && 'is-scrolled')}
        icon={KeyRound}
        title="Change Password"
        subtitle={
          isFirstLogin
            ? 'Set a permanent, secure password for your laboratory client account.'
            : 'Update your client portal password to keep your facility records protected.'
        }
        actions={
          <>
            <Badge tone="green">Active Session</Badge>
            <button
              type="button"
              onClick={() => {
                void navigate('/client/account');
              }}
              title="Back to My Account"
              aria-label="Back to Account"
              className={headerButtonClass.secondary}
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>My Account</span>
            </button>
          </>
        }
      />

      {/* ── Account summary card (same as My Account and Lab Profile) ── */}
      <section className="flex flex-col justify-between gap-3.5 rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-lg font-bold text-blue-700 shadow-2xs select-none">
            {accountInitials}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base leading-tight font-bold tracking-tight text-slate-900">
                {accountName}
              </h2>
              <Badge tone="green">Active Session</Badge>
              {isFirstLogin ? (
                <Badge tone="amber">Temporary Password</Badge>
              ) : (
                <Badge tone="blue">
                  <ShieldCheck size={11} className="mr-1 inline" />
                  <span>Personal Password</span>
                </Badge>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500">
              <Mail size={11} className="text-slate-400" />
              <span>{accountEmail ?? 'No email associated'}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:self-auto">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <Building2 size={13} className="text-blue-600" />
            <span>Facility:</span>
            <strong className="ml-0.5 max-w-[140px] truncate font-bold text-slate-900">
              {labName ?? '—'}
            </strong>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <KeyRound size={13} className="text-blue-600" />
            <span>Strength:</span>
            <span className="ml-0.5 font-medium text-slate-800">
              {newPassword ? strength.label : 'Not entered'}
            </span>
          </div>
        </div>
      </section>

      {/* First Login Warning Banner */}
      {isFirstLogin && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={16} />
          <div>
            <h3 className="font-bold text-amber-900">First-Time Login Requirement</h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
              You are currently authenticated using an auto-generated temporary password. Please set
              a new personal password below before accessing the diagnostic dashboard and services.
            </p>
          </div>
        </div>
      )}

      {/* Error Alert Banner */}
      {formError && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
          <div className="flex items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-600" />
            <span>{formError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="cursor-pointer p-0.5 text-rose-400 hover:text-rose-600"
            aria-label="Dismiss error"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Success Notification */}
      {success && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs">
          <CheckCircle2 className="shrink-0 text-emerald-600" size={18} />
          <div className="font-medium text-emerald-800">
            Password updated successfully! Redirecting to your dashboard…
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="grid grid-cols-1 gap-3 text-xs lg:grid-cols-3 lg:items-start"
      >
        <div className="space-y-3 lg:col-span-2">
          <PasswordSection
            icon={Lock}
            title="Password credentials"
            description={
              isFirstLogin
                ? 'Choose the password you will sign in with from now on.'
                : 'Confirm your current password, then choose a new one.'
            }
          >
            <div className="space-y-4">
              {/* Current Password (only if not first login) */}
              {!isFirstLogin && (
                <div>
                  <label
                    htmlFor="changeCurrentPassInput"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Current Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock
                      size={13}
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="changeCurrentPassInput"
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter your current password"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
                      aria-label={
                        showCurrentPassword ? 'Hide current password' : 'Show current password'
                      }
                    >
                      {showCurrentPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* New Password */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="changeNewPassInput"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      New Password <span className="text-rose-500">*</span>
                    </label>
                    {newPassword && (
                      <span className="text-[11px] font-semibold text-slate-500">
                        Strength: <strong className="text-slate-800">{strength.label}</strong>
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <KeyRound
                      size={13}
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="changeNewPassInput"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>

                  {/* Strength Meter Bar */}
                  {newPassword && (
                    <div className="mt-1.5 grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= step ? strength.color : 'bg-slate-100'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Confirm New Password */}
                <div>
                  <label
                    htmlFor="changeConfirmPassInput"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Confirm New Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock
                      size={13}
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="changeConfirmPassInput"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
                      aria-label={
                        showConfirmPassword
                          ? 'Hide confirmation password'
                          : 'Show confirmation password'
                      }
                    >
                      {showConfirmPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </PasswordSection>
          {/* Form Actions */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                void navigate('/client/account');
              }}
              className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || success}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Spin size="small" />
                  <span>Updating Password…</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>Save New Password</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <PasswordSection
            icon={ShieldCheck}
            title="Password Security Requirements"
            description="Ticked as your new password meets each rule."
          >
            <div className="space-y-1.5 text-[11px] text-slate-500">
              {requirementRow(hasLength, 'Must be at least 6 characters in length')}
              {requirementRow(hasLettersAndDigits, 'Combination of letters and digits')}

              {confirmPassword && (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-full text-[10px] ${
                      passwordsMatch
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {passwordsMatch ? <Check size={9} /> : <X size={9} />}
                  </span>
                  <span
                    className={
                      passwordsMatch ? 'font-medium text-emerald-700' : 'font-medium text-rose-600'
                    }
                  >
                    {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                  </span>
                </div>
              )}
            </div>
          </PasswordSection>

          <PasswordSection
            icon={Lock}
            title="After You Save"
            description="What changes once the new password is stored."
          >
            <ul className="m-0 list-none space-y-2 p-0 text-[11px] leading-relaxed text-slate-600">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-emerald-600" />
                <span>Sign in with the new password from now on.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-emerald-600" />
                <span>This session stays signed in and opens your dashboard.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-emerald-600" />
                <span>Never share your password with other staff or patients.</span>
              </li>
            </ul>
          </PasswordSection>
        </div>
      </form>
    </div>
  );
}
