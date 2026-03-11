import type { WebSocket } from "ws";

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** Public user profile returned to the client after authentication. */
export interface UserProfile {
  id: number;
  telegramId: string;
  username: string | null;
  firstName: string | null;
}

/** Payload returned on successful authentication. */
export interface AuthResult {
  token: string;
  user: UserProfile;
}

/** Telegram user object extracted from initData. */
export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
}

/** Shape of the session hash stored in Redis. */
export interface SessionData {
  token: string;
  telegramId: string;
  userId: string;
}

/** Resolved identity returned by token verification. */
export interface SessionIdentity {
  userId: number;
  telegramId: string;
}

// ---------------------------------------------------------------------------
// Click processing
// ---------------------------------------------------------------------------

/** Result of processing a click batch. */
export interface ProcessBatchResult {
  accepted: boolean;
  total: number;
  remaining: number;
}

/** A single entry from the Redis click stream. */
export interface StreamEntry {
  userId: number;
  clicks: number;
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

/** Result of a rate limit check. */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

/** A WebSocket connection tracked in process-local state. */
export interface LocalClient {
  socket: WebSocket;
  userId: number;
}
