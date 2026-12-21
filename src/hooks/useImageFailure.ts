import { type SyntheticEvent, useCallback, useState } from 'react';

/**
 * Whether the image at `url` failed to load, for showing a fallback instead.
 *
 * It remembers the URL that failed, not just that one did: when the URL changes
 * (another image, or the same one with a new media token, see useMediaToken) the
 * image is tried again. A plain boolean would leave an image that failed before
 * its token arrived on the fallback until the page is reloaded.
 */
export function useImageFailure(url: string | null | undefined): {
  failed: boolean;
  /** For `<img onError>`. Ignores an error of any other image, e.g. the fallback. */
  onImageError: (event: SyntheticEvent<HTMLImageElement>) => void;
  /** Marks a URL as failed, for errors that are handled asynchronously. */
  markFailed: (failedUrl: string) => void;
} {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const onImageError = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      if (url && event.currentTarget.getAttribute('src') === url) setFailedUrl(url);
    },
    [url],
  );

  return { failed: Boolean(url) && failedUrl === url, onImageError, markFailed: setFailedUrl };
}
