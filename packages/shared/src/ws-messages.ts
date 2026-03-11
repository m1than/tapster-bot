import { WS_EVENTS } from "./constants.js";

/** A single player entry returned in leaderboard broadcasts. */
export interface LeaderboardEntry {
  /** Internal database user ID. */
  userId: number;
  /** Telegram username (without @), or null if not set. */
  username: string | null;
  /** Telegram first name, or null if unavailable. */
  firstName: string | null;
  /** Cumulative click score from the Redis sorted set. */
  score: number;
  /** 1-based position in the leaderboard. */
  rank: number;
}

/** Message sent from the client (browser) to the server over WebSocket. */
export type WsClientMessage = {
  type: typeof WS_EVENTS.CLICK_BATCH;
  /** UUID v4 used for idempotent deduplication on the server. */
  batchId: string;
  /** Number of clicks accumulated in this batch (1 to BATCH_MAX_CLICKS). */
  clicks: number;
};

/** Union of all messages the server may send to a client over WebSocket. */
export type WsServerMessage =
  | { type: typeof WS_EVENTS.CLICK_ACK; total: number; remaining: number }
  | { type: typeof WS_EVENTS.LEADERBOARD_TOP; players: LeaderboardEntry[] }
  | { type: typeof WS_EVENTS.LEADERBOARD_RANK; rank: number; score: number }
  | { type: typeof WS_EVENTS.SESSION_LIMIT; remaining: 0 }
  | { type: typeof WS_EVENTS.SESSION_KICK; reason: string }
  | { type: typeof WS_EVENTS.ERROR; code: string; message: string };
