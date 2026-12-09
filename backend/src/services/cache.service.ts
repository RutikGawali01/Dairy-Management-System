import { redis, isRedisConnected } from "../config/redis.js";
import logger from "../config/logger.js";
import { cacheKeys } from "../utils/cacheKeys.js";
import { recordCacheOutcome } from "../utils/requestMetrics.js";

interface CacheEntry {
  value: string;
  expiresAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  invalidations: number;
  invalidationFailures: number;
  redisErrors: number;
  coalescedWaits: number;
}

const MAX_IN_FLIGHT = 500;
const memoryStore = new Map<string, CacheEntry>();
const memoryVersions = new Map<string, number>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function safeSerialize(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (typeof val === "bigint") {
      return val.toString();
    }
    // Preserve Prisma Decimal objects cleanly if encountered
    if (
      val !== null &&
      typeof val === "object" &&
      typeof (val as { toFixed?: unknown }).toFixed === "function" &&
      "d" in val &&
      "e" in val &&
      "s" in val
    ) {
      return (val as { toString: () => string }).toString();
    }
    return val;
  });
}

class CacheService {
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    sets: 0,
    invalidations: 0,
    invalidationFailures: 0,
    redisErrors: 0,
    coalescedWaits: 0,
  };

  getStats(): CacheStats {
    return { ...this.stats };
  }

  resetStats(): void {
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      invalidations: 0,
      invalidationFailures: 0,
      redisErrors: 0,
      coalescedWaits: 0,
    };
    memoryStore.clear();
    memoryVersions.clear();
  }

  /**
   * GET
   */
  async get<T>(key: string, options?: { trackMetrics?: boolean }): Promise<T | null> {
    const track = options?.trackMetrics !== false;
    try {
      if (isRedisConnected() && redis.isReady) {
        const data = await redis.get(key);
        if (data !== null) {
          if (track) {
            this.stats.hits += 1;
            recordCacheOutcome("HIT");
          }
          return JSON.parse(data) as T;
        }
        if (track) {
          this.stats.misses += 1;
          recordCacheOutcome("MISS");
        }
        return null;
      }
    } catch (error) {
      this.stats.redisErrors += 1;
      logger.warn(`[CacheService] get failed for key "${key}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // In-memory fallback only when Redis is not connected
    const entry = memoryStore.get(key);
    if (!entry) {
      if (track) {
        this.stats.misses += 1;
        recordCacheOutcome("MISS");
      }
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      memoryStore.delete(key);
      if (track) {
        this.stats.misses += 1;
        recordCacheOutcome("MISS");
      }
      return null;
    }
    try {
      if (track) {
        this.stats.hits += 1;
        recordCacheOutcome("HIT");
      }
      return JSON.parse(entry.value) as T;
    } catch {
      if (track) {
        this.stats.misses += 1;
        recordCacheOutcome("MISS");
      }
      return null;
    }
  }

  /**
   * SET
   */
  async set(key: string, value: unknown, ttl = 3600): Promise<void> {
    if (ttl <= 0) {
      return;
    }
    const serialized = safeSerialize(value);
    try {
      if (isRedisConnected() && redis.isReady) {
        await redis.set(key, serialized, { EX: ttl });
        this.stats.sets += 1;
        return;
      }
    } catch (error) {
      this.stats.redisErrors += 1;
      logger.warn(`[CacheService] set failed for key "${key}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    memoryStore.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttl * 1000,
    });
    this.stats.sets += 1;
  }

  /**
   * DELETE
   */
  async del(key: string): Promise<void> {
    try {
      if (isRedisConnected() && redis.isReady) {
        await redis.del(key);
      }
      this.stats.invalidations += 1;
    } catch (error) {
      this.stats.redisErrors += 1;
      this.stats.invalidationFailures += 1;
      logger.warn(`[CacheService] del failed for key "${key}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    memoryStore.delete(key);
  }

  /**
   * EXISTS
   */
  async exists(key: string): Promise<boolean> {
    try {
      if (isRedisConnected() && redis.isReady) {
        const result = await redis.exists(key);
        return result === 1;
      }
    } catch (error) {
      this.stats.redisErrors += 1;
      logger.warn(`[CacheService] exists failed for key "${key}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const entry = memoryStore.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      memoryStore.delete(key);
      return false;
    }
    return true;
  }

  /**
   * CLEAR PATTERN using non-blocking SCAN (never KEYS).
   */
  async clearPattern(pattern: string): Promise<void> {
    try {
      if (isRedisConnected() && redis.isReady) {
        const batch: string[] = [];
        for await (const chunk of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
          if (Array.isArray(chunk)) {
            batch.push(...chunk);
          } else {
            batch.push(chunk);
          }
          if (batch.length >= 100) {
            await redis.del(batch.splice(0, batch.length));
          }
        }
        if (batch.length > 0) {
          await redis.del(batch);
        }
      }
      this.stats.invalidations += 1;
    } catch (error) {
      this.stats.redisErrors += 1;
      this.stats.invalidationFailures += 1;
      logger.warn(`[CacheService] clearPattern failed for pattern "${pattern}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const regex = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
    for (const k of memoryStore.keys()) {
      if (regex.test(k)) {
        memoryStore.delete(k);
      }
    }
  }

  /**
   * Reads the current tenant+domain cache version (1 if unset).
   */
  async getDomainVersion(dairyId: string, domain: string): Promise<number> {
    const verKey = cacheKeys.domainVersion(dairyId, domain);
    try {
      if (isRedisConnected() && redis.isReady) {
        const raw = await redis.get(verKey);
        if (raw) {
          const parsed = Number.parseInt(raw, 10);
          if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
          }
        }
        return 1;
      }
    } catch (error) {
      this.stats.redisErrors += 1;
      logger.warn(`[CacheService] getDomainVersion failed for "${verKey}":`, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return memoryVersions.get(verKey) ?? 1;
  }

  /**
   * Atomically increments the tenant+domain cache version with bounded retry.
   * Never throws on Redis failure so committed DB transactions are not reported as failed.
   */
  async bumpDomainVersion(dairyId: string, domain: string, maxRetries = 2): Promise<boolean> {
    const verKey = cacheKeys.domainVersion(dairyId, domain);
    const nextMem = (memoryVersions.get(verKey) ?? 1) + 1;
    memoryVersions.set(verKey, nextMem);

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (isRedisConnected() && redis.isReady) {
          await redis.incr(verKey);
          this.stats.invalidations += 1;
          return true;
        }
        return true;
      } catch (error) {
        this.stats.redisErrors += 1;
        if (attempt === maxRetries) {
          this.stats.invalidationFailures += 1;
          logger.error(`[CacheService] bumpDomainVersion failed after retries for "${verKey}"`, {
            dairyId,
            domain,
            error: error instanceof Error ? error.message : String(error),
          });
          return false;
        }
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
      }
    }
    return false;
  }

  /**
   * Cache-aside helper with bounded request coalescing (stampede protection)
   * and version re-check before caching to prevent stale repopulation under concurrent writes.
   */
  async getOrSetVersioned<T>(options: {
    dairyId: string;
    domain: string;
    ttlSeconds: number;
    buildKey: (version: number) => string;
    loader: () => Promise<T>;
  }): Promise<T> {
    const { dairyId, domain, ttlSeconds, buildKey, loader } = options;
    if (ttlSeconds <= 0) {
      recordCacheOutcome("BYPASS");
      return loader();
    }

    const capturedVersion = await this.getDomainVersion(dairyId, domain);
    const key = buildKey(capturedVersion);

    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const existingFlight = inFlightRequests.get(key) as Promise<T> | undefined;
    if (existingFlight) {
      this.stats.coalescedWaits += 1;
      return existingFlight;
    }

    const flightPromise = (async () => {
      try {
        const fresh = await loader();
        const latestVersion = await this.getDomainVersion(dairyId, domain);
        if (latestVersion === capturedVersion) {
          await this.set(key, fresh, ttlSeconds);
        }
        return fresh;
      } finally {
        inFlightRequests.delete(key);
      }
    })();

    if (inFlightRequests.size < MAX_IN_FLIGHT) {
      inFlightRequests.set(key, flightPromise);
    }

    return flightPromise;
  }
}

export const cache = new CacheService();
