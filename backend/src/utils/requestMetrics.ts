import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import logger from "../config/logger.js";

export type CacheStatus = "HIT" | "MISS" | "BYPASS";

export interface RequestMetricsContext {
  requestId: string;
  startNs: bigint;
  dbQueryCount: number;
  dbQueryMs: number;
  cacheHits: number;
  cacheMisses: number;
  cacheBypassed: boolean;
}

const metricsStorage = new AsyncLocalStorage<RequestMetricsContext>();

export function getRequestMetricsContext(): RequestMetricsContext | undefined {
  return metricsStorage.getStore();
}

export function recordDbQueryMetric(durationMs: number): void {
  const ctx = metricsStorage.getStore();
  if (!ctx) return;
  ctx.dbQueryCount += 1;
  ctx.dbQueryMs += Math.max(0, durationMs);
}

export function recordCacheOutcome(outcome: "HIT" | "MISS" | "BYPASS"): void {
  const ctx = metricsStorage.getStore();
  if (!ctx) return;
  if (outcome === "HIT") {
    ctx.cacheHits += 1;
  } else if (outcome === "MISS") {
    ctx.cacheMisses += 1;
  } else {
    ctx.cacheBypassed = true;
  }
}

export function resolveCacheStatus(ctx: RequestMetricsContext): CacheStatus {
  if (ctx.cacheHits > 0 && ctx.cacheMisses === 0 && !ctx.cacheBypassed) {
    return "HIT";
  }
  if (ctx.cacheMisses > 0) {
    return "MISS";
  }
  return "BYPASS";
}

const VALID_REQUEST_ID = /^[a-zA-Z0-9._-]{1,64}$/;

export function requestMetricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header("x-request-id")?.trim();
  const requestId = incomingId && VALID_REQUEST_ID.test(incomingId) ? incomingId : randomUUID();
  const ctx: RequestMetricsContext = {
    requestId,
    startNs: process.hrtime.bigint(),
    dbQueryCount: 0,
    dbQueryMs: 0,
    cacheHits: 0,
    cacheMisses: 0,
    cacheBypassed: false,
  };

  res.setHeader("X-Request-ID", requestId);

  // Patch res.json/res.send so timing headers are attached before headers are flushed
  const originalEnd = res.end.bind(res);
  let headersStamped = false;
  const stampHeaders = () => {
    if (headersStamped || res.headersSent) return;
    headersStamped = true;
    const elapsedMs = Number(process.hrtime.bigint() - ctx.startNs) / 1_000_000;
    res.setHeader("X-Response-Time-Ms", elapsedMs.toFixed(2));
    res.setHeader("X-DB-Query-Count", String(ctx.dbQueryCount));
    res.setHeader("X-DB-Query-Ms", ctx.dbQueryMs.toFixed(2));
    res.setHeader("X-Cache-Status", resolveCacheStatus(ctx));
  };

  res.end = ((...args: Parameters<Response["end"]>) => {
    stampHeaders();
    return originalEnd(...args);
  }) as Response["end"];

  res.on("finish", () => {
    if (req.originalUrl.startsWith("/api/ai") || req.originalUrl.startsWith("/api/assistant")) {
      const elapsedMs = Number(process.hrtime.bigint() - ctx.startNs) / 1_000_000;
      logger.info("ai_backend_timing", {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(elapsedMs.toFixed(2)),
        dbQueryCount: ctx.dbQueryCount,
        dbQueryMs: Number(ctx.dbQueryMs.toFixed(2)),
        cacheStatus: resolveCacheStatus(ctx),
        cacheHits: ctx.cacheHits,
        cacheMisses: ctx.cacheMisses,
      });
    }
  });

  metricsStorage.run(ctx, () => next());
}

