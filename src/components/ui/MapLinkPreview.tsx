import { ExternalLink, Loader2, MapPin, MapPinOff } from 'lucide-react';
import { useEffect, useState } from 'react';

import { isShortMapLink, mapEmbedUrl, mapLocationOf, parseWebUrl } from '../../lib/mapLink';
import api from '../../utils/api';

/** Waits for typing to pause, so the map is not reloaded on every key. */
const TYPING_PAUSE_MS = 400;

const locationOf = (url: URL | null): string | undefined => (url ? mapLocationOf(url) : undefined);

/** A still map of the place a Google Maps link points to. */
export function MapLinkPreview({ link, title }: { link: string; title: string }) {
  // Kept with the link it was read from, so an older answer is never shown for a newer link.
  const [result, setResult] = useState<{ href: string; location: string | undefined }>();
  const href = parseWebUrl(link)?.href;

  useEffect(() => {
    const target = href ? parseWebUrl(href) : null;
    if (!href || !target) return;
    const controller = new AbortController();
    const finish = (location: string | undefined) => {
      if (!controller.signal.aborted) setResult({ href, location });
    };
    const timer = setTimeout(() => {
      if (!isShortMapLink(target)) {
        finish(locationOf(target));
        return;
      }
      api
        .get<{ url: string | null }>('hospitals/map-link', {
          params: { url: target.href },
          signal: controller.signal,
        })
        .then(({ data }) => finish(locationOf(parseWebUrl(data.url ?? ''))))
        .catch(() => finish(undefined));
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [href]);

  const location = result?.href === href ? result?.location : undefined;
  const state = !href ? 'empty' : result?.href !== href ? 'loading' : location ? 'ready' : 'unreadable';

  return (
    <div
      data-testid="map-link-preview"
      className="relative h-52 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
    >
      {location ? (
        <iframe
          key={location}
          src={mapEmbedUrl(location)}
          title={title}
          tabIndex={-1}
          loading="lazy"
          referrerPolicy="no-referrer"
          // A still picture: scrolling the form over it must not move the map.
          className="pointer-events-none h-full w-full border-0"
        />
      ) : (
        <div
          role="status"
          className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center text-xs text-slate-500"
        >
          {state === 'loading' && (
            <>
              <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              <span>Loading map…</span>
            </>
          )}
          {state === 'empty' && (
            <>
              <MapPin size={20} className="text-slate-400" aria-hidden="true" />
              <span>Add a map link to see the location here</span>
            </>
          )}
          {state === 'unreadable' && (
            <>
              <MapPinOff size={20} className="text-slate-400" aria-hidden="true" />
              <span>
                This link can&apos;t be shown on the map. Use the link from Share in Google Maps.
              </span>
            </>
          )}
        </div>
      )}
      {href && state !== 'loading' && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 shadow-sm hover:bg-blue-50"
        >
          Open link
          <ExternalLink size={12} aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
