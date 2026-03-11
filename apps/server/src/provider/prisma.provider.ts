import { PrismaClient } from "@prisma/client";
import { logger } from "../shared/logger.js";

let prisma: PrismaClient | null = null;

/**
 * Returns the shared PrismaClient instance.
 * @throws {Error} If {@link connectPrisma} has not been called.
 */
export function getPrisma(): PrismaClient {
  if (!prisma) {
    throw new Error("Prisma not connected. Call connectPrisma() first.");
  }
  return prisma;
}

/** Creates a PrismaClient, attaches error/warn event handlers, and connects. */
export async function connectPrisma(): Promise<void> {
  prisma = new PrismaClient({
    log: [
      { level: "error", emit: "event" },
      { level: "warn", emit: "event" },
    ],
  });

  prisma.$on("error" as never, (e: unknown) => {
    logger.error({ err: e }, "Prisma error");
  });

  prisma.$on("warn" as never, (e: unknown) => {
    logger.warn({ warning: e }, "Prisma warning");
  });

  await prisma.$connect();
  logger.info("Prisma connected");
}

/** Disconnects PrismaClient and clears the reference. */
export async function disconnectPrisma(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect();
    prisma = null;
    logger.info("Prisma disconnected");
  }
}
