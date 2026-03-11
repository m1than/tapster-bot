import { loadConfig } from "../config/index.js";
import { connectRedis, disconnectRedis } from "../provider/redis.provider.js";
import { connectPrisma, disconnectPrisma } from "../provider/prisma.provider.js";
import { ClickSyncWorker } from "./click-sync.worker.js";
import { logger } from "../shared/logger.js";

async function bootstrap(): Promise<void> {
  loadConfig();

  await connectRedis();
  await connectPrisma();

  const worker = new ClickSyncWorker();

  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info({ signal }, "Worker graceful shutdown initiated");

    worker.stop();

    // Give in-flight operations time to complete
    await new Promise((resolve) => setTimeout(resolve, 2000));

    await disconnectRedis();
    await disconnectPrisma();

    logger.info("Worker shutdown complete");
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  logger.info({ pid: process.pid }, "Click sync worker starting");

  await worker.start();
}

bootstrap().catch((err) => {
  logger.fatal({ err }, "Failed to start worker");
  process.exit(1);
});
