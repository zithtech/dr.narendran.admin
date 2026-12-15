import type { ChatMessage, DeleteMessageType } from '../types/chat';

const timeOf = (m: ChatMessage): number =>
  new Date(m.created_at ?? m.sent_at ?? 0).getTime();

/** Leaves out messages from before the user cleared this chat on this device. */
export function dropCleared(conversationId: string, messages: ChatMessage[]): ChatMessage[] {
  let clearedAt: string | null = null;
  try {
    clearedAt = localStorage.getItem(`chat_cleared_at_${conversationId}`);
  } catch {
    // Storage is unavailable: nothing was cleared.
  }
  if (!clearedAt) return messages;
  const cleared = new Date(clearedAt).getTime();
  return messages.filter((m) => timeOf(m) > cleared);
}

/**
 * Adds a page of older messages (oldest first) to those shown. A message in
 * both is kept once, as shown, since live updates may have changed it. The page
 * goes above the rest, except above single search results from further back.
 */
export function mergeOlderMessages(shown: ChatMessage[], page: ChatMessage[]): ChatMessage[] {
  const first = page[0];
  if (!first) return shown;
  const shownById = new Map(shown.map((m) => [m.id, m]));
  const pageIds = new Set(page.map((m) => m.id));
  const rest = shown.filter((m) => !pageIds.has(m.id));
  const start = timeOf(first);
  const isBefore = (m: ChatMessage) => !m.id.startsWith('temp-') && timeOf(m) < start;
  return [
    ...rest.filter(isBefore),
    ...page.map((m) => shownById.get(m.id) ?? m),
    ...rest.filter((m) => !isBefore(m)),
  ];
}

/**
 * Puts the saved message in place of the local copy shown while it was sent.
 * The server also announces it to this screen, so it may be in the list already.
 */
export function settleSentMessage(
  shown: ChatMessage[],
  tempId: string,
  saved: ChatMessage,
): ChatMessage[] {
  if (!shown.some((m) => m.id === tempId)) return shown;
  return shown
    .filter((m) => m.id !== saved.id)
    .map((m) => (m.id === tempId ? { ...m, ...saved } : m));
}

/** Removes a message deleted for this user, or leaves a placeholder for everyone. */
export function applyDeletion(
  shown: ChatMessage[],
  messageId: string,
  deleteType: DeleteMessageType,
): ChatMessage[] {
  if (deleteType === 'FOR_ME') return shown.filter((m) => m.id !== messageId);
  return shown.map((m) =>
    m.id === messageId
      ? {
          ...m,
          is_deleted: true,
          message: 'This message was deleted',
          content: 'This message was deleted',
          attachment_url: null,
          attachmentUrl: null,
          storage_key: null,
          storageKey: null,
        }
      : m,
  );
}
