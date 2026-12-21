import { useSyncExternalStore } from 'react';

import { getMediaAuthToken, subscribeMediaToken } from '../utils/mediaAuth';

/**
 * The media token that URLs built now will carry (see utils/mediaAuth), or null.
 *
 * Call it in any component that builds a media URL with getMediaProxyUrl,
 * resolveImageUrl or toApiUrl: the component re-renders when the token is
 * fetched, refreshed, cleared or runs out. Add the value to the dependencies of
 * a useMemo or useEffect that builds such a URL, so it is rebuilt too.
 */
export function useMediaToken(): string | null {
  return useSyncExternalStore(subscribeMediaToken, getMediaAuthToken, () => null);
}
