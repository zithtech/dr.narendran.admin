/**
 * Makes the HMS tab itself signal new notifications in the browser's tab
 * strip, which works in every window and needs no permission:
 *  - the title starts with the unread count: "(3) Admin | Dr Narendran";
 *  - the favicon gets a red dot while anything is unread;
 *  - while the tab is in the background, the title alternates with
 *    "🔔 <latest notification>" until the user comes back to the tab.
 *
 * This module owns the title prefix and the favicon; nothing else in the app
 * changes either.
 */

const FLASH_INTERVAL_MS = 1500;
const COUNT_PREFIX = /^\(\d+\+?\) /;

let baseTitle = '';
let unread = 0;
let flashText: string | null = null;
let flashOn = false;
let flashTimer: ReturnType<typeof setInterval> | null = null;
let listening = false;

let originalIcon: string | null = null;
let badgedIcon: string | null = null;
let badgeLoading = false;

function currentBase(): string {
  if (!baseTitle) baseTitle = document.title.replace(COUNT_PREFIX, '');
  return baseTitle;
}

function render() {
  const base = currentBase();
  const counted = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ${base}` : base;
  document.title = flashText && flashOn ? `🔔 ${flashText}` : counted;
}

function stopFlash() {
  if (flashTimer) clearInterval(flashTimer);
  flashTimer = null;
  flashText = null;
  flashOn = false;
  render();
}

function onVisibility() {
  if (document.visibilityState === 'visible') stopFlash();
}

function iconLink(): HTMLLinkElement | null {
  return document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
}

/** Draw the original favicon with a red dot, once, and cache it. */
function loadBadgedIcon(onReady: () => void) {
  const link = iconLink();
  if (!link || badgeLoading) return;
  originalIcon ??= link.href;
  badgeLoading = true;
  const img = new Image();
  img.onload = () => {
    try {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, size, size);
      ctx.beginPath();
      ctx.arc(size - 15, 15, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      badgedIcon = canvas.toDataURL('image/png');
      onReady();
    } catch {
      // Canvas unavailable: the title count still shows.
    } finally {
      badgeLoading = false;
    }
  };
  img.onerror = () => {
    badgeLoading = false;
  };
  img.src = originalIcon;
}

function renderIcon() {
  const link = iconLink();
  if (!link) return;
  originalIcon ??= link.href;
  if (unread > 0) {
    if (badgedIcon) link.href = badgedIcon;
    else loadBadgedIcon(renderIcon);
  } else if (link.href !== originalIcon) {
    link.href = originalIcon;
  }
}

/** Keep the title count and favicon dot in step with the unread count. */
export function setTabUnreadCount(count: number): void {
  unread = Math.max(0, count);
  render();
  renderIcon();
}

/** While the tab is in the background, alternate its title with this text until the user returns. */
export function flashTabTitle(text: string): void {
  if (document.visibilityState === 'visible') return;
  if (!listening) {
    document.addEventListener('visibilitychange', onVisibility);
    listening = true;
  }
  flashText = text;
  flashOn = true;
  render();
  flashTimer ??= setInterval(() => {
    flashOn = !flashOn;
    render();
  }, FLASH_INTERVAL_MS);
}

/** Restore the plain title and favicon (on sign-out). */
export function resetTabAttention(): void {
  unread = 0;
  stopFlash();
  renderIcon();
}
