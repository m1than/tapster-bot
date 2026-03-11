import { z } from "zod";

/** Zod schema that validates and coerces all required environment variables. */
export const envSchema = z.object({
  // Telegram
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  WEB_APP_URL: z.string().url().default("https://tapster.example.com"),

  // Database
  DATABASE_URL: z.string().url(),

  // Redis
  REDIS_URL: z.string().default("redis://localhost:6379"),

  // Server
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(3000),
  INSTANCE_ID: z.string().optional(),

  // Logging
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  // Game config
  GAME_MAX_CLICKS_PER_SESSION: z.coerce
    .number()
    .int()
    .positive()
    .default(10_000),
  GAME_SESSION_DURATION_SEC: z.coerce.number().int().positive().default(3600),
  GAME_BATCH_MAX_CLICKS: z.coerce.number().int().positive().default(15),
  GAME_BATCH_INTERVAL_MS: z.coerce.number().int().positive().default(300),
  GAME_RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().positive().default(1),
  GAME_RATE_LIMIT_MAX_BATCHES: z.coerce.number().int().positive().default(20),

  // Leaderboard
  LEADERBOARD_BROADCAST_INTERVAL_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(2000),
  LEADERBOARD_TOP_SIZE: z.coerce.number().int().positive().default(25),
});

/** Typed configuration object derived from {@link envSchema}. */
export type EnvConfig = z.infer<typeof envSchema>;
