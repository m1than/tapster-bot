/** WebSocket event type identifiers shared between client and server. */
export const WS_EVENTS = {
  CLICK_BATCH: "click:batch",
  CLICK_ACK: "click:ack",
  LEADERBOARD_TOP: "leaderboard:top",
  LEADERBOARD_RANK: "leaderboard:rank",
  SESSION_LIMIT: "session:limit",
  SESSION_KICK: "session:kick",
  ERROR: "error",
} as const;

/** Default configuration values for batching, rate limiting, leaderboard size, and session limits. */
export const DEFAULTS = {
  BATCH_MAX_CLICKS: 15,
  BATCH_INTERVAL_MS: 300,
  LEADERBOARD_TOP_SIZE: 25,
  LEADERBOARD_BROADCAST_INTERVAL_MS: 2000,
  RATE_LIMIT_WINDOW_SEC: 1,
  RATE_LIMIT_MAX_BATCHES: 20,
  MAX_CLICKS_PER_SESSION: 10_000,
  SESSION_DURATION_SEC: 3600,
} as const;
