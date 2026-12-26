import { type ReactNode, useState } from 'react';

import { type PublicBranding } from '../../hooks/usePublicBranding';
import { cx } from '../ui/primitives';

/**
 * The hospital's uploaded logo on the signed-out pages (logins, forgot / reset
 * password), from settings/public-branding. Without one, or if it cannot be
 * loaded, the page's own default is shown. While the branding loads, the default
 * keeps its room but stays hidden, so the default never flashes before the logo.
 *
 * The Client Portal pages pass their lab's own logo (useClientPortalLogo), never
 * the Admin App logo.
 */
export function BrandLogo({
  branding,
  alt,
  className,
  fallback,
}: {
  /** From usePublicBranding or useClientPortalLogo: undefined while loading. */
  branding: Pick<PublicBranding, 'logoDisplayUrl'> | null | undefined;
  alt: string;
  /** Size and fit of the uploaded logo. */
  className: string;
  /** The default logo (image or tile). */
  fallback: ReactNode;
}) {
  const logo = branding?.logoDisplayUrl ?? '';
  const [failed, setFailed] = useState('');

  if (branding === undefined) {
    return (
      <span className="invisible contents" aria-hidden="true" data-testid="brand-logo-loading">
        {fallback}
      </span>
    );
  }
  if (logo && failed !== logo) {
    return (
      <img
        src={logo}
        alt={alt}
        className={cx('shrink-0 object-contain', className)}
        onError={() => setFailed(logo)}
        data-testid="brand-logo-custom"
      />
    );
  }
  return <>{fallback}</>;
}
