import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearMediaTokens, storeMediaToken } from '../../../utils/mediaAuth';
import { chatApi } from '../api/chatApi';
import { ChatMessageAttachment } from '../components/ChatMessageAttachment';
import type { ChatMessage } from '../types/chat';
import { needsSignedLink } from '../utils/attachmentLink';

/**
 * The image proxy does not serve chat files. A message that brings a proxy URL
 * for its file (older messages, some from the mobile app) must load it through a
 * signed link fetched for that message, and never ask the proxy.
 */

const enc = encodeURIComponent;
const S3 = 'https://b.s3.ap-south-1.amazonaws.com';
const signed = (name: string, ageMinutes = 0) => {
  const date = new Date(Date.now() - ageMinutes * 60_000).toISOString().replace(/[-:]|\.\d+/g, '');
  return `${S3}/chat/c1/${name}?X-Amz-Date=${date}&X-Amz-Expires=900&X-Amz-Signature=x`;
};
const jwt = () => {
  const part = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${part({ alg: 'HS256' })}.${part({ sub: 'a', exp: Math.floor(Date.now() / 1000) + 7200 })}.sig`;
};
const SESSION = jwt();

const message = (kind: 'IMAGE' | 'VOICE', url: string, extra: Partial<ChatMessage> = {}) =>
  ({
    id: 'm1',
    conversation_id: 'c1',
    message_type: kind,
    attachment_url: url,
    attachment_name: kind === 'IMAGE' ? 'a.png' : 'a.webm',
    attachment_type: kind === 'IMAGE' ? 'image/png' : 'audio/webm',
    ...extra,
  }) as unknown as ChatMessage;

const getLink = () => vi.spyOn(chatApi, 'getAttachmentDownloadUrl');
const link = (downloadUrl: string) => ({ downloadUrl, fileName: 'a', mimeType: 'x/y' });
const audio = () => document.querySelector('audio');

beforeEach(() => {
  localStorage.setItem('adminToken', SESSION);
  clearMediaTokens();
  storeMediaToken('admin', SESSION, 't1', 900);
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  clearMediaTokens();
});

describe('needsSignedLink', () => {
  it.each([
    `/api/proxy/image?key=${enc('chat/c1/a.png')}`,
    `/api/proxy/image?key=${enc('uploads/chats/c1/a.png')}&exp=1&sig=x`,
    `/api/proxy/image?url=${enc(signed('a.png'))}`,
    `/api/proxy/image?url=${enc(`${window.location.origin}/api/proxy/image?key=${enc('chat/c1/a.png')}`)}`,
    `/api/patients/proxy-image?key=${enc('lab_reports/p/a.png')}`,
    `${S3}/chat/c1/a.png`,
    'chat/c1/a.png',
  ])('is true for a private file behind the proxy: %s', (url) => {
    expect(needsSignedLink(url)).toBe(true);
  });

  it.each([
    signed('a.png'),
    'blob:http://localhost/1',
    'data:image/png;base64,AAAA',
    'https://example.com/chat/a.png',
    `/api/proxy/image?key=${enc('avatars/a.png')}`,
    `/api/proxy/image?key=${enc('uploads/chatty/a.png')}`,
    '',
  ])('is false for anything else: %s', (url) => {
    expect(needsSignedLink(url)).toBe(false);
  });
});

describe('a chat file that comes as a proxy URL', () => {
  it('shows an image through a signed link, never asking the proxy', async () => {
    const fresh = signed('fresh.png');
    const api = getLink().mockResolvedValue(link(fresh));
    render(<ChatMessageAttachment message={message('IMAGE', `/api/proxy/image?key=${enc('chat/c1/a.png')}`)} mine={false} />);
    expect(screen.getByRole('status', { name: 'Loading a.png' })).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();

    expect((await screen.findByAltText('a.png')).getAttribute('src')).toBe(fresh);
    expect(api).toHaveBeenCalledExactlyOnceWith('c1', 'm1');

    // A new media token is no reason to fetch or change anything.
    act(() => storeMediaToken('admin', SESSION, 't2', 900));
    expect(screen.getByAltText('a.png').getAttribute('src')).toBe(fresh);
    expect(api).toHaveBeenCalledOnce();
  });

  it('plays a voice message through a signed link', async () => {
    const fresh = signed('fresh.webm');
    getLink().mockResolvedValue(link(fresh));
    render(<ChatMessageAttachment message={message('VOICE', `/api/proxy/image?key=${enc('chat/c1/a.webm')}`)} mine={false} />);
    expect(audio()?.getAttribute('src')).toBeNull();
    await waitFor(() => expect(audio()?.getAttribute('src')).toBe(fresh));

    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    fireEvent.click(screen.getByTitle('Play voice message'));
    await waitFor(() => expect(play).toHaveBeenCalled());
  });

  it('renews the fetched link when it has expired in turn', async () => {
    const api = getLink()
      .mockResolvedValueOnce(link(signed('first.png', 20)))
      .mockResolvedValueOnce(link(signed('second.png')));
    render(<ChatMessageAttachment message={message('IMAGE', `/api/proxy/image?key=${enc('chat/c1/a.png')}`)} mine={false} />);
    fireEvent.error(await screen.findByAltText('a.png'));
    await waitFor(() => expect(screen.getByAltText('a.png').getAttribute('src')).toContain('second.png'));
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('shows no file to somebody the server refuses, and asks only once', async () => {
    const api = getLink().mockRejectedValue(new Error('403'));
    const url = `/api/proxy/image?key=${enc('chat/c1/a.png')}`;
    const { container, rerender } = render(<ChatMessageAttachment message={message('IMAGE', url)} mine={false} />);
    expect(await screen.findByTitle('Download a.png')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    rerender(<ChatMessageAttachment message={message('IMAGE', url)} mine={false} />);
    expect(api).toHaveBeenCalledOnce();
  });

  it('lets a refused voice message be tried again', async () => {
    const api = getLink().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(link(signed('a.webm')));
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockReturnValue();
    render(<ChatMessageAttachment message={message('VOICE', `/api/proxy/image?key=${enc('chat/c1/a.webm')}`)} mine={false} />);
    fireEvent.click(await screen.findByTitle('Retry loading audio'));
    await waitFor(() => expect(audio()?.getAttribute('src')).toBeTruthy());
    expect(screen.queryByText('Failed to load audio')).toBeNull();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('is not fooled by a server that answers with another proxy URL', async () => {
    const url = `/api/proxy/image?key=${enc('chat/c1/a.png')}`;
    const api = getLink().mockResolvedValue(link(url));
    render(<ChatMessageAttachment message={message('IMAGE', url)} mine={false} />);
    expect(await screen.findByTitle('Download a.png')).toBeTruthy();
    expect(api).toHaveBeenCalledOnce();
  });
});

it('uses a signed link the message brings as it is, without asking the server', () => {
  const api = getLink();
  for (const kind of ['IMAGE', 'VOICE'] as const) {
    const url = signed(kind);
    const { container, unmount } = render(<ChatMessageAttachment message={message(kind, url)} mine={false} />);
    expect(container.querySelector('img, audio')?.getAttribute('src')).toBe(url);
    unmount();
  }
  expect(api).not.toHaveBeenCalled();
});
