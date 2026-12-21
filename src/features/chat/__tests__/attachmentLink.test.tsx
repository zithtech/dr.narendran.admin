import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearMediaTokens, storeMediaToken } from '../../../utils/mediaAuth';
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

describe('chat files behind our own proxy', () => {
  const jwt = (sub: string) => {
    const enc = (o: object) =>
      btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `${enc({ alg: 'HS256' })}.${enc({ sub, exp: now / 1000 + 7200 })}.sig`;
  };
  const SESSION = jwt('admin');
  const proxied = (name: string, exp: number) =>
    `/api/proxy/image?key=uploads%2F${name}&exp=${now / 1000 + exp}&sig=x`;
  const srcOf = (el: Element | null) => new URL(el?.getAttribute('src') ?? '', 'http://localhost').searchParams;
  const message = (type: 'IMAGE' | 'VOICE', url: string) =>
    ({
      id: 'm1',
      conversation_id: 'c1',
      message_type: type,
      attachment_url: url,
      attachment_name: type === 'IMAGE' ? 'a.png' : 'a.webm',
      attachment_type: type === 'IMAGE' ? 'image/png' : 'audio/webm',
      duration: 60,
    }) as unknown as ChatMessage;
  const renew = (token: string) => act(() => storeMediaToken('admin', SESSION, token, 900));

  beforeEach(() => {
    localStorage.setItem('adminToken', SESSION);
    clearMediaTokens();
  });
  afterEach(() => {
    localStorage.clear();
    clearMediaTokens();
  });

  it('tries an image again when the token arrives after it failed', async () => {
    render(<ChatMessageAttachment message={message('IMAGE', proxied('a.png', 600))} mine={false} />);
    fireEvent.error(screen.getByAltText('a.png'));
    await waitFor(() => expect(screen.queryByAltText('a.png')).toBeNull());

    renew('t1');
    expect(srcOf(screen.getByAltText('a.png')).get('token')).toBe('t1');
  });

  it('gives a link fetched after expiry the new token at each renewal', async () => {
    vi.spyOn(chatApi, 'getAttachmentDownloadUrl').mockResolvedValue({
      downloadUrl: proxied('fresh.png', 600),
      fileName: 'a.png',
      mimeType: 'image/png',
    });
    renew('t1');
    render(<ChatMessageAttachment message={message('IMAGE', proxied('a.png', -60))} mine={false} />);
    fireEvent.error(screen.getByAltText('a.png'));
    await waitFor(() => expect(srcOf(screen.getByAltText('a.png')).get('key')).toBe('uploads/fresh.png'));
    expect(srcOf(screen.getByAltText('a.png')).get('token')).toBe('t1');

    renew('t2');
    expect(srcOf(screen.getByAltText('a.png')).get('key')).toBe('uploads/fresh.png');
    expect(srcOf(screen.getByAltText('a.png')).get('token')).toBe('t2');
  });

  it('does not interrupt a playing voice message, and keeps its place when it takes the new link', () => {
    renew('t1');
    const { container } = render(
      <ChatMessageAttachment message={message('VOICE', proxied('a.webm', 600))} mine={false} />,
    );
    const audio = container.querySelector('audio')!;
    fireEvent(audio, new Event('playing'));
    audio.currentTime = 12;
    fireEvent(audio, new Event('timeupdate'));

    renew('t2');
    expect(srcOf(audio).get('token')).toBe('t1');

    const seek = vi.spyOn(audio, 'currentTime', 'set');
    fireEvent(audio, new Event('pause'));
    expect(srcOf(audio).get('token')).toBe('t2');
    expect(seek).toHaveBeenLastCalledWith(12);
  });

  it('lets a voice message that failed be played once there is a token', () => {
    const { container } = render(
      <ChatMessageAttachment message={message('VOICE', proxied('a.webm', 600))} mine={false} />,
    );
    fireEvent(container.querySelector('audio')!, new Event('error'));
    expect(screen.getByText('Failed to load audio')).toBeTruthy();
    renew('t1');
    expect(screen.queryByText('Failed to load audio')).toBeNull();
    expect(srcOf(container.querySelector('audio')).get('token')).toBe('t1');
  });
});
