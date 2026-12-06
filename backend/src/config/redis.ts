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
let lastErrorLoggedAt = 0;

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
    const wasConnected = connected;
    connected = false;
    const now = Date.now();
    // Log on disconnect or throttled (every 30s) during outages without exposing credentials
    if (wasConnected || now - lastErrorLoggedAt > 30000) {
      lastErrorLoggedAt = now;
      logger.warn("Redis connection error (degrading to in-memory cache)", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
);

/**
 * CONNECT (bounded startup timeout; never blocks server boot indefinitely)
 */

const REDIS_STARTUP_TIMEOUT_MS = 3000;

export const connectRedis =
  async (): Promise<void> => {
    if (process.env.NODE_ENV === "production" && !process.env.REDIS_URL?.trim()) {
      connected = false;
      logger.warn("Redis initialization degraded: REDIS_URL not configured in production; using in-memory cache fallback");
      return;
    }

    logger.info("Redis initialization started");

    try {
      if (!redis.isOpen) {
        let timeoutId: NodeJS.Timeout | undefined;
        await Promise.race([
          redis.connect(),
          new Promise<void>((resolve) => {
            timeoutId = setTimeout(() => {
              logger.warn("Redis initialization timed out; continuing startup with in-memory cache fallback", {
                timeoutMs: REDIS_STARTUP_TIMEOUT_MS,
              });
              resolve();
            }, REDIS_STARTUP_TIMEOUT_MS);
            timeoutId.unref();
          }),
        ]);
        if (timeoutId) clearTimeout(timeoutId);
      }

      if (connected) {
        logger.info("Redis initialization completed");
      } else {
        logger.warn("Redis initialization degraded: continuing with in-memory cache fallback");
      }
    } catch (error) {
      connected = false;
      logger.warn("Redis initialization degraded", {
        error: error instanceof Error ? error.message : String(error),
      });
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