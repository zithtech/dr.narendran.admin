import type { AppNotification } from '../api/notificationsApi';
import { displayTitle } from '../components/NotificationItem';

/**
 * Desktop (operating-system) alerts for notifications that arrive while the
 * HMS tab is not in front: another tab, another window, or a minimised
 * browser. A page cannot draw over other tabs, so this uses the browser's
 * Notification API, which needs the user's permission once per site.
 *
 * Every open HMS tab receives each socket event. To alert once:
 *  - a tab the user is looking at shows its in-app toast and "claims" the
 *    notification, so hidden tabs stay quiet;
 *  - hidden tabs wait briefly for such a claim, then show a desktop alert
 *    tagged with the notification id, which the browser shows only once
 *    even if several hidden tabs raise it.
 */

const CHANNEL_NAME = 'hms-notifications';
const CLAIM_WAIT_MS = 400;

export type DesktopPermission = NotificationPermission | 'unsupported';

export function desktopPermission(): DesktopPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  // Notifications are only available on https (and localhost).
  if (!window.isSecureContext) return 'unsupported';
  return Notification.permission;
}

/** Ask for permission. Call from a click: browsers ignore or quieten other requests. */
export async function requestDesktopPermission(): Promise<DesktopPermission> {
  if (desktopPermission() === 'unsupported') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return desktopPermission();
  }
}

/** The user is looking at this tab (visible and its window focused). */
export function tabIsInFront(): boolean {
  return document.visibilityState === 'visible' && document.hasFocus();
}

const claimed = new Set<string>();
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel === 'undefined') return channel;
  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (e: MessageEvent<{ claimed?: unknown }>) => {
    if (typeof e.data?.claimed === 'string') rememberClaim(e.data.claimed);
  };
  return channel;
}

function rememberClaim(id: string) {
  claimed.add(id);
  // Only needed for the next moment; don't grow forever.
  setTimeout(() => claimed.delete(id), 60_000);
}

/** This tab is showing the notification in-app; other tabs need not alert. */
export function claimNotification(id: string): void {
  rememberClaim(id);
  getChannel()?.postMessage({ claimed: id });
}

/**
 * - `shown`: a desktop alert was raised;
 * - `seen`: another HMS tab the user is looking at already showed it;
 * - `unavailable`: no permission (or not supported), nothing was shown.
 */
export type DesktopResult = 'shown' | 'seen' | 'unavailable';

/** Show a desktop alert unless another HMS tab the user is looking at has already shown it. */
export async function showDesktopNotification(
  notification: AppNotification,
  onClick: () => void,
): Promise<DesktopResult> {
  getChannel();
  await new Promise((resolve) => setTimeout(resolve, CLAIM_WAIT_MS));
  if (claimed.has(notification.id)) return 'seen';
  if (desktopPermission() !== 'granted') return 'unavailable';

  try {
    const alert = new Notification(displayTitle(notification.title), {
      body: notification.body,
      tag: `hms-notification-${notification.id}`,
      icon: '/favicon.svg',
    });
    alert.onclick = () => {
      window.focus();
      alert.close();
      onClick();
    };
    return 'shown';
  } catch {
    // Some platforms (e.g. Android Chrome) only allow alerts from a service worker.
    return 'unavailable';
  }
}
