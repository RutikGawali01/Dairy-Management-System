import {
  createClient,
  type RedisClientType,
} from "redis";

import logger from "./logger.js";

const globalForRedis =
  globalThis as unknown as {
    redis:
      | RedisClientType
      | undefined;
  };

export const redis: RedisClientType =
  globalForRedis.redis ??
  createClient({
    url:
      process.env.REDIS_URL ??
      "redis://127.0.0.1:6379",
    socket: {
      connectTimeout: 5000,
      reconnectStrategy(retries) {
        // Bounded exponential backoff (max 30s) so Redis recovers automatically after outages
        return Math.min(retries * 1000, 30000);
      },
    },
    pingInterval: 30000,
    
  });

let connected = false;

/**
 * STATUS
 */

export const isRedisConnected =
  (): boolean => connected;

/**
 * EVENTS
 */

redis.on(
  "connect",
  () => {
    logger.info(
      "Redis connecting..."
    );
  }
);

redis.on(
  "ready",
  () => {
    connected = true;

    logger.info(
      "✅ Redis ready"
    );
  }
);

redis.on(
  "end",
  () => {
    connected = false;

    logger.warn(
      "Redis disconnected"
    );
  }
);

redis.on(
  "error",
  (error) => {
    if (connected) {
      connected = false;
      logger.warn("Redis connection lost:", { error: error.message || error });
    }
  }
);

/**
 * CONNECT
 */

export const connectRedis =
  async (): Promise<void> => {
    if (process.env.NODE_ENV === "production" && !process.env.REDIS_URL?.trim()) {
      connected = false;
      logger.warn("REDIS_URL not configured in production; continuing with in-memory cache fallback");
      return;
    }

    try {

      if (!redis.isOpen) {
        await redis.connect();
      }

    } catch (error) {

      connected = false;

      logger.warn(
        "Redis unavailable",
        { error }
      );
    }
  };

/**
 * DISCONNECT
 */

export const disconnectRedis =
  async (): Promise<void> => {

    try {

      if (redis.isOpen) {
        await redis.quit();
      }

      connected = false;

      logger.info(
        "Redis disconnected"
      );

    } catch (error) {

      logger.error(
        "Redis disconnect error",
        { error }
      );
    }
  };

/**
 * DEV HOT RELOAD
 */

if (
  process.env.NODE_ENV !==
  "production"
) {
  globalForRedis.redis = redis;
}