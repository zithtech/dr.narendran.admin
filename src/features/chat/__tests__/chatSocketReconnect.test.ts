import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A stand-in for the socket.io client: the server's side is played by the test.
 * As in the real one, a socket ended or refused by the server is not `active`.
 */
const net = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  const sockets: ReturnType<typeof makeSocket>[] = [];
  function makeSocket(token: string) {
    const handlers: [string, Handler][] = [];
    const socket = {
      token,
      active: true,
      connected: false,
      on: (event: string, fn: Handler) => handlers.push([event, fn]),
      off: vi.fn(),
      connect: vi.fn(() => {
        socket.active = true;
      }),
      disconnect: vi.fn(() => {
        socket.active = false;
        socket.connected = false;
      }),
      removeAllListeners: () => handlers.splice(0),
      emit: vi.fn(),
      fire: (event: string, ...args: unknown[]) => {
        for (const [name, fn] of [...handlers]) if (name === event) fn(...args);
      },
      accept: () => {
        socket.connected = true;
        socket.fire('connect');
      },
      end: (reason = 'io server disconnect') => {
        socket.connected = false;
        socket.active = reason !== 'io server disconnect';
        socket.fire('disconnect', reason);
      },
      refuse: (message: string, code?: string) => {
        socket.active = false;
        socket.fire('connect_error', Object.assign(new Error(message), code ? { data: { code } } : {}));
      },
    };
    return socket;
  }
  return {
    sockets,
    io: (_url: string, options: { auth: { token: string } }) => {
      const socket = makeSocket(options.auth.token);
      sockets.push(socket);
      return socket;
    },
  };
});
vi.mock('socket.io-client', () => ({ io: net.io }));

import { chatSocket } from '../services/chatSocket';

const socket = () => net.sockets.at(-1)!;
const joins = () =>
  socket()
    .emit.mock.calls.filter(([event]) => event === 'chat:join')
    .map(([, data]) => (data as { conversationId: string }).conversationId);

beforeEach(() => {
  vi.useFakeTimers();
  net.sockets.length = 0;
  localStorage.setItem('adminToken', 'login-1');
  chatSocket.connect();
  socket().accept();
});
afterEach(() => {
  chatSocket.disconnect();
  localStorage.clear();
  vi.useRealTimers();
});

describe('a connection ended by the server', () => {
  it('comes back after each of two role changes within 30 seconds, and rejoins the open chat', () => {
    chatSocket.joinConversation('c1');
    expect(joins()).toEqual(['c1']);

    socket().end();
    vi.advanceTimersByTime(1_000);
    expect(socket().connect).toHaveBeenCalledTimes(1);
    socket().accept();
    expect(joins()).toEqual(['c1', 'c1']);

    vi.advanceTimersByTime(5_000);
    socket().end();
    vi.advanceTimersByTime(2_000);
    expect(socket().connect).toHaveBeenCalledTimes(2);
    socket().accept();
    expect(joins()).toEqual(['c1', 'c1', 'c1']);
    expect(chatSocket.isConnected()).toBe(true);
    expect(net.sockets).toHaveLength(1);
  });

  it('is retried less and less often, a limited number of times, until asked again', () => {
    for (const wait of [1, 2, 4, 8, 16, 30, 30, 30, 30, 30]) {
      const before = socket().connect.mock.calls.length;
      socket().end();
      vi.advanceTimersByTime(wait * 1_000 - 1);
      expect(socket().connect).toHaveBeenCalledTimes(before);
      vi.advanceTimersByTime(1);
      expect(socket().connect).toHaveBeenCalledTimes(before + 1);
      socket().accept();
    }
    socket().end();
    vi.advanceTimersByTime(600_000);
    expect(socket().connect).toHaveBeenCalledTimes(10);

    chatSocket.connect();
    expect(socket().connect).toHaveBeenCalledTimes(11);
  });

  it('starts over with short waits after a connection that lasted', () => {
    for (const wait of [1_000, 2_000]) {
      socket().end();
      vi.advanceTimersByTime(wait);
      socket().accept();
    }
    vi.advanceTimersByTime(30_000);
    socket().end();
    vi.advanceTimersByTime(1_000);
    expect(socket().connect).toHaveBeenCalledTimes(3);
  });

  it('leaves network losses to socket.io', () => {
    socket().end('transport close');
    vi.advanceTimersByTime(60_000);
    expect(socket().connect).not.toHaveBeenCalled();
  });
});

describe('stops retrying', () => {
  it('after a sign-out', () => {
    socket().end();
    localStorage.removeItem('adminToken');
    chatSocket.disconnect();
    vi.advanceTimersByTime(600_000);
    expect(socket().connect).not.toHaveBeenCalled();
    expect(net.sockets).toHaveLength(1);
  });

  it('after a sign-out in another tab, which did not close this socket', () => {
    socket().end();
    localStorage.removeItem('adminToken');
    vi.advanceTimersByTime(600_000);
    expect(socket().connect).not.toHaveBeenCalled();
    expect(net.sockets).toHaveLength(1);
  });

  it.each([
    ['Session is no longer valid', 'UNAUTHORIZED'],
    ['Something new', 'UNAUTHORIZED'],
    ['Your session has expired.', undefined],
  ])('when the login is refused: %s', (message, code) => {
    socket().end();
    vi.advanceTimersByTime(1_000);
    socket().refuse(message, code);
    vi.advanceTimersByTime(600_000);
    expect(socket().connect).toHaveBeenCalledTimes(1);
    expect(socket().disconnect).toHaveBeenCalled();
  });
});

it('keeps trying when the server is only unavailable for a moment', () => {
  chatSocket.joinConversation('c1');
  socket().end();
  vi.advanceTimersByTime(1_000);
  socket().refuse('Temporarily unavailable', 'UNAVAILABLE');
  vi.advanceTimersByTime(2_000);
  expect(socket().connect).toHaveBeenCalledTimes(2);
  socket().accept();
  expect(joins()).toEqual(['c1', 'c1']);
});

it('connects as the new account when another one signed in meanwhile', () => {
  socket().end();
  localStorage.setItem('adminToken', 'login-2');
  vi.advanceTimersByTime(1_000);
  expect(net.sockets.map((s) => s.token)).toEqual(['login-1', 'login-2']);
});
