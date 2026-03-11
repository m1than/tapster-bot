/** Centralized Redis key builders. Every key used by the application is defined here. */
export const REDIS_KEYS = {
  session: (userId: number) => `session:${userId}`,
  token: (token: string) => `token:${token}`,
  idempotency: (batchId: string) => `idem:${batchId}`,
  sessionClicks: (userId: number) => `sess:clicks:${userId}`,
  rateLimit: (userId: number) => `rl:${userId}`,
  leaderboard: "leaderboard",
  leaderboardMember: (userId: number) => `user:${userId}`,
  clicksStream: "clicks:stream",
  wsConnection: (userId: number) => `ws:conn:${userId}`,
  wsBroadcastChannel: "ws:broadcast",
  wsUserChannel: (userId: number) => `ws:user:${userId}`,
} as const;

/** Centralized TTL values (in seconds) for Redis keys. */
export const REDIS_TTL = {
  SESSION: 86400,
  IDEMPOTENCY: 300,
  WS_CONNECTION: 300,
} as const;
