import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { z } from "zod";
import type { WsServerMessage } from "@tapster/shared";
import type { WsAdapter } from "../../provider/ws-adapter.provider.js";
import {
  leaderboardStore,
  clickSessionStore,
} from "../../provider/redis-store.provider.js";
import * as authService from "../../service/auth.service.js";
import * as clickService from "../../service/click.service.js";
import * as rateLimitService from "../../service/ratelimit.service.js";
import type { LeaderboardService } from "../../service/leaderboard.service.js";
import { getConfig } from "../../config/index.js";
import { wsConnectionsGauge } from "../../provider/metrics.provider.js";
import { AppError } from "../../shared/errors.js";
import { createLogger } from "../../shared/logger.js";

const log = createLogger("ws-click");

const clickBatchSchema = z.object({
  type: z.literal("click:batch"),
  batchId: z.string().uuid(),
  clicks: z.number().int().positive(),
});

const CONN_REFRESH_INTERVAL = 60_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Sends a typed server message over the socket (JSON-serialized). */
function sendMessage(socket: WebSocket, msg: WsServerMessage): void {
  socket.send(JSON.stringify(msg));
}

/** Sends an error message over the socket. */
function sendError(socket: WebSocket, code: string, message: string): void {
  sendMessage(socket, { type: "error", code, message });
}

/**
 * Monkey-patches socket.send to auto-close the connection after delivering
 * a `session:kick` message. This ensures kicked clients actually disconnect
 * even though the kick originates from Redis pub/sub, not from this handler.
 */
function interceptKickMessages(socket: WebSocket): void {
  const originalSend = socket.send.bind(socket);
  socket.send = function (
    data: string | Buffer | ArrayBuffer | Buffer[],
    cb?: (err?: Error) => void,
  ) {
    originalSend(data, cb);
    if (typeof data === "string") {
      try {
        const msg = JSON.parse(data) as { type?: string };
        if (msg.type === "session:kick") {
          setTimeout(() => socket.close(4002, "Session kicked"), 100);
        }
      } catch {
        // Not JSON — nothing to do
      }
    }
  } as typeof socket.send;
}

/** Authenticates the socket, registers the client, and sends the initial game state. */
async function handleConnect(
  socket: WebSocket,
  token: string | undefined,
  wsAdapter: WsAdapter,
  leaderboardService: LeaderboardService,
): Promise<{ userId: number; refreshTimer: ReturnType<typeof setInterval> } | null> {
  if (!token) {
    log.warn("WebSocket connection rejected: no token provided");
    sendError(socket, "AUTH_REQUIRED", "Token required");
    socket.close(401, "Authentication required");
    return null;
  }

  const session = await authService.verifyToken(token);
  const userId = session.userId;

  await wsAdapter.registerClient(userId, socket);
  wsConnectionsGauge.inc();

  const refreshTimer = setInterval(() => {
    void wsAdapter.refreshConnection(userId);
  }, CONN_REFRESH_INTERVAL);

  log.info({ userId }, "WebSocket client connected");

  // Send initial game state so the frontend can render immediately
  const config = getConfig();
  const total = await leaderboardStore.getScore(userId);
  const used = await clickSessionStore.getUsed(userId);
  const remaining = Math.max(0, config.GAME_MAX_CLICKS_PER_SESSION - used);

  sendMessage(socket, { type: "click:ack", total, remaining });

  const top = await leaderboardService.getTop();
  sendMessage(socket, { type: "leaderboard:top", players: top });

  log.debug({ userId, total, remaining }, "Initial state sent");

  return { userId, refreshTimer };
}

/** Processes a single incoming WebSocket message (click batch). */
async function handleMessage(
  socket: WebSocket,
  userId: number,
  raw: Buffer,
): Promise<void> {
  const data: unknown = JSON.parse(raw.toString());
  const parsed = clickBatchSchema.safeParse(data);

  if (!parsed.success) {
    log.warn({ userId, errors: parsed.error.issues }, "Invalid WebSocket message received");
    sendError(socket, "INVALID_MESSAGE", "Invalid message format");
    return;
  }

  const rateLimit = await rateLimitService.checkRateLimit(userId);
  if (!rateLimit.allowed) {
    log.warn({ userId }, "WebSocket message rate limited");
    sendError(socket, "RATE_LIMITED", "Too many requests");
    return;
  }

  const result = await clickService.processBatch(
    userId,
    parsed.data.batchId,
    parsed.data.clicks,
  );

  if (result.remaining === 0) {
    sendMessage(socket, { type: "session:limit", remaining: 0 });
  }

  sendMessage(socket, {
    type: "click:ack",
    total: result.total,
    remaining: result.remaining,
  });
}

// ---------------------------------------------------------------------------
// Route registration
// ---------------------------------------------------------------------------

/**
 * Registers the `/ws` WebSocket endpoint.
 * Each connection goes through: auth → initial state → message loop → cleanup.
 */
export async function registerClickWsHandler(
  fastify: FastifyInstance,
  wsAdapter: WsAdapter,
  leaderboardService: LeaderboardService,
): Promise<void> {
  fastify.get("/ws", { websocket: true }, (socket: WebSocket, request) => {
    const token = (request.query as Record<string, string>).token;
    let userId: number | null = null;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;

    interceptKickMessages(socket);

    void (async () => {
      try {
        const conn = await handleConnect(socket, token, wsAdapter, leaderboardService);
        if (!conn) return;
        userId = conn.userId;
        refreshTimer = conn.refreshTimer;
      } catch (err) {
        log.warn({ err }, "WebSocket authentication failed");
        sendError(
          socket,
          err instanceof AppError ? err.code : "AUTH_FAILED",
          err instanceof AppError ? err.message : "Authentication failed",
        );
        socket.close(4001, "Authentication failed");
      }
    })();

    socket.on("message", (raw: Buffer) => {
      void (async () => {
        if (userId === null) return;
        try {
          await handleMessage(socket, userId, raw);
        } catch (err) {
          if (err instanceof AppError) {
            sendError(socket, err.code, err.message);
          } else {
            log.error({ err, userId }, "Error processing WebSocket message");
            sendError(socket, "INTERNAL_ERROR", "Internal server error");
          }
        }
      })();
    });

    socket.on("close", () => {
      if (refreshTimer) clearInterval(refreshTimer);
      if (userId !== null) {
        wsConnectionsGauge.dec();
        void wsAdapter.unregisterClient(userId);
        log.info({ userId }, "WebSocket client disconnected");
      }
    });

    socket.on("error", (err) => {
      log.error({ err, userId }, "WebSocket error");
    });
  });
}
