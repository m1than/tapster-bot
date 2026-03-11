import type { FastifyInstance } from "fastify";
import { getRedis } from "../../provider/redis.provider.js";
import { registry } from "../../provider/metrics.provider.js";
import { logger } from "../../shared/logger.js";

/** Registers `GET /health` (Redis ping) and `GET /metrics` (Prometheus) routes. */
export async function registerHealthRoutes(
  fastify: FastifyInstance,
): Promise<void> {
  fastify.get("/health", async (_request, reply) => {
    try {
      const redis = getRedis();
      await redis.ping();
      return reply.status(200).send({ status: "ok" });
    } catch (err) {
      logger.error({ err }, "Health check failed");
      return reply
        .status(503)
        .send({ status: "error", message: "Service unavailable" });
    }
  });

  fastify.get("/metrics", async (_request, reply) => {
    const metrics = await registry.metrics();
    return reply.header("Content-Type", registry.contentType).send(metrics);
  });
}
