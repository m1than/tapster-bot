import { envSchema } from './env.schema.js';
import type { EnvConfig } from './env.schema.js';
import { logger } from '../shared/logger.js';

let cachedConfig: EnvConfig | null = null;

export function loadConfig(): EnvConfig {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    logger.fatal({ errors: result.error.format() }, 'Invalid environment configuration');
    process.exit(1);
  }

  cachedConfig = result.data;
  logger.info('Configuration loaded successfully');
  return cachedConfig;
}

export function getConfig(): EnvConfig {
  if (!cachedConfig) {
    throw new Error('Config not loaded. Call loadConfig() first.');
  }
  return cachedConfig;
}

export type { EnvConfig };
