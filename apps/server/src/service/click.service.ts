import {
  idempotencyStore,
  clickSessionStore,
  leaderboardStore,
} from "../provider/redis-store.provider.js";
import {
  clickBatchDuration,
  clicksCounter,
  clickBatchesCounter,
} from "../provider/metrics.provider.js";
import { getConfig } from "../config/index.js";
import { AppError } from "../shared/errors.js";
import { createLogger } from "../shared/logger.js";
import type { ProcessBatchResult } from "../shared/types.js";

const log = createLogger("click");

/**
 * Validates, deduplicates, and records a click batch for a user.
 * Pipeline: range check → idempotency lock → session-limit → leaderboard + stream append.
 *
 * @throws {AppError} INVALID_CLICKS — count out of range
 * @throws {AppError} SESSION_LIMIT  — per-session quota exhausted
 */
export async function processBatch(
  userId: number,
  batchId: string,
  clicks: number,
): Promise<ProcessBatchResult> {
  log.debug({ userId, batchId, clicks }, "Batch received");
  const end = clickBatchDuration.startTimer();
  const config = getConfig();

  if (clicks < 1 || clicks > config.GAME_BATCH_MAX_CLICKS) {
    clickBatchesCounter.inc({ status: "rejected" });
    end();
    throw new AppError(
      "INVALID_CLICKS",
      `Clicks must be between 1 and ${config.GAME_BATCH_MAX_CLICKS}`,
    );
  }

  const isNew = await idempotencyStore.tryAcquire(batchId);
  if (!isNew) {
    log.debug({ userId, batchId }, "Duplicate batch detected");
    clickBatchesCounter.inc({ status: "duplicate" });
    end();
    const total = await leaderboardStore.getScore(userId);
    const used = await clickSessionStore.getUsed(userId);
    const remaining = Math.max(0, config.GAME_MAX_CLICKS_PER_SESSION - used);
    return { accepted: true, total, remaining };
  }

  // Increment first, rollback if over limit
  const sessionUsed = await clickSessionStore.increment(
    userId,
    clicks,
    config.GAME_SESSION_DURATION_SEC,
  );

  if (sessionUsed > config.GAME_MAX_CLICKS_PER_SESSION) {
    await clickSessionStore.rollback(userId, clicks);
    await idempotencyStore.release(batchId);
    log.warn(
      {
        userId,
        clicks,
        sessionTotal: sessionUsed,
        limit: config.GAME_MAX_CLICKS_PER_SESSION,
      },
      "Session click limit exceeded",
    );
    clickBatchesCounter.inc({ status: "rejected" });
    end();
    throw new AppError("SESSION_LIMIT", "Session click limit exceeded");
  }

  const total = await leaderboardStore.incrementAndAppendStream(
    userId,
    clicks,
    batchId,
  );
  const remaining = Math.max(
    0,
    config.GAME_MAX_CLICKS_PER_SESSION - sessionUsed,
  );

  clickBatchesCounter.inc({ status: "accepted" });
  clicksCounter.inc(clicks);
  end();

  log.info(
    { userId, clicks, total, remaining, batchId },
    "Batch accepted — score updated",
  );
  return { accepted: true, total, remaining };
}
