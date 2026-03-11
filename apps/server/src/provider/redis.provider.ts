import Redis from "ioredis";
import { getConfig } from "../config/index.js";
import { createLogger } from "../shared/logger.js";

const log = createLogger("redis");

let mainClient: Redis | null = null;
let subscriberClient: Redis | null = null;

/**
 * Returns the shared Redis client used for commands.
 * @throws {Error} If {@link connectRedis} has not been called.
 */
export function getRedis(): Redis {
  if (!mainClient) {
    throw new Error("Redis not connected. Call connectRedis() first.");
  }
  return mainClient;
}

/**
 * Returns the dedicated Redis subscriber client for pub/sub channels.
 * @throws {Error} If {@link connectRedis} has not been called.
 */
export function getSubscriber(): Redis {
  if (!subscriberClient) {
    throw new Error(
      "Redis subscriber not connected. Call connectRedis() first.",
    );
  }
  return subscriberClient;
}

function maskRedisUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = "***";
    }
    return parsed.toString();
  } catch {
    return "redis://***";
  }
}

/** Initializes and connects both the main and subscriber Redis clients. */
export async function connectRedis(): Promise<void> {
  const config = getConfig();
  const maskedUrl = maskRedisUrl(config.REDIS_URL);

  log.info({ url: maskedUrl }, "Connecting to Redis");

  mainClient = new Redis(config.REDIS_URL, {
    enableAutoPipelining: true,
    lazyConnect: true,
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      const delay = Math.min(times * 200, 5000);
      log.warn(
        { attempt: times, delayMs: delay, role: "main" },
        "Redis reconnecting",
      );
      return delay;
    },
  });

  subscriberClient = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      const delay = Math.min(times * 200, 5000);
      log.warn(
        { attempt: times, delayMs: delay, role: "subscriber" },
        "Redis reconnecting",
      );
      return delay;
    },
  });

  mainClient.on("error", (err) => {
    log.error({ err, role: "main" }, "Redis client error");
  });

  mainClient.on("ready", () => {
    log.info({ role: "main" }, "Redis client ready");
  });

  subscriberClient.on("error", (err) => {
    log.error({ err, role: "subscriber" }, "Redis client error");
  });

  subscriberClient.on("ready", () => {
    log.info({ role: "subscriber" }, "Redis client ready");
  });

  await Promise.all([mainClient.connect(), subscriberClient.connect()]);

  log.info("Redis connected (main + subscriber)");
}

/** Gracefully disconnects both Redis clients and clears references. */
export async function disconnectRedis(): Promise<void> {
  log.info("Disconnecting from Redis");
  const disconnects: Promise<void>[] = [];

  if (mainClient) {
    disconnects.push(
      mainClient.quit().then(() => {
        mainClient = null;
      }),
    );
  }

  if (subscriberClient) {
    disconnects.push(
      subscriberClient.quit().then(() => {
        subscriberClient = null;
      }),
    );
  }

  await Promise.all(disconnects);
  log.info("Redis disconnected");
}
