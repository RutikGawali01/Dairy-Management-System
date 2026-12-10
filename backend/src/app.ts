import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression"; 
import cookieParser from "cookie-parser";
import hpp from "hpp";
import morgan from "morgan";
import routes from "./routes/index.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import assistantGatewayRoutes from "./modules/ai/assistant-voice.routes.js";
import smsGatewayWebhookRoutes from "./modules/notifications/routes/sms-gateway-webhook.routes.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import errorMiddleware from "./middleware/error.middleware.js";
import { requestMetricsMiddleware } from "./utils/requestMetrics.js";
import { prisma } from "./db/index.js";
import { isRedisConnected } from "./config/redis.js";

const app = express();

app.set("trust proxy", 1);

const isProduction = process.env.NODE_ENV === "production";

const allowedOrigins = [
  ...(isProduction
    ? []
    : [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
      ]),
  ...(process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
    : []),
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, Postman, curl)
      if (!origin) return callback(null, true);

      if (
        allowedOrigins.includes(origin) ||
        (!isProduction && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
      ) {
        return callback(null, true);
      }

      return callback(new Error(`CORS policy blocked origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-ID"],
  })
);

app.use(
  "/api/v1/webhooks",
  helmet(),
  smsGatewayWebhookRoutes
);

app.use(express.json());

app.use(cookieParser());

app.use(helmet());

app.use(compression());

app.use(morgan("dev"));



app.use(hpp());

app.use(requestMetricsMiddleware);

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "UP",
    service: "dairy-backend",
    timestamp: new Date().toISOString(),
  });
});

app.get("/health/live", (_req, res) => {
  res.status(200).json({
    status: "UP",
    service: "dairy-backend",
    timestamp: new Date().toISOString(),
  });
});

app.get("/health/ready", async (_req, res) => {
  let dbUp = false;
  let timeoutId: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error("PostgreSQL readiness check timeout")), 3000);
        timeoutId.unref();
      }),
    ]);
    dbUp = true;
  } catch {
    dbUp = false;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
  const redisUp = isRedisConnected();
  if (!dbUp) {
    return res.status(503).json({
      status: "DOWN",
      service: "dairy-backend",
      dependencies: {
        postgresql: "down",
        redis: redisUp ? "up" : "degraded_fallback",
      },
      timestamp: new Date().toISOString(),
    });
  }
  return res.status(200).json({
    status: redisUp ? "UP" : "DEGRADED",
    service: "dairy-backend",
    dependencies: {
      postgresql: "up",
      redis: redisUp ? "up" : "degraded_fallback",
    },
    timestamp: new Date().toISOString(),
  });
});

app.use(apiLimiter);

app.get("/", (req, res) => {
  res.send("Dairy API Running");
});

app.use("/api/v1", routes);
app.use("/api/ai", aiRoutes);
app.use("/api/assistant", assistantGatewayRoutes);
app.use(errorMiddleware);

export default app;