import { FlaskConical } from 'lucide-react';

import brandLogoImg from '../../assets/brand-logo.png';
import clientLoginIllustration from '../../assets/client-portal-login-illustration-teal.png';
import loginDoctorImg from '../../assets/login-doctor-illustration-teal.png';
import { useClientPortalLogo } from '../../hooks/useClientPortalLogo';
import { usePublicBranding } from '../../hooks/usePublicBranding';
import { BrandLogo } from './BrandLogo';

/**
 * The Admin Portal and the Client Portal have separate forgot / reset password flows:
 * their own pages, their own API endpoints and their own emailed links
 * (/reset-password and /client/reset-password). The server refuses a token on the
 * other portal's endpoints, so an Admin link never works on the Client page and the
 * other way round.
 */
export type ResetPortal = 'admin' | 'client';

export interface ResetPortalConfig {
  forgotEndpoint: string;
  verifyEndpoint: string;
  resetEndpoint: string;
  loginPath: string;
  forgotPath: string;
  resetPath: string;
  resetSubtitle: string;
  forgotSubtitle: string;
  emailExample: string;
  emailPlaceholder: string;
  inboxHint: string;
  securityNote: string;
  heroKicker: string;
  illustration: string;
  illustrationAlt: string;
}

export const RESET_PORTALS: Record<ResetPortal, ResetPortalConfig> = {
  admin: {
    forgotEndpoint: 'tenant/auth/forgot-password',
    verifyEndpoint: 'tenant/auth/verify-reset-token',
    resetEndpoint: 'tenant/auth/reset-password',
    loginPath: '/login',
    forgotPath: '/forgot-password',
    resetPath: '/reset-password',
    resetSubtitle: 'Create a secure, new password for your clinical portal account.',
    forgotSubtitle:
      'Enter your registered email address and we will send you a secure link to reset your password.',
    emailExample: 'doctor@hospital.com',
    emailPlaceholder: 'you@hospital.com',
    inboxHint: 'Check your inbox for an email from our Healthcare System.',
    securityNote: 'Protected administrative area · Authorised healthcare staff only',
    heroKicker: 'Healthcare Administration & Clinical Operations',
    illustration: loginDoctorImg,
    illustrationAlt: 'Doctor and Patient Consultation',
  },
  client: {
    forgotEndpoint: 'client-portals/auth/forgot-password',
    verifyEndpoint: 'client-portals/auth/verify-reset-token',
    resetEndpoint: 'client-portals/auth/reset-password',
    loginPath: '/client/login',
    forgotPath: '/client/forgot-password',
    resetPath: '/client/reset-password',
    resetSubtitle: 'Create a secure, new password for your Client Portal account.',
    forgotSubtitle:
      'Enter the email address of your Client Portal account and we will send you a secure link to reset your password.',
    emailExample: 'lab@example.com',
    emailPlaceholder: 'you@lab.com',
    inboxHint: 'Check your inbox for an email from the Client Portal.',
    securityNote: 'Protected diagnostic & partner portal area · Authorised clients only',
    heroKicker: 'Diagnostic & Partner Client Portal',
    illustration: clientLoginIllustration,
    illustrationAlt: 'Diagnostic Partner & Laboratory Portal',
  },
};

function storedText(key: string): string {
  try {
    return localStorage.getItem(key)?.trim() ?? '';
  } catch {
    return '';
  }
}

function storedLabName(): string {
  try {
    const parsed = JSON.parse(localStorage.getItem('labClientLab') ?? 'null') as {
      name?: string;
    } | null;
    return parsed?.name?.trim() ?? '';
  } catch {
    return '';
  }
}

/** The brand block at the top of the forgot / reset pages, as on each portal's login page. */
export function ResetPortalBrand({ portal }: { portal: ResetPortal }) {
  // Each portal's own uploaded logo, if any, else its default. The Client Portal's is
  // the logo of the lab last signed in here, set in its portal's Settings.
  const branding = usePublicBranding();
  const clientLogo = useClientPortalLogo('signedOut', portal === 'client');
  if (portal === 'client') {
    return (
      <div className="flex items-center gap-3.5">
        <BrandLogo
          branding={clientLogo}
          alt="Client Portal Logo"
          className="h-12 w-12 sm:h-14 sm:w-14"
          fallback={
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-md sm:h-14 sm:w-14"
              style={{
                background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)',
                color: '#ffffff',
                boxShadow: '0 4px 12px rgba(13, 148, 136, 0.28)',
              }}
            >
              <FlaskConical size={26} strokeWidth={2.3} aria-hidden="true" />
            </div>
          }
        />
        <div className="flex min-w-0 flex-col justify-center">
          <span className="block truncate text-lg leading-tight font-extrabold tracking-tight text-slate-900 sm:text-xl">
            Client Portal
          </span>
          <span className="mt-0.5 block truncate text-xs font-medium tracking-wide text-slate-500 sm:text-sm">
            {storedLabName() || 'Diagnostic & Partner Portal'}
          </span>
        </div>
      </div>
    );
  }

  // The first name that is not empty: from settings, else as last seen, else the default.
  const firstName =
    [branding?.firstName, storedText('adminFirstName')].find(Boolean) ??
    'Hospital Management System';
  const lastName =
    [branding?.lastName, storedText('adminLastName')].find(Boolean) ?? 'Clinical Suite';
  return (
    <div className="flex items-center gap-4">
      <BrandLogo
        branding={branding}
        alt={`${firstName} Logo`}
        className="h-14 w-14 sm:h-16 sm:w-16"
        fallback={
          <img
            src={brandLogoImg}
            alt={`${firstName} Logo`}
            className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16"
          />
        }
      />
      <div className="flex min-w-0 flex-col justify-center">
        <span className="block truncate text-lg leading-tight font-extrabold tracking-tight text-slate-900 sm:text-xl">
          {firstName}
        </span>
        <span className="mt-0.5 block truncate text-xs font-medium tracking-wide text-slate-500 sm:text-sm">
          {lastName}
        </span>
      </div>
    </div>
  );
}
