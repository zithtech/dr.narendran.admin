import { chatApi } from '../api/chatApi';
import type { ChatMessage } from '../types/chat';

/**
 * Links to chat files stop working after 15 minutes, but a conversation can stay
 * open for longer. True when the link has expired or is about to.
 */
export function isLinkExpired(url: string): boolean {
  try {
    const query = new URL(url, window.location.origin).searchParams;
    let expiresAt = Number(query.get('exp')) * 1000;
    const signedAt = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(query.get('X-Amz-Date') ?? '');
    if (signedAt) {
      const [year, month, day, hour, minute, second] = signedAt.slice(1).map(Number) as [
        number, number, number, number, number, number,
      ];
      expiresAt =
        Date.UTC(year, month - 1, day, hour, minute, second) + Number(query.get('X-Amz-Expires')) * 1000;
    }
    return expiresAt > 0 && Date.now() > expiresAt - 10_000;
  } catch {
    return false;
  }
}

/**
 * A new link for the message's file, or null when there is none (e.g. not sent yet).
 * It is returned as the server gave it: pass it through resolveImageUrl each time
 * it is used, so that one of our proxy URLs carries the media token of that moment.
 */
export async function fetchFreshLink(message: ChatMessage): Promise<string | null> {
  const conversationId = message.conversation_id || message.conversationId;
  if (!conversationId || !message.id) return null;
  try {
    const { downloadUrl } = await chatApi.getAttachmentDownloadUrl(conversationId, message.id);
    return downloadUrl || null;
  } catch {
    return null;
  }
}
