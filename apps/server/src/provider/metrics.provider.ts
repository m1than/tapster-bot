import {
  Registry,
  Counter,
  Histogram,
  Gauge,
  collectDefaultMetrics,
} from "prom-client";

/** Prometheus metric registry shared across the application. */
export const registry = new Registry();

collectDefaultMetrics({ register: registry });

/** Gauge tracking the current number of active WebSocket connections. */
export const wsConnectionsGauge = new Gauge({
  name: "tapster_ws_connections_total",
  help: "Current number of WebSocket connections",
  registers: [registry],
});

/** Counter for click batches processed, labeled by status (accepted/rejected/duplicate). */
export const clickBatchesCounter = new Counter({
  name: "tapster_click_batches_total",
  help: "Total click batches processed",
  labelNames: ["status"] as const, // accepted, rejected, duplicate
  registers: [registry],
});

/** Counter for total individual clicks processed. */
export const clicksCounter = new Counter({
  name: "tapster_clicks_total",
  help: "Total clicks processed",
  registers: [registry],
});

/** Histogram measuring click batch processing latency in seconds. */
export const clickBatchDuration = new Histogram({
  name: "tapster_click_batch_duration_seconds",
  help: "Click batch processing duration",
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1],
  registers: [registry],
});

/** Counter for authentication attempts, labeled by status (success/failure). */
export const authCounter = new Counter({
  name: "tapster_auth_total",
  help: "Authentication attempts",
  labelNames: ["status"] as const, // success, failure
  registers: [registry],
});

/** Counter for rate limit rejections. */
export const rateLimitCounter = new Counter({
  name: "tapster_rate_limit_total",
  help: "Rate limit events",
  registers: [registry],
});

/** Histogram measuring leaderboard broadcast tick latency in seconds. */
export const leaderboardBroadcastDuration = new Histogram({
  name: "tapster_leaderboard_broadcast_duration_seconds",
  help: "Leaderboard broadcast duration",
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [registry],
});

/** Counter for click-sync worker batches processed from the Redis stream. */
export const syncBatchesCounter = new Counter({
  name: "tapster_sync_batches_total",
  help: "Stream sync batches processed",
  registers: [registry],
});

/** Counter for individual stream messages synced to PostgreSQL. */
export const syncMessagesCounter = new Counter({
  name: "tapster_sync_messages_total",
  help: "Stream messages synced to Postgres",
  registers: [registry],
});
