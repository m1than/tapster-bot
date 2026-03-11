import { useEffect, useRef } from "react";
import { WS_EVENTS } from "@tapster/shared";
import type { WsServerMessage } from "@tapster/shared";
import { createWsClient, type WsClient } from "@/lib/ws-client";
import { useGameStore } from "@/stores/game.store";

/**
 * Manages the WebSocket lifecycle and routes incoming server messages to the game store.
 * @returns The active {@link WsClient} instance, or `null` when not connected.
 */
export function useWebSocket(): WsClient | null {
  const wsClientRef = useRef<WsClient | null>(null);
  const token = useGameStore((s) => s.token);
  const setServerTotal = useGameStore((s) => s.setServerTotal);
  const setTop = useGameStore((s) => s.setTop);
  const setMyRank = useGameStore((s) => s.setMyRank);
  const setSessionLimit = useGameStore((s) => s.setSessionLimit);
  const setConnected = useGameStore((s) => s.setConnected);
  const setKicked = useGameStore((s) => s.setKicked);

  useEffect(() => {
    if (!token) return;

    const client = createWsClient(token);
    wsClientRef.current = client;
    setConnected(true);

    const unsubscribe = client.onMessage((msg: WsServerMessage) => {
      switch (msg.type) {
        case WS_EVENTS.CLICK_ACK:
          setServerTotal(msg.total, msg.remaining);
          break;
        case WS_EVENTS.LEADERBOARD_TOP:
          setTop(msg.players);
          break;
        case WS_EVENTS.LEADERBOARD_RANK:
          setMyRank(msg.rank, msg.score);
          break;
        case WS_EVENTS.SESSION_LIMIT:
          setSessionLimit();
          break;
        case WS_EVENTS.SESSION_KICK:
          setKicked(msg.reason);
          client.destroy();
          wsClientRef.current = null;
          break;
        case WS_EVENTS.ERROR:
          // Handle error silently for now
          break;
      }
    });

    return () => {
      unsubscribe();
      client.destroy();
      wsClientRef.current = null;
      setConnected(false);
    };
  }, [
    token,
    setServerTotal,
    setTop,
    setMyRank,
    setSessionLimit,
    setConnected,
    setKicked,
  ]);

  return wsClientRef.current;
}
