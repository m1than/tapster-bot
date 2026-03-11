import { useRef, useCallback, useEffect } from "react";
import { DEFAULTS, WS_EVENTS } from "@tapster/shared";
import type { WsClient } from "@/lib/ws-client";
import { useGameStore } from "@/stores/game.store";

/**
 * Batches individual tap events and flushes them to the server at a fixed interval.
 * Returns a `click` callback to be called on each user tap. Flushes remaining clicks on unmount.
 */
export function useClicker(wsClient: WsClient | null) {
  const pendingClicks = useRef(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const addLocalClicks = useGameStore((s) => s.addLocalClicks);
  const remaining = useGameStore((s) => s.remaining);

  const flush = useCallback(() => {
    if (pendingClicks.current <= 0 || !wsClient) return;

    const clicks = pendingClicks.current;
    pendingClicks.current = 0;

    wsClient.send({
      type: WS_EVENTS.CLICK_BATCH,
      batchId: crypto.randomUUID(),
      clicks,
    });

    if (pendingClicks.current === 0 && intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, [wsClient]);

  const click = useCallback(() => {
    if (remaining <= 0) return;

    pendingClicks.current += 1;
    addLocalClicks(1);

    if (!intervalRef.current) {
      intervalRef.current = setInterval(flush, DEFAULTS.BATCH_INTERVAL_MS);
    }
  }, [flush, addLocalClicks, remaining]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      // Flush remaining clicks on unmount
      if (pendingClicks.current > 0 && wsClient) {
        wsClient.send({
          type: WS_EVENTS.CLICK_BATCH,
          batchId: crypto.randomUUID(),
          clicks: pendingClicks.current,
        });
        pendingClicks.current = 0;
      }
    };
  }, [wsClient]);

  return { click };
}
