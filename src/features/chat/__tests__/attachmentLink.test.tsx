import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '../api/chatApi';
import { ChatMessageAttachment } from '../components/ChatMessageAttachment';
import type { ChatMessage } from '../types/chat';
import { isLinkExpired } from '../utils/attachmentLink';

const signed = (date: string) =>
  `https://b.s3.ap-south-1.amazonaws.com/chat/c/a.png?X-Amz-Date=${date}&X-Amz-Expires=900&X-Amz-Signature=x`;

const now = Date.UTC(2026, 0, 1, 12, 0, 0);

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('isLinkExpired', () => {
  it('reads the expiry of S3 links and of our own file links', () => {
    expect(isLinkExpired(signed('20260101T115000Z'))).toBe(false);
    expect(isLinkExpired(signed('20260101T114000Z'))).toBe(true);
    expect(isLinkExpired(`/api/proxy/image?key=chat%2Fa&exp=${now / 1000 + 60}&sig=x`)).toBe(false);
    expect(isLinkExpired(`/api/proxy/image?key=chat%2Fa&exp=${now / 1000 - 60}&sig=x`)).toBe(true);
    expect(isLinkExpired('blob:http://localhost/1')).toBe(false);
    expect(isLinkExpired('https://example.com/a.png')).toBe(false);
  });
});

describe('ChatMessageAttachment', () => {
  it('opens an image through a new link when its own has expired', async () => {
    const fresh = signed('20260101T120000Z');
    const getLink = vi
      .spyOn(chatApi, 'getAttachmentDownloadUrl')
      .mockResolvedValue({ downloadUrl: fresh, fileName: 'a.png', mimeType: 'image/png' });
    const onOpenImage = vi.fn();
    const message = {
      id: 'm1',
      conversation_id: 'c1',
      message_type: 'IMAGE',
      attachment_url: signed('20260101T110000Z'),
      attachment_name: 'a.png',
      attachment_type: 'image/png',
    } as unknown as ChatMessage;
    render(<ChatMessageAttachment message={message} mine={false} onOpenImage={onOpenImage} />);
    fireEvent.click(screen.getByAltText('a.png'));
    await waitFor(() => expect(onOpenImage).toHaveBeenCalledWith(fresh, 'a.png'));
    expect(getLink).toHaveBeenCalledWith('c1', 'm1');
  });
});
