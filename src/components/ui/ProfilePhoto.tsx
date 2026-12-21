import React, { useMemo, useState } from 'react';

import { resolveImageUrl } from '../../utils/doctorAvatar';
import { useMediaToken } from '../../hooks/useMediaToken';

export interface ProfilePhotoProps {
  /** The image reference as returned by the API (presigned S3 URL, storage key, legacy URL...). */
  src?: string | null | undefined;
  alt: string;
  /** Rendered when there is no image, or once the image fails to load. */
  fallback: React.ReactNode;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}

/**
 * A profile photo that falls back cleanly.
 *
 * The URL is resolved with the shared `resolveImageUrl`. If it fails to load,
 * the fallback is shown and that URL is not requested again, so a missing
 * image never shows a broken-image icon or retries in a loop.
 */
export function ProfilePhoto({ src, alt, fallback, className, style }: ProfilePhotoProps) {
  const mediaToken = useMediaToken();
  const resolved = useMemo(() => resolveImageUrl(src), [src, mediaToken]);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!resolved || failedSrc === resolved) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolved}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      onError={() => setFailedSrc(resolved)}
    />
  );
}

export default ProfilePhoto;
