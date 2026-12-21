import { io, Socket } from 'socket.io-client';

import { getSocketUrl } from '../../../utils/appUrl';
import type { ChatMessage, SendMessagePayload } from '../types/chat';

/** A second disconnect by the server within this time is not followed by a reconnect. */
const RECONNECT_ONCE_WITHIN_MS = 30_000;

class ChatSocketService {
  private socket: Socket | null = null;
  private currentToken: string | null = null;
  private activeConversationId: string | null = null;
  private lastServerDisconnect = 0;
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

      // The server ends a connection when the account's role changed or its session is over,
      // and socket.io does not reconnect after that by itself. Try once: a changed account
      // connects with its new role, and one that is signed out is refused.
      const socket = this.socket;
      socket.on('disconnect', (reason) => {
        if (reason !== 'io server disconnect') return;
        const now = Date.now();
        if (now - this.lastServerDisconnect < RECONNECT_ONCE_WITHIN_MS) return;
        this.lastServerDisconnect = now;
        setTimeout(() => {
          if (this.socket === socket && !socket.active) socket.connect();
        }, 1000);
      });

      this.socket.on('connect_error', (err: any) => {
        // If authentication error or invalid session, halt automatic reconnect loop
        const msg = String(err?.message || '');
        if (
          msg.includes('Authentication') ||
          msg.includes('token') ||
          msg.includes('revoked') ||
          msg.includes('valid') ||
          msg.includes('Unauthorized')
        ) {
          this.disconnect();
        }
      });

      this.socket.on('error', () => {
        // Safely consume socket-level error
      });

      return this.socket;
    } catch {
      return null;
    }
  }

  public disconnect(): void {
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
