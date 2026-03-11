import type { WsClientMessage, WsServerMessage } from "@tapster/shared";

/** Thin wrapper around a raw WebSocket providing typed messaging and auto-reconnect. */
export interface WsClient {
  /** Subscribe to incoming server messages. Returns an unsubscribe function. */
  onMessage(handler: (msg: WsServerMessage) => void): () => void;
  /** Send a typed client message. Silently drops if the socket is not open. */
  send(msg: WsClientMessage): void;
  /** Permanently close the connection and stop reconnecting. */
  destroy(): void;
}

/**
 * Creates a WebSocket client that connects using the given auth token.
 * Automatically reconnects on close with a 2-second backoff.
 */
export function createWsClient(token: string): WsClient {
  const handlers = new Set<(msg: WsServerMessage) => void>();
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  function connect() {
    if (destroyed) return;

    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(
      `${protocol}://${window.location.host}/ws?token=${token}`,
    );

    ws.onopen = () => {
      // Connection established
    };

    ws.onmessage = (event) => {
      try {
        const msg: WsServerMessage = JSON.parse(event.data as string);
        handlers.forEach((handler) => handler(msg));
      } catch {
        // Invalid message, ignore
      }
    };

    ws.onclose = () => {
      ws = null;
      if (!destroyed) {
        reconnectTimer = setTimeout(connect, 2000);
      }
    };

    ws.onerror = () => {
      // Will trigger onclose
    };
  }

  connect();

  return {
    onMessage(handler: (msg: WsServerMessage) => void): () => void {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },

    send(msg: WsClientMessage): void {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    },

    destroy(): void {
      destroyed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        ws.onclose = null;
        ws.close();
        ws = null;
      }
      handlers.clear();
    },
  };
}
