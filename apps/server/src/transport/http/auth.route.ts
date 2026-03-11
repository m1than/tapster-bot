import type { FastifyInstance } from "fastify";
import { z } from "zod";
import * as authService from "../../service/auth.service.js";
import { getConfig } from "../../config/index.js";
import { AppError } from "../../shared/errors.js";
import { logger } from "../../shared/logger.js";

const authBodySchema = z.object({
  initData: z.string().min(1),
});

const testAuthBodySchema = z.object({
  userId: z.number().int().positive(),
  username: z.string().optional(),
  firstName: z.string().optional(),
});

/** Registers `POST /auth/telegram` and `POST /auth/test` routes on the Fastify instance. */
export async function registerAuthRoutes(
  fastify: FastifyInstance,
): Promise<void> {
  fastify.post("/auth/telegram", async (request, reply) => {
    const parsed = authBodySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid request body: initData is required",
      );
    }

    try {
      const result = await authService.authenticate(parsed.data.initData);
      return reply.status(200).send(result);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      logger.error({ err }, "Authentication failed");
      throw new AppError("AUTH_FAILED", "Authentication failed", 500);
    }
  });

  fastify.post("/auth/test", async (request, reply) => {
    if (getConfig().NODE_ENV === "production") {
      return reply.status(404).send({ error: "Not found" });
    }

    const parsed = testAuthBodySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid request body: userId (positive integer) is required",
      );
    }

    try {
      const result = await authService.authenticateTest(
        parsed.data.userId,
        parsed.data.username,
        parsed.data.firstName,
      );
      return reply.status(200).send(result);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      logger.error({ err }, "Test authentication failed");
      throw new AppError("AUTH_FAILED", "Test authentication failed", 500);
    }
  });
}
