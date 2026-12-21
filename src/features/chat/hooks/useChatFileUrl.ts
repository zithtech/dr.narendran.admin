import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { useMediaToken } from '../../../hooks/useMediaToken';
import { resolveImageUrl } from '../../../utils/doctorAvatar';
import type { ChatMessage } from '../types/chat';
import { fetchFreshLink, needsSignedLink } from '../utils/attachmentLink';

/**
 * The URL to load a chat message's file from.
 *
 * Usually the message brings a signed link, used as it is. An older message, or
 * one relayed from the mobile app, can bring a link to our image proxy instead;
 * the proxy refuses chat files, so a signed link for this message is fetched
 * first (the server gives it to participants only).
 */
export function useChatFileUrl(message: ChatMessage): {
  /** Empty while the signed link is being fetched, or when none could be. */
  url: string;
  /** No signed link could be fetched. `renew` tries again. */
  linkFailed: boolean;
  /** Fetches a new link and shows it. Resolves to it, or to null when there is none. */
  renew: () => Promise<string | null>;
} {
  // Re-render with each new media token, so that a proxy URL built here carries it.
  useMediaToken();
  const rawUrl = message.attachment_url ?? message.attachmentUrl ?? '';
  const [fresh, setFresh] = useState<{ from: string; url: string } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  // A fetched link is only used until the message itself brings a newer one.
  const current = fresh?.from === rawUrl ? fresh.url : rawUrl;
  const needsLink = needsSignedLink(current);

  const messageId = message.id;
  const conversationId = message.conversation_id ?? message.conversationId;

  const apply = useCallback(
    (link: string | null): string | null => {
      const usable = link && !needsSignedLink(link) ? link : null;
      // At once, so that the caller can use the element with its new URL.
      flushSync(() => {
        setFailedFor(usable ? null : rawUrl);
        if (usable) setFresh({ from: rawUrl, url: usable });
      });
      return usable && (resolveImageUrl(usable) ?? usable);
    },
    [rawUrl],
  );

  useEffect(() => {
    if (!needsLink) return undefined;
    let cancelled = false;
    void fetchFreshLink({ id: messageId, conversation_id: conversationId }).then((link) => {
      if (!cancelled) apply(link);
    });
    return () => {
      cancelled = true;
    };
  }, [needsLink, messageId, conversationId, apply]);

  const renew = useCallback(
    async () => apply(await fetchFreshLink({ id: messageId, conversation_id: conversationId })),
    [messageId, conversationId, apply],
  );

  return {
    url: needsLink ? '' : (resolveImageUrl(current) ?? current),
    linkFailed: needsLink && failedFor === rawUrl,
    renew,
  };
}
