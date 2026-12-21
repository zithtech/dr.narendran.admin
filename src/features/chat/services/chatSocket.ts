import { io, Socket } from 'socket.io-client';

import { getSocketUrl } from '../../../utils/appUrl';
import type { ChatMessage, SendMessagePayload } from '../types/chat';

/**
 * Waits before each reconnect after the server ended or refused a connection:
 * 1s, 2s, 4s ... up to 30s. After MAX_RETRIES in a row it stops, until connect() is
 * called again (another chat opened, tab shown again, network back). The count starts
 * over once a connection has lasted STABLE_AFTER_MS.
 */
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;
const MAX_RETRIES = 10;
const STABLE_AFTER_MS = 30_000;

/** Whether the server refused this login itself, so that trying again is useless. */
function isLoginRefused(err: unknown): boolean {
  const { message, data } = (err ?? {}) as { message?: unknown; data?: { code?: unknown } };
  if (typeof data?.code === 'string') return data.code !== 'UNAVAILABLE';
  // Servers that send no code.
  return typeof message === 'string' && /Authentication|token|revoked|valid|Unauthorized|expired/.test(message);
}

class ChatSocketService {
  private socket: Socket | null = null;
  private currentToken: string | null = null;
  private activeConversationId: string | null = null;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stableTimer: ReturnType<typeof setTimeout> | undefined;
  private eventHandlers: Map<string, Set<(...args: any[]) => void>> = new Map();

  public connect(): Socket | null {
    const token =
      typeof window !== 'undefined'
        ? localStorage.getItem('adminToken') ||
          localStorage.getItem('labClientToken') ||
          localStorage.getItem('clientPortalToken')
        : null;

    if (!token) {
      if (this.socket) {
        this.disconnect();
      }
      return null;
    }

    // Same session: reuse the socket while it is connected or still retrying
    // (`active`), and restart it if it gave up - never open a second one.
    if (this.socket && this.currentToken === token) {
      if (!this.socket.active) this.socket.connect();
      return this.socket;
    }

    // If token has changed or socket is stale, disconnect and cleanly reconnect
    if (this.socket) {
      this.disconnect();
    }

    try {
      this.currentToken = token;

      const socketUrl = getSocketUrl();

      this.socket = io(socketUrl, {
        auth: {
          token: token,
        },
        transports: ['polling', 'websocket'],
        // Keep retrying (with backoff) for as long as the session lasts, so a
        // backend restart or network drop doesn't silence this tab until reload.
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        timeout: 20000,
      });

      this.socket.on('connect', () => {
        clearTimeout(this.retryTimer);
        clearTimeout(this.stableTimer);
        this.stableTimer = setTimeout(() => {
          this.retries = 0;
        }, STABLE_AFTER_MS);
        if (this.activeConversationId) {
          this.joinConversation(this.activeConversationId);
        }
      });

      // Handlers registered before this socket existed. Listeners survive
      // socket.io's automatic reconnects, so they are attached once here and
      // not again on every 'connect' (which used to stack duplicates).
      for (const [event, handlers] of this.eventHandlers.entries()) {
        for (const handler of handlers) {
          this.socket.on(event, handler);
        }
      }

      // The server ends a connection when the account's role changed or its session is
      // over, and socket.io does not reconnect after that by itself. Try again: a changed
      // account connects with its new role, and one that is signed out is refused.
      this.socket.on('disconnect', (reason) => {
        clearTimeout(this.stableTimer);
        if (reason === 'io server disconnect') this.scheduleRetry();
      });

      this.socket.on('connect_error', (err: unknown) => {
        if (isLoginRefused(err)) this.disconnect();
        // Refused for another reason. While `active`, socket.io itself keeps trying.
        else if (this.socket && !this.socket.active) this.scheduleRetry();
      });

      this.socket.on('error', () => {
        // Safely consume socket-level error
      });

      return this.socket;
    } catch {
      return null;
    }
  }

  /** Reconnects after a wait, for as long as the same login is signed in. */
  private scheduleRetry(): void {
    clearTimeout(this.retryTimer);
    if (this.retries >= MAX_RETRIES) return;
    const delay = Math.min(FIRST_RETRY_MS * 2 ** this.retries, MAX_RETRY_MS);
    this.retries += 1;
    // connect() closes the socket when the login is gone, and replaces it when it changed.
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  public disconnect(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.stableTimer);
    this.retries = 0;
    if (this.socket) {
      this.socket.disconnect();
      this.socket.removeAllListeners();
      this.socket = null;
    }
    this.currentToken = null;
    this.activeConversationId = null;
  }

  public isConnected(): boolean {
    return Boolean(this.socket?.connected);
  }

  public joinConversation(conversationId: string): void {
    this.activeConversationId = conversationId;
    if (this.socket?.connected) {
      this.socket.emit('chat:join', { conversationId });
      this.socket.emit('CHAT_OPENED', { conversationId });
    } else {
      this.connect();
    }
  }

  public leaveConversation(conversationId: string): void {
    if (this.activeConversationId === conversationId) {
      this.activeConversationId = null;
    }
    if (this.socket?.connected) {
      this.socket.emit('chat:leave', { conversationId });
      this.socket.emit('CHAT_CLOSED', { conversationId });
    }
  }

  public sendMessage(
    payload: SendMessagePayload,
    callback?: (res: { success: boolean; data?: ChatMessage; error?: string }) => void,
  ): void {
    if (this.socket?.connected) {
      this.socket.emit('chat:send', payload, callback);
    } else if (callback) {
      callback({ success: false, error: 'Socket not connected' });
    }
  }

  public sendTyping(conversationId: string, isTyping: boolean): void {
    if (this.socket?.connected) {
      this.socket.emit('chat:typing', { conversationId, isTyping });
    }
  }

  public markAsRead(conversationId: string, messageIds: string[]): void {
    if (this.socket?.connected && messageIds.length > 0) {
      this.socket.emit('chat:read', { conversationId, messageIds });
    }
  }

  public on(event: string, handler: (...args: any[]) => void): void {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, new Set());
    }
    this.eventHandlers.get(event)!.add(handler);

    if (this.socket) {
      this.socket.on(event, handler);
    }
  }

  public off(event: string, handler: (...args: any[]) => void): void {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.eventHandlers.delete(event);
      }
    }

    if (this.socket) {
      this.socket.off(event, handler);
    }
  }
}

export const chatSocket = new ChatSocketService();
