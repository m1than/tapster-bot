import { rateLimitStore } from "../provider/redis-store.provider.js";
import { rateLimitCounter } from "../provider/metrics.provider.js";
import { getConfig } from "../config/index.js";
import { createLogger } from "../shared/logger.js";
import type { RateLimitResult } from "../shared/types.js";

const log = createLogger("ratelimit");

/**
 * Checks whether a user has exceeded the sliding-window rate limit.
 * Uses a Redis sorted set to track request timestamps within the window.
 */
export async function checkRateLimit(userId: number): Promise<RateLimitResult> {
  const config = getConfig();
  const maxBatches = config.GAME_RATE_LIMIT_MAX_BATCHES;

  const { count } = await rateLimitStore.check(
    userId,
    config.GAME_RATE_LIMIT_WINDOW_SEC,
  );

  const allowed = count <= maxBatches;
  const remaining = Math.max(0, maxBatches - count);

  if (!allowed) {
    log.warn(
      { userId, count, maxBatches, windowSec: config.GAME_RATE_LIMIT_WINDOW_SEC },
      "Rate limit exceeded",
    );
    rateLimitCounter.inc();
  }

  return { allowed, remaining };
}
