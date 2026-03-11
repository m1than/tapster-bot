import { getRedis } from "./redis.provider.js";
import { REDIS_KEYS, REDIS_TTL } from "../shared/redis-keys.js";
import type { SessionIdentity } from "../shared/types.js";

// ---------------------------------------------------------------------------
// Session store
// ---------------------------------------------------------------------------

/** Typed operations for user session management in Redis. */
export const sessionStore = {
  /**
   * Creates a session hash and a reverse token→userId lookup.
   * Both keys share the same TTL so they expire together.
   */
  async create(
    userId: number,
    token: string,
    telegramId: string,
  ): Promise<void> {
    const redis = getRedis();
    const sessionKey = REDIS_KEYS.session(userId);
    const tokenKey = REDIS_KEYS.token(token);

    const pipeline = redis.pipeline();
    pipeline.hset(sessionKey, { token, telegramId, userId: userId.toString() });
    pipeline.expire(sessionKey, REDIS_TTL.SESSION);
    pipeline.set(tokenKey, userId.toString(), "EX", REDIS_TTL.SESSION);
    await pipeline.exec();
  },

  /**
   * Resolves a bearer token to the user identity it belongs to.
   * Returns `null` when the token is expired, revoked, or the session
   * hash no longer matches (e.g. after a re-login).
   */
  async getByToken(token: string): Promise<SessionIdentity | null> {
    const redis = getRedis();

    const userIdStr = await redis.get(REDIS_KEYS.token(token));
    if (!userIdStr) return null;

    const userId = parseInt(userIdStr, 10);
    const sessionKey = REDIS_KEYS.session(userId);

    const pipeline = redis.pipeline();
    pipeline.hget(sessionKey, "token");
    pipeline.hget(sessionKey, "telegramId");
    const results = await pipeline.exec();

    const sessionToken = results?.[0]?.[1] as string | null;
    const telegramId = results?.[1]?.[1] as string | null;

    if (!sessionToken || sessionToken !== token || !telegramId) return null;

    return { userId, telegramId };
  },
};

// ---------------------------------------------------------------------------
// Leaderboard store
// ---------------------------------------------------------------------------

/** Typed operations for the global leaderboard (Redis sorted set). */
export const leaderboardStore = {
  /** Atomically increments a user's score and returns the new total. */
  async increment(userId: number, delta: number): Promise<number> {
    const redis = getRedis();
    const member = REDIS_KEYS.leaderboardMember(userId);
    const newScore = await redis.zincrby(REDIS_KEYS.leaderboard, delta, member);
    return parseInt(newScore, 10);
  },

  /**
   * Increments a user's leaderboard score and appends an event to the
   * click stream in a single pipeline round-trip. Returns the new total.
   */
  async incrementAndAppendStream(
    userId: number,
    clicks: number,
    batchId: string,
  ): Promise<number> {
    const redis = getRedis();
    const pipeline = redis.pipeline();
    pipeline.zincrby(
      REDIS_KEYS.leaderboard,
      clicks,
      REDIS_KEYS.leaderboardMember(userId),
    );
    pipeline.xadd(
      REDIS_KEYS.clicksStream,
      "*",
      "userId",
      userId.toString(),
      "clicks",
      clicks.toString(),
      "batchId",
      batchId,
    );
    const results = await pipeline.exec();

    const score = results?.[0]?.[1] as string | null;
    return score ? parseInt(score, 10) : 0;
  },

  /** Returns the user's current score, or 0 if unranked. */
  async getScore(userId: number): Promise<number> {
    const redis = getRedis();
    const member = REDIS_KEYS.leaderboardMember(userId);
    const score = await redis.zscore(REDIS_KEYS.leaderboard, member);
    return score ? parseInt(score, 10) : 0;
  },

  /** Returns the top-N players ordered by score descending. */
  async getTopN(n: number): Promise<Array<{ userId: number; score: number }>> {
    const redis = getRedis();
    const raw = await redis.zrevrange(
      REDIS_KEYS.leaderboard,
      0,
      n - 1,
      "WITHSCORES",
    );
    if (raw.length === 0) return [];

    // raw is [member, score, member, score, ...]
    const entries: Array<{ userId: number; score: number }> = [];
    for (let i = 0; i < raw.length; i += 2) {
      const userId = parseInt(raw[i].replace("user:", ""), 10);
      const score = parseInt(raw[i + 1], 10);
      entries.push({ userId, score });
    }
    return entries;
  },

  /** Returns a user's 1-based rank and score, or `null` if unranked. */
  async getRank(
    userId: number,
  ): Promise<{ rank: number; score: number } | null> {
    const redis = getRedis();
    const member = REDIS_KEYS.leaderboardMember(userId);

    const pipeline = redis.pipeline();
    pipeline.zrevrank(REDIS_KEYS.leaderboard, member);
    pipeline.zscore(REDIS_KEYS.leaderboard, member);
    const results = await pipeline.exec();

    const rank = results?.[0]?.[1] as number | null;
    const score = results?.[1]?.[1] as string | null;

    if (rank === null || score === null) return null;
    return { rank: rank + 1, score: parseInt(score, 10) };
  },

  /**
   * Pipeline-fetches rank + score for multiple users at once.
   * Skips users that are not yet ranked.
   */
  async getRanksBatch(
    userIds: number[],
  ): Promise<Array<{ userId: number; rank: number; score: number }>> {
    if (userIds.length === 0) return [];

    const redis = getRedis();
    const pipeline = redis.pipeline();
    for (const uid of userIds) {
      const member = REDIS_KEYS.leaderboardMember(uid);
      pipeline.zrevrank(REDIS_KEYS.leaderboard, member);
      pipeline.zscore(REDIS_KEYS.leaderboard, member);
    }
    const results = await pipeline.exec();

    const out: Array<{ userId: number; rank: number; score: number }> = [];
    for (let i = 0; i < userIds.length; i++) {
      const rank = results?.[i * 2]?.[1] as number | null;
      const score = results?.[i * 2 + 1]?.[1] as string | null;
      if (rank !== null && score !== null) {
        out.push({ userId: userIds[i], rank: rank + 1, score: parseInt(score, 10) });
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// Click session store
// ---------------------------------------------------------------------------

/** Typed operations for per-user session click counters. */
export const clickSessionStore = {
  /**
   * Increments the session click counter.
   * Automatically sets the TTL on the first increment of a new session.
   */
  async increment(userId: number, clicks: number, ttlSec: number): Promise<number> {
    const redis = getRedis();
    const key = REDIS_KEYS.sessionClicks(userId);
    const newTotal = await redis.incrby(key, clicks);

    if (newTotal === clicks) {
      await redis.expire(key, ttlSec);
    }
    return newTotal;
  },

  /** Returns how many clicks have been used in the current session. */
  async getUsed(userId: number): Promise<number> {
    const redis = getRedis();
    const val = await redis.get(REDIS_KEYS.sessionClicks(userId));
    return val ? parseInt(val, 10) : 0;
  },

  /** Rolls back a rejected batch from the session counter. */
  async rollback(userId: number, clicks: number): Promise<void> {
    const redis = getRedis();
    await redis.decrby(REDIS_KEYS.sessionClicks(userId), clicks);
  },
};

// ---------------------------------------------------------------------------
// Idempotency store
// ---------------------------------------------------------------------------

/** Typed operations for click batch deduplication. */
export const idempotencyStore = {
  /**
   * Attempts to acquire an idempotency lock for the given batchId.
   * Returns `true` if the lock was acquired (first time), `false` on duplicate.
   */
  async tryAcquire(batchId: string): Promise<boolean> {
    const redis = getRedis();
    const result = await redis.set(
      REDIS_KEYS.idempotency(batchId),
      "1",
      "EX",
      REDIS_TTL.IDEMPOTENCY,
      "NX",
    );
    return result !== null;
  },

  /** Releases a lock so the batch can be retried (used after session-limit rollback). */
  async release(batchId: string): Promise<void> {
    const redis = getRedis();
    await redis.del(REDIS_KEYS.idempotency(batchId));
  },
};

// ---------------------------------------------------------------------------
// Rate limit store
// ---------------------------------------------------------------------------

/** Typed operations for the sliding-window rate limiter. */
export const rateLimitStore = {
  /**
   * Executes a full sliding-window check in a single pipeline:
   * prune expired entries → add current timestamp → count → refresh TTL.
   */
  async check(userId: number, windowSec: number): Promise<{ count: number }> {
    const redis = getRedis();
    const key = REDIS_KEYS.rateLimit(userId);
    const now = Date.now();
    const windowStart = now - windowSec * 1000;

    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, "-inf", windowStart);
    pipeline.zadd(key, now, `${now}:${Math.random()}`);
    pipeline.zcard(key);
    pipeline.expire(key, windowSec + 1);
    const results = await pipeline.exec();

    const count = (results?.[2]?.[1] as number) ?? 0;
    return { count };
  },
};
