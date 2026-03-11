import type { WebSocket } from "ws";
import type { WsServerMessage } from "@tapster/shared";
import { getRedis, getSubscriber } from "./redis.provider.js";
import { REDIS_KEYS, REDIS_TTL } from "../shared/redis-keys.js";
import type { LocalClient } from "../shared/types.js";
import { createLogger } from "../shared/logger.js";

const log = createLogger("ws-adapter");

/**
 * WebSocket connection manager that uses Redis pub/sub for cross-process message delivery.
 * Enforces one connection per user and supports both broadcast and targeted messaging.
 */
export class WsAdapter {
  private localClients = new Map<number, LocalClient>();
  private subscribedUserChannels = new Set<string>();

  /** Subscribes to the Redis broadcast channel and starts routing messages to local clients. */
  async init(): Promise<void> {
    const subscriber = getSubscriber();

    await subscriber.subscribe(REDIS_KEYS.wsBroadcastChannel);

    subscriber.on("message", (channel: string, message: string) => {
      if (channel === REDIS_KEYS.wsBroadcastChannel) {
        for (const client of this.localClients.values()) {
          this.safeSend(client.socket, message);
        }
        return;
      }

      // Check if this is a user-specific channel
      const userChannelPrefix = "ws:user:";
      if (channel.startsWith(userChannelPrefix)) {
        const userIdStr = channel.slice(userChannelPrefix.length);
        const userId = parseInt(userIdStr, 10);
        const client = this.localClients.get(userId);
        if (client) {
          this.safeSend(client.socket, message);
        }
      }
    });

    log.info("WsAdapter initialized, subscribed to broadcast channel");
  }

  /**
   * Registers a WebSocket client, acquiring a connection slot in Redis.
   * If the user already has an active session, the old one is kicked via pub/sub.
   */
  async registerClient(userId: number, socket: WebSocket): Promise<void> {
    const redis = getRedis();
    const subscriber = getSubscriber();
    const connKey = REDIS_KEYS.wsConnection(userId);

    // Try to acquire connection slot (NX = only if not exists)
    const acquired = await redis.set(
      connKey,
      process.pid.toString(),
      "EX",
      REDIS_TTL.WS_CONNECTION,
      "NX",
    );

    if (!acquired) {
      // Another session exists — kick the old one
      log.info({ userId }, "Kicking existing session for new connection");
      const userChannel = REDIS_KEYS.wsUserChannel(userId);
      const kickMessage: WsServerMessage = {
        type: "session:kick",
        reason: "New session opened",
      };
      await redis.publish(userChannel, JSON.stringify(kickMessage));

      // Overwrite the connection key
      await redis.set(
        connKey,
        process.pid.toString(),
        "EX",
        REDIS_TTL.WS_CONNECTION,
      );
    }

    // Store locally
    this.localClients.set(userId, { socket, userId });

    // Subscribe to user-specific channel
    const userChannel = REDIS_KEYS.wsUserChannel(userId);
    if (!this.subscribedUserChannels.has(userChannel)) {
      await subscriber.subscribe(userChannel);
      this.subscribedUserChannels.add(userChannel);
    }

    log.info(
      { userId, clientCount: this.localClients.size },
      "Client registered",
    );
  }

  /** Removes a client from local state and releases the Redis connection slot. */
  async unregisterClient(userId: number): Promise<void> {
    const redis = getRedis();
    const subscriber = getSubscriber();

    this.localClients.delete(userId);

    const connKey = REDIS_KEYS.wsConnection(userId);
    await redis.del(connKey);

    const userChannel = REDIS_KEYS.wsUserChannel(userId);
    if (this.subscribedUserChannels.has(userChannel)) {
      await subscriber.unsubscribe(userChannel);
      this.subscribedUserChannels.delete(userChannel);
    }

    log.info(
      { userId, clientCount: this.localClients.size },
      "Client unregistered",
    );
  }

  /** Publishes a message to all connected clients across all server instances. */
  async broadcast(message: WsServerMessage): Promise<void> {
    const redis = getRedis();
    log.debug(
      { type: message.type, localClientCount: this.localClients.size },
      "Broadcasting message",
    );
    await redis.publish(REDIS_KEYS.wsBroadcastChannel, JSON.stringify(message));
  }

  /** Sends a message to a specific user via their dedicated Redis channel. */
  async sendToUser(userId: number, message: WsServerMessage): Promise<void> {
    const redis = getRedis();
    const userChannel = REDIS_KEYS.wsUserChannel(userId);
    await redis.publish(userChannel, JSON.stringify(message));
  }

  /** Returns the map of clients connected to this specific server process. */
  getLocalClients(): Map<number, LocalClient> {
    return this.localClients;
  }

  /** Extends the TTL on a user's Redis connection slot to prevent expiry during long sessions. */
  async refreshConnection(userId: number): Promise<void> {
    const redis = getRedis();
    const connKey = REDIS_KEYS.wsConnection(userId);
    await redis.expire(connKey, REDIS_TTL.WS_CONNECTION);
    log.debug(
      { userId, ttl: REDIS_TTL.WS_CONNECTION },
      "Connection TTL refreshed",
    );
  }

  private safeSend(socket: WebSocket, data: string): void {
    try {
      if (socket.readyState === socket.OPEN) {
        socket.send(data);
      }
    } catch (err) {
      log.error({ err }, "Failed to send WebSocket message");
    }
  }
}
