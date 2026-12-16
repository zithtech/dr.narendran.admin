const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/;
const SHORT_LINK_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co']);

const COORDINATES = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/** The link as a URL when it is a web address, so nothing else is ever opened. */
export function parseWebUrl(link: string): URL | null {
  const text = link.trim();
  if (!/^https?:\/\/\S+$/i.test(text)) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

export function validateMapLink(link: string): string | undefined {
  const text = link.trim();
  if (!text) return undefined;
  if (text.length > 2048) return 'Map link cannot exceed 2048 characters.';
  if (!parseWebUrl(text)) return 'Enter a valid map link starting with https://';
  return undefined;
}

/** Google's "Share" links, which name no place until the server follows them. */
export const isShortMapLink = (url: URL): boolean => SHORT_LINK_HOSTS.has(url.hostname);

const point = (lat: string, lng: string): string | undefined =>
  Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? `${lat},${lng}` : undefined;

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

/** What to search for on the map: "lat,lng" or a place name; undefined when the link has neither. */
export function mapLocationOf(url: URL): string | undefined {
  if (!GOOGLE_HOST.test(url.hostname)) return undefined;

  // The pin itself, before the view's centre (@lat,lng), which may be off it.
  const pin = [...url.href.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)].at(-1);
  const pinned = pin && point(pin[1]!, pin[2]!);
  if (pinned) return pinned;

  for (const key of ['q', 'query', 'destination', 'daddr', 'll', 'center']) {
    const value = url.searchParams.get(key)?.trim().replace(/^loc:/, '');
    if (!value) continue;
    const pair = COORDINATES.exec(value);
    if (!pair) return value;
    const at = point(pair[1]!, pair[2]!);
    if (at) return at;
  }

  const place = /\/maps\/(?:place|search)\/([^/@?]+)/.exec(url.pathname)?.[1];
  const name = place ? decode(place).trim() : '';
  const view = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(decode(url.pathname));
  const centre = view ? point(view[1]!, view[2]!) : undefined;
  const namedPoint = name ? COORDINATES.exec(name) : null;
  if (namedPoint) return point(namedPoint[1]!, namedPoint[2]!) ?? centre;
  return centre ?? (name === '' ? undefined : name);
}

/** Google's map for embedding in a page; it needs no API key. */
export const mapEmbedUrl = (location: string): string =>
  `https://maps.google.com/maps?${new URLSearchParams({ q: location, z: '16', output: 'embed' }).toString()}`;
