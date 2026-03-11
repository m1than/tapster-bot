import { getRedis } from "../provider/redis.provider.js";
import {
  syncBatchesCounter,
  syncMessagesCounter,
} from "../provider/metrics.provider.js";
import { REDIS_KEYS } from "../shared/redis-keys.js";
import type { StreamEntry } from "../shared/types.js";
import * as userRepo from "../repository/user.repository.js";
import { getConfig } from "../config/index.js";
import { createLogger } from "../shared/logger.js";

const log = createLogger("click-sync");

const GROUP_NAME = "sync-workers";

function getConsumerName(): string {
  const config = getConfig();
  return config.INSTANCE_ID
    ? `consumer-${config.INSTANCE_ID}`
    : `consumer-${process.pid}`;
}
const BATCH_SIZE = 100;
const BLOCK_MS = 5000;
const TRIM_THRESHOLD = 100_000;
const ERROR_BACKOFF_MS = 1000;

// ---------------------------------------------------------------------------
// Stream helpers
// ---------------------------------------------------------------------------

type RawStreamResult = [string, [string, string[]][]][] | null;

/** Parses flat Redis stream field arrays into typed StreamEntry objects. */
function parseStreamEntries(
  entries: [string, string[]][],
): Array<{ id: string; entry: StreamEntry }> {
  const parsed: Array<{ id: string; entry: StreamEntry }> = [];

  for (const [id, fields] of entries) {
    const fieldMap = new Map<string, string>();
    for (let i = 0; i < fields.length; i += 2) {
      fieldMap.set(fields[i], fields[i + 1]);
    }

    const userId = parseInt(fieldMap.get("userId") ?? "0", 10);
    const clicks = parseInt(fieldMap.get("clicks") ?? "0", 10);

    if (userId > 0 && clicks > 0) {
      parsed.push({ id, entry: { userId, clicks } });
    }
  }

  return parsed;
}

/** Aggregates click counts by userId into a single delta per user. */
function aggregateClicks(
  parsed: Array<{ entry: StreamEntry }>,
): Map<number, bigint> {
  const aggregated = new Map<number, bigint>();
  for (const { entry } of parsed) {
    const current = aggregated.get(entry.userId) ?? 0n;
    aggregated.set(entry.userId, current + BigInt(entry.clicks));
  }
  return aggregated;
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

/**
 * Redis Stream consumer that reads click events and flushes aggregated totals to PostgreSQL.
 * Uses consumer groups for at-least-once delivery and recovers pending messages on startup.
 */
export class ClickSyncWorker {
  private running = false;
  private trimCounter = 0;

  async start(): Promise<void> {
    log.info(
      { pid: process.pid, consumer: getConsumerName() },
      "Click sync worker starting",
    );
    this.running = true;

    await this.ensureConsumerGroup();
    await this.processPending();
    await this.consumeLoop();
  }

  stop(): void {
    this.running = false;
    log.info("Click sync worker stopping");
  }

  private async ensureConsumerGroup(): Promise<void> {
    try {
      await getRedis().xgroup(
        "CREATE",
        REDIS_KEYS.clicksStream,
        GROUP_NAME,
        "0",
        "MKSTREAM",
      );
      log.info("Consumer group created");
    } catch (err) {
      // BUSYGROUP means group already exists — expected on restart
      if (err instanceof Error && err.message.includes("BUSYGROUP")) {
        log.debug("Consumer group already exists");
      } else {
        throw err;
      }
    }
  }

  private async processPending(): Promise<void> {
    // ID "0" returns unacked messages for this consumer
    const result = (await getRedis().xreadgroup(
      "GROUP",
      GROUP_NAME,
      getConsumerName(),
      "COUNT",
      BATCH_SIZE,
      "STREAMS",
      REDIS_KEYS.clicksStream,
      "0",
    )) as RawStreamResult;

    if (!result || result.length === 0) return;

    const [, entries] = result[0];
    if (entries.length === 0) return;

    log.info({ pendingCount: entries.length }, "Recovering pending messages");
    await this.processMessages(entries);
  }

  private async consumeLoop(): Promise<void> {
    while (this.running) {
      try {
        const result = (await getRedis().xreadgroup(
          "GROUP",
          GROUP_NAME,
          getConsumerName(),
          "COUNT",
          BATCH_SIZE,
          "BLOCK",
          BLOCK_MS,
          "STREAMS",
          REDIS_KEYS.clicksStream,
          ">",
        )) as RawStreamResult;

        if (!result || result.length === 0) continue;

        const [, entries] = result[0];
        if (entries.length > 0) {
          await this.processMessages(entries);
        }

        this.trimCounter++;
        if (this.trimCounter >= 10) {
          this.trimCounter = 0;
          await this.trimStream();
        }
      } catch (err) {
        if (!this.running) break;
        log.error({ err }, "Error in consume loop, backing off");
        await this.sleep(ERROR_BACKOFF_MS);
      }
    }

    log.info("Consume loop exited");
  }

  private async processMessages(entries: [string, string[]][]): Promise<void> {
    const parsed = parseStreamEntries(entries);
    if (parsed.length === 0) return;

    const aggregated = aggregateClicks(parsed);

    // Resolve internal userId → telegramId for the DB batch update
    const userIds = Array.from(aggregated.keys());
    const users = await userRepo.findByIds(userIds);
    const telegramIdMap = new Map(users.map((u) => [u.id, u.telegramId]));

    const increments: Array<{ telegramId: bigint; delta: bigint }> = [];
    for (const [userId, delta] of aggregated) {
      const telegramId = telegramIdMap.get(userId);
      if (telegramId !== undefined) {
        increments.push({ telegramId, delta });
      } else {
        log.warn({ userId }, "User not found for batch increment, skipping");
      }
    }

    if (increments.length > 0) {
      await userRepo.batchIncrementClicks(increments);
    }

    // ACK all processed messages
    const messageIds = parsed.map((p) => p.id);
    await getRedis().xack(REDIS_KEYS.clicksStream, GROUP_NAME, ...messageIds);

    syncBatchesCounter.inc();
    syncMessagesCounter.inc(parsed.length);

    const totalClicks = Array.from(aggregated.values()).reduce(
      (sum, v) => sum + v,
      0n,
    );
    log.info(
      {
        messages: parsed.length,
        users: aggregated.size,
        totalClicks: totalClicks.toString(),
        ackedIds: messageIds.length,
      },
      "Batch synced to PostgreSQL — ACKed",
    );
  }

  private async trimStream(): Promise<void> {
    try {
      const len = await getRedis().xlen(REDIS_KEYS.clicksStream);
      if (len > TRIM_THRESHOLD) {
        await getRedis().xtrim(
          REDIS_KEYS.clicksStream,
          "MAXLEN",
          "~",
          TRIM_THRESHOLD,
        );
        const newLen = await getRedis().xlen(REDIS_KEYS.clicksStream);
        log.info(
          { oldLength: len, newLength: newLen, maxLen: TRIM_THRESHOLD },
          "Stream trimmed",
        );
      }
    } catch (err) {
      log.error({ err }, "Error trimming stream");
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
