import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sessionStore } from "../provider/redis-store.provider.js";
import { authCounter } from "../provider/metrics.provider.js";
import { getConfig } from "../config/index.js";
import * as userRepo from "../repository/user.repository.js";
import { AppError } from "../shared/errors.js";
import { createLogger } from "../shared/logger.js";
import type {
  AuthResult,
  TelegramUser,
  SessionIdentity,
  UserProfile,
} from "../shared/types.js";
import type { UserRecord } from "../repository/user.repository.js";

const log = createLogger("auth");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toUserProfile(record: UserRecord): UserProfile {
  return {
    id: record.id,
    telegramId: record.telegramId.toString(),
    username: record.username,
    firstName: record.firstName,
  };
}

async function createSession(record: UserRecord): Promise<AuthResult> {
  const token = randomBytes(32).toString("hex");
  await sessionStore.create(record.id, token, record.telegramId.toString());
  authCounter.inc({ status: "success" });
  return { token, user: toUserProfile(record) };
}

/** Logs a warning, increments the failure counter, and throws an auth error. */
function failAuth(message: string): never {
  log.warn(message);
  authCounter.inc({ status: "failure" });
  throw new AppError("AUTH_INVALID", message);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validates Telegram Web App `initData` using HMAC-SHA256 with timing-safe comparison.
 */
export function validateInitData(initData: string): TelegramUser {
  const config = getConfig();
  const params = new URLSearchParams(initData);

  const hash = params.get("hash");
  if (!hash) failAuth("Missing hash in initData");

  params.delete("hash");

  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  // secret = HMAC-SHA256("WebAppData", bot_token)
  const secretKey = createHmac("sha256", "WebAppData")
    .update(config.TELEGRAM_BOT_TOKEN)
    .digest();

  const computedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  // Timing-safe comparison to prevent oracle attacks
  const hashBuffer = Buffer.from(hash, "hex");
  const computedBuffer = Buffer.from(computedHash, "hex");

  if (
    hashBuffer.length !== computedBuffer.length ||
    !timingSafeEqual(hashBuffer, computedBuffer)
  ) {
    failAuth("Invalid initData signature");
  }

  const userDataStr = params.get("user");
  if (!userDataStr) failAuth("Missing user data in initData");

  const userData = JSON.parse(userDataStr) as TelegramUser;
  if (!userData.id) failAuth("Missing user id in initData");

  return userData;
}

/**
 * Full Telegram authentication flow:
 * validate initData → upsert user → create session.
 */
export async function authenticate(initData: string): Promise<AuthResult> {
  const telegramUser = validateInitData(initData);

  const user = await userRepo.upsertByTelegramId(
    BigInt(telegramUser.id),
    telegramUser.username ?? null,
    telegramUser.first_name ?? null,
  );

  const result = await createSession(user);
  log.info(
    {
      userId: user.id,
      telegramId: telegramUser.id,
      username: telegramUser.username,
    },
    "Telegram auth success — session created",
  );
  return result;
}

/**
 * Development-only authentication that skips Telegram validation.
 */
export async function authenticateTest(
  userId: number,
  username?: string,
  firstName?: string,
): Promise<AuthResult> {
  const config = getConfig();
  if (config.NODE_ENV === "production") {
    throw new AppError("NOT_FOUND", "Not found", 404);
  }

  const user = await userRepo.upsertByTelegramId(
    BigInt(userId),
    username ?? null,
    firstName ?? null,
  );

  const result = await createSession(user);
  log.info({ userId: user.id, telegramId: userId }, "Test user authenticated");
  return result;
}

/**
 * Verifies a session token against Redis and returns the associated identity.
 */
export async function verifyToken(token: string): Promise<SessionIdentity> {
  const session = await sessionStore.getByToken(token);
  if (!session) {
    log.warn(
      { tokenPrefix: token.slice(0, 8) },
      "Token verification failed — expired or invalid",
    );
    throw new AppError("AUTH_TOKEN_INVALID", "Invalid or expired token", 401);
  }
  return session;
}
