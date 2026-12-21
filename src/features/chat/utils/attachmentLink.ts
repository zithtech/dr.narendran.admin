import { resolveImageUrl } from '../../../utils/doctorAvatar';
import { authenticateApiMediaUrl } from '../../../utils/mediaAuth';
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

/** Folders the image proxy does not serve; the same list as the server's isPrivateKey. */
const PRIVATE_FOLDER =
  /(?:^|[/=])(?:lab_reports|medical-documents|staff_documents|prescriptions|chats?)\//i;

/**
 * True for a URL that would load a private file through our image proxy, which
 * refuses it: such a file only opens through its own signed link.
 */
export function needsSignedLink(url: string): boolean {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return false;
  let target = resolveImageUrl(url) ?? url;
  if (!authenticateApiMediaUrl(target)) {
    // A signed link or another site; or a storage key saved without a URL around it.
    return !/^[a-z][a-z0-9+.-]*:/i.test(target) && PRIVATE_FOLDER.test(target);
  }
  // The key is encoded once for each proxy link wrapped in another.
  for (let depth = 0; depth < 5 && !PRIVATE_FOLDER.test(target); depth++) {
    try {
      target = decodeURIComponent(target);
    } catch {
      break;
    }
  }
  return PRIVATE_FOLDER.test(target);
}

/**
 * A new link for the message's file, or null when there is none (e.g. not sent yet).
 * It is returned as the server gave it: pass it through resolveImageUrl each time
 * it is used, so that one of our proxy URLs carries the media token of that moment.
 */
export async function fetchFreshLink(
  message: Pick<ChatMessage, 'id'> & Partial<Pick<ChatMessage, 'conversation_id' | 'conversationId'>>,
): Promise<string | null> {
  const conversationId = message.conversation_id || message.conversationId;
  if (!conversationId || !message.id) return null;
  try {
    const { downloadUrl } = await chatApi.getAttachmentDownloadUrl(conversationId, message.id);
    return downloadUrl || null;
  } catch {
    return null;
  }
}
