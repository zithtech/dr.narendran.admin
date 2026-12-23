import { FlaskConical } from 'lucide-react';
import { useState } from 'react';

const DEFAULT_TILE = {
  background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
  boxShadow: '0 2px 6px rgba(13, 148, 136, 0.28)',
};

/**
 * The Client Portal's brand mark: the lab's own uploaded logo (Client Portal →
 * Administration → Settings), or the default flask tile when there is none or it cannot be loaded.
 */
export function ClientBrandMark({
  logoUrl,
  alt,
  className,
  iconSize = 18,
}: {
  /** A link the page can show ('' = the default tile). */
  logoUrl?: string | undefined;
  alt: string;
  /** Size and shape of the tile. */
  className: string;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState('');
  const logo = logoUrl?.trim() ?? '';
  const showLogo = logo !== '' && failed !== logo;

  return (
    <div
      className={className}
      style={showLogo ? { background: 'transparent' } : { ...DEFAULT_TILE, color: '#ffffff' }}
    >
      {showLogo ? (
        <img
          src={logo}
          alt={alt}
          className="h-full w-full rounded-md object-contain"
          onError={() => setFailed(logo)}
          data-testid="client-brand-logo"
        />
      ) : (
        <FlaskConical size={iconSize} strokeWidth={2.4} aria-hidden="true" />
      )}
    </div>
  );
}
