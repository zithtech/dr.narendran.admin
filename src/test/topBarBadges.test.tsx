import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '../features/chat/api/chatApi';
import { useChatUnreadCount } from '../features/chat/hooks/useChatUnreadCount';
import { useUnreadCount } from '../features/notifications/hooks/useNotifications';
import api from '../utils/api';

// The socket stand-in keeps the handlers so a test can fire server events.
const socketHandlers = vi.hoisted(() => new Map<string, Set<() => void>>());
vi.mock('../features/chat/services/chatSocket', () => ({
  chatSocket: {
    isConnected: () => false,
    on: (event: string, handler: () => void) => {
      if (!socketHandlers.has(event)) socketHandlers.set(event, new Set());
      socketHandlers.get(event)!.add(handler);
    },
    off: (event: string, handler: () => void) => socketHandlers.get(event)?.delete(handler),
  },
}));
const fire = (event: string) => {
  for (const handler of socketHandlers.get(event) ?? []) handler();
};

/** Every GET sent; the server answers from `answers`, a 404 for anything else. */
let sent: string[] = [];
let answers: Record<string, unknown> = {};
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  socketHandlers.clear();
  answers = { 'chat/unread-count': { success: true, data: { count: 3 } }, 'notifications/unread-count': { count: 5 } };
  api.defaults.adapter = (config: InternalAxiosRequestConfig) => {
    const url = String(config.url).replace(/^\//, '');
    sent.push(url);
    const response = { data: answers[url], status: url in answers ? 200 : 404, statusText: '', headers: {}, config };
    return url in answers
      ? Promise.resolve(response)
      : Promise.reject(new AxiosError('Not found', '404', config, null, response));
  };
});
afterEach(() => {
  api.defaults.adapter = original;
  vi.useRealTimers();
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const count = (url: string) => sent.filter((s) => s === url).length;

describe('the chat badge count', () => {
  it('asks the count alone, not every conversation', async () => {
    expect(await chatApi.getUnreadCount()).toBe(3);
    expect(sent).toEqual(['chat/unread-count']);
  });

  it('adds up the conversations on a server from before the count endpoint', async () => {
    answers = { 'chat/conversations': { data: [{ unread_count: 2 }, { unread_count: '4' }, {}] } };
    expect(await chatApi.getUnreadCount()).toBe(6);
    expect(sent).toEqual(['chat/unread-count', 'chat/conversations']);
  });
});

describe('useChatUnreadCount', () => {
  async function mounted() {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = renderHook(() => useChatUnreadCount(true), { wrapper });
    await waitFor(() => expect(hook.result.current).toBe(3));
    return hook;
  }
  const settle = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

  it('does not ask again on a timer', async () => {
    await mounted();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(count('chat/unread-count')).toBe(1);
  });

  it('asks again after a reconnect, but not on the first connect', async () => {
    await mounted();
    fire('connect');
    await settle();
    expect(count('chat/unread-count')).toBe(1);

    fire('connect');
    await settle();
    expect(count('chat/unread-count')).toBe(2);
  });

  it('asks again when a message comes in', async () => {
    await mounted();
    fire('chat:message');
    await settle();
    expect(count('chat/unread-count')).toBe(2);
  });

  it('asks again when the tab is shown after a minute or more hidden, not after a moment', async () => {
    await mounted();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    const show = async (hiddenFor: number) => {
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(hiddenFor);
      });
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
    };

    await show(5_000);
    expect(count('chat/unread-count')).toBe(1);
    await show(61_000);
    expect(count('chat/unread-count')).toBe(2);
    visibility.mockRestore();
  });
});

describe('useUnreadCount (the bell)', () => {
  it('does not ask again on a timer: the socket sends the count', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const hook = renderHook(() => useUnreadCount(true), { wrapper });
    await waitFor(() => expect(hook.result.current.data).toBe(5));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(count('notifications/unread-count')).toBe(1);
  });
});
