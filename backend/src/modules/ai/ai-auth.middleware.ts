import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../../db/index.js";
import logger from "../../config/logger.js";
import { cache } from "../../services/cache.service.js";
import { cacheTtlConfig } from "../../config/cacheTtl.js";
import { cacheKeys } from "../../utils/cacheKeys.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { AiServiceContext } from "./ai.types.js";

interface InternalAiTokenPayload {
  sub?: string;
  adminId?: string;
  role?: string;
  service?: string;
  aud?: string;
  iss?: string;
}

declare global {
  namespace Express {
    interface Request {
      aiContext?: AiServiceContext;
    }
  }
}

const ALLOWED_AI_ROLES = new Set(["OWNER", "ADMIN", "MANAGER", "OPERATOR", "ACCOUNTANT"]);

export function requireAiRoles(...allowedRoles: AiServiceContext["role"][]) {
  const allowed = new Set(allowedRoles);
  return (req: Request, _res: Response, next: NextFunction) => {
    const role = req.aiContext?.role;
    if (!role || !allowed.has(role)) {
      return next(
        new ApiError(403, "Insufficient permissions for this AI business module", {
          code: "FORBIDDEN_AI_MODULE",
        })
      );
    }
    return next();
  };
}

/**
 * Authenticates short-lived signed internal tokens from smart-dairy-ai-service,
 * enforces RBAC + tenant existence, and attaches immutable {@code req.aiContext}.
 * The AI caller can never override dairy/admin ID or role via query/body parameters.
 */
export const aiServiceAuthMiddleware = asyncHandler(
  async (req: Request, res: Response, next: NextFunction) => {
    const startTime = Date.now();
    const requestId =
      (req.headers["x-request-id"] as string | undefined) || crypto.randomUUID();

    const secret = process.env.AI_INTERNAL_TOKEN_SECRET;
    if (!secret) {
      throw new ApiError(503, "AI internal service authentication is not configured", {
        code: "AI_AUTH_NOT_CONFIGURED",
      });
    }

    const token =
      (req.headers["x-ai-service-token"] as string | undefined) ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : undefined);

    if (!token) {
      throw new ApiError(401, "Missing internal AI service token", {
        code: "MISSING_AI_TOKEN",
      });
    }

    let decoded: InternalAiTokenPayload;
    try {
      decoded = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        audience: "dairy-backend-ai",
        issuer: "smart-dairy-ai-service",
      }) as InternalAiTokenPayload;
    } catch {
      throw new ApiError(401, "Invalid or expired internal AI service token", {
        code: "INVALID_AI_TOKEN",
      });
    }

    const adminId = decoded.adminId;
    const role = decoded.role;

    if (!adminId || typeof adminId !== "string") {
      throw new ApiError(403, "Token missing valid tenant/dairy context", {
        code: "MISSING_TENANT_CONTEXT",
      });
    }

    if (!role || !ALLOWED_AI_ROLES.has(role)) {
      throw new ApiError(403, "Insufficient AI service role permissions", {
        code: "FORBIDDEN_AI_ROLE",
      });
    }

    const sessionKey = cacheKeys.adminSession(adminId);
    let admin = await cache.get<{ id: string }>(sessionKey, { trackMetrics: false });

    if (!admin) {
      admin = await prisma.admin.findUnique({
        where: { id: adminId },
        select: { id: true },
      });
      if (admin) {
        await cache.set(sessionKey, admin, cacheTtlConfig.adminSession);
      }
    }

    if (!admin) {
      throw new ApiError(403, "Dairy tenant not found or access denied", {
        code: "TENANT_NOT_FOUND",
      });
    }

    req.aiContext = {
      adminId: admin.id,
      role: role as AiServiceContext["role"],
      actorType: "AI_SERVICE",
      requestId,
    };

    res.on("finish", () => {
      logger.info("AI internal API audit", {
        requestId,
        adminId: admin.id,
        role,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startTime,
      });
    });

    next();
  }
);

