import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  return {
    handlers,
    socket: {
      active: false,
      connected: false,
      on: (event: string, fn: (...args: unknown[]) => void) => handlers.set(event, fn),
      connect: vi.fn(),
      disconnect: vi.fn(),
      removeAllListeners: vi.fn(),
      emit: vi.fn(),
    },
  };
});
vi.mock('socket.io-client', () => ({ io: () => fake.socket }));

import { chatSocket } from '../services/chatSocket';

const lose = (reason: string) => {
  fake.handlers.get('disconnect')?.(reason);
  vi.advanceTimersByTime(1_000);
};

describe('chat socket ended by the server', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem('adminToken', 'a.b.c');
    fake.socket.connect.mockClear();
    chatSocket.connect();
  });
  afterEach(() => {
    chatSocket.disconnect();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('reconnects once, and not again when it is ended right away', () => {
    lose('io server disconnect');
    expect(fake.socket.connect).toHaveBeenCalledOnce();
    lose('io server disconnect');
    expect(fake.socket.connect).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(30_000);
    lose('io server disconnect');
    expect(fake.socket.connect).toHaveBeenCalledTimes(2);
  });

  it('leaves other disconnects to socket.io, and stays off after a sign-out', () => {
    vi.advanceTimersByTime(60_000);
    lose('transport close');
    expect(fake.socket.connect).not.toHaveBeenCalled();

    fake.handlers.get('disconnect')?.('io server disconnect');
    chatSocket.disconnect();
    vi.advanceTimersByTime(1_000);
    expect(fake.socket.connect).not.toHaveBeenCalled();
  });
});
