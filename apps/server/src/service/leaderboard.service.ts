import type { LeaderboardEntry, WsServerMessage } from "@tapster/shared";
import { leaderboardStore } from "../provider/redis-store.provider.js";
import { leaderboardBroadcastDuration } from "../provider/metrics.provider.js";
import { getConfig } from "../config/index.js";
import type { WsAdapter } from "../provider/ws-adapter.provider.js";
import * as userRepo from "../repository/user.repository.js";
import { createLogger } from "../shared/logger.js";

const log = createLogger("leaderboard");

/**
 * Manages leaderboard state in Redis and broadcasts rankings to connected clients.
 * Periodically sends the top-N list to all users and personal rank to those outside the top.
 */
export class LeaderboardService {
  private broadcastTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private wsAdapter: WsAdapter) {}

  /** Fetches the top-N players from the Redis sorted set, enriched with user profile data. */
  async getTop(): Promise<LeaderboardEntry[]> {
    const config = getConfig();

    const parsed = await leaderboardStore.getTopN(config.LEADERBOARD_TOP_SIZE);

    if (parsed.length === 0) return [];

    // Lookup user details from database
    const userIds = parsed.map((p) => p.userId);
    const users = await userRepo.findByIds(userIds);
    const userMap = new Map(users.map((u) => [u.id, u]));

    // Build leaderboard entries
    const entries: LeaderboardEntry[] = parsed.map((p, index) => {
      const user = userMap.get(p.userId);
      return {
        userId: p.userId,
        username: user?.username ?? null,
        firstName: user?.firstName ?? null,
        score: p.score,
        rank: index + 1,
      };
    });

    return entries;
  }

  /** Returns a user's 1-based rank and score, or `{ rank: 0, score: 0 }` if unranked. */
  async getUserRank(userId: number): Promise<{ rank: number; score: number }> {
    const result = await leaderboardStore.getRank(userId);
    if (!result) {
      return { rank: 0, score: 0 };
    }
    return result;
  }

  /** Executes one broadcast cycle: sends top-N to all, then personal rank to non-top local clients. */
  async broadcastTick(): Promise<void> {
    const end = leaderboardBroadcastDuration.startTimer();
    try {
      const top = await this.getTop();
      const topMessage: WsServerMessage = {
        type: "leaderboard:top",
        players: top,
      };
      await this.wsAdapter.broadcast(topMessage);

      const topUserIds = new Set(top.map((e) => e.userId));
      const localClients = this.wsAdapter.getLocalClients();

      const nonTopUserIds: number[] = [];
      for (const [userId] of localClients) {
        if (!topUserIds.has(userId)) {
          nonTopUserIds.push(userId);
        }
      }

      log.info(
        {
          topPlayers: top.length,
          personalRanks: nonTopUserIds.length,
          leader: top[0]
            ? `${top[0].username ?? top[0].firstName ?? "?"} (${top[0].score})`
            : "none",
        },
        "Leaderboard broadcast",
      );

      if (nonTopUserIds.length === 0) return;

      // Batch-fetch all ranks in a single pipeline
      const ranks = await leaderboardStore.getRanksBatch(nonTopUserIds);

      // Send personal rank to each non-top user
      for (const entry of ranks) {
        const rankMessage: WsServerMessage = {
          type: "leaderboard:rank",
          rank: entry.rank,
          score: entry.score,
        };
        await this.wsAdapter.sendToUser(entry.userId, rankMessage);
      }
    } catch (err) {
      log.error({ err }, "Leaderboard broadcast tick error");
    } finally {
      end();
    }
  }

  /** Starts the periodic leaderboard broadcast interval. */
  startBroadcast(): void {
    const config = getConfig();
    this.broadcastTimer = setInterval(
      () => void this.broadcastTick(),
      config.LEADERBOARD_BROADCAST_INTERVAL_MS,
    );
    log.info(
      { intervalMs: config.LEADERBOARD_BROADCAST_INTERVAL_MS },
      "Leaderboard broadcast started",
    );
  }

  /** Stops the periodic leaderboard broadcast interval. */
  stopBroadcast(): void {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
      log.info("Leaderboard broadcast stopped");
    }
  }
}
