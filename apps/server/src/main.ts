import Fastify, { type FastifyError } from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { loadConfig } from "./config/index.js";
import { connectRedis, disconnectRedis } from "./provider/redis.provider.js";
import { connectPrisma, disconnectPrisma } from "./provider/prisma.provider.js";
import { WsAdapter } from "./provider/ws-adapter.provider.js";
import { LeaderboardService } from "./service/leaderboard.service.js";
import { authPlugin } from "./transport/plugins/auth.plugin.js";
import { registerHealthRoutes } from "./transport/http/health.route.js";
import { registerAuthRoutes } from "./transport/http/auth.route.js";
import { registerClickWsHandler } from "./transport/ws/click.handler.js";
import { AppError } from "./shared/errors.js";
import { createLogger } from "./shared/logger.js";

const log = createLogger("bootstrap");

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  log.info(
    { env: config.NODE_ENV, host: config.HOST, port: config.PORT },
    "Configuration loaded",
  );

  const fastify = Fastify({ logger: false });

  await fastify.register(cors, { origin: true, credentials: true });
  await fastify.register(websocket);

  await connectRedis();
  await connectPrisma();
  log.info("Infrastructure connected");

  const wsAdapter = new WsAdapter();
  await wsAdapter.init();

  await fastify.register(authPlugin);

  fastify.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        code: error.code,
        message: error.message,
      });
    }

    if (error.validation) {
      return reply.status(400).send({
        code: "VALIDATION_ERROR",
        message: error.message,
      });
    }

    log.error({ err: error, url: request.url }, "Unhandled error");
    return reply.status(500).send({
      code: "INTERNAL_ERROR",
      message: "Internal server error",
    });
  });

  const leaderboardService = new LeaderboardService(wsAdapter);

  await registerHealthRoutes(fastify);
  await registerAuthRoutes(fastify);
  await registerClickWsHandler(fastify, wsAdapter, leaderboardService);

  leaderboardService.startBroadcast();

  // Graceful shutdown
  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    log.info({ signal }, "Graceful shutdown initiated");

    leaderboardService.stopBroadcast();
    await fastify.close();

    await disconnectRedis();
    await disconnectPrisma();

    log.info("Shutdown complete");
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  const address = await fastify.listen({
    host: config.HOST,
    port: config.PORT,
  });

  log.info({ address, pid: process.pid }, "Tapster API server started");
}

bootstrap().catch((err) => {
  log.fatal({ err }, "Failed to start server");
  process.exit(1);
});
