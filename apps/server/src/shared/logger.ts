import pino, { type Logger } from "pino";

/** Root pino logger instance configured from environment variables. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  transport:
    process.env.NODE_ENV === "development"
      ? { target: "pino-pretty", options: { colorize: true } }
      : undefined,
});

/** Creates a child logger scoped to the given module name. */
export function createLogger(module: string): Logger {
  return logger.child({ module });
}
