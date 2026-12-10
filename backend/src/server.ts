import dotenv from "dotenv";

dotenv.config();

import { validateRequiredEnv } from "./config/envValidation.js";
validateRequiredEnv();

import app from "./app.js";

import logger from "./config/logger.js";

import { prisma } from "./db/index.js";

import {
    connectRedis,
    disconnectRedis,
} from "./config/redis.js";
import { createOutboxDispatcher } from "./modules/notifications/services/outbox-dispatcher.service.js";
import { createOutboxReconciliationService } from "./modules/notifications/services/outbox-reconciliation.service.js";
import { DlqRecoveryService } from "./modules/notifications/services/dlq-recovery.service.js";
import { SmsDispatchWorkerService } from "./modules/notifications/workers/sms-dispatch.worker.js";
import { SmsReconciliationWorkerService } from "./modules/notifications/workers/sms-reconciliation.worker.js";

const PORT =
    Number(process.env.PORT) || 5000;

const DB_STARTUP_TIMEOUT_MS = 5000;

// START SERVER

const startServer = async () => {
    const startupStartMs = Date.now();

    try {
        // INITIALIZE POSTGRESQL (bounded timeout so HTTP server still binds for health/liveness)
        logger.info("PostgreSQL initialization started");
        let dbTimer: NodeJS.Timeout | undefined;
        try {
            await Promise.race([
                prisma.$connect(),
                new Promise((_, reject) => {
                    dbTimer = setTimeout(
                        () => reject(new Error(`PostgreSQL connection timed out after ${DB_STARTUP_TIMEOUT_MS}ms`)),
                        DB_STARTUP_TIMEOUT_MS
                    );
                    dbTimer.unref();
                }),
            ]);
            logger.info("PostgreSQL initialization completed");
        } catch (dbError: any) {
            logger.warn("PostgreSQL initialization failed", {
                message: dbError?.message || String(dbError),
            });
        } finally {
            if (dbTimer) clearTimeout(dbTimer);
        }

        // INITIALIZE REDIS (bounded timeout, graceful fallback to in-memory cache)
        await connectRedis();

        // INITIALIZE NOTIFICATION OUTBOX DISPATCHER & RECONCILIATION (disabled by default)
        const { dispatcher: outboxDispatcher, producer: outboxProducer } =
            createOutboxDispatcher(prisma);
        const outboxReconciler = createOutboxReconciliationService(
            prisma,
            outboxProducer
        );
        const smsDispatchWorker = new SmsDispatchWorkerService({
            prisma,
            producer: outboxProducer,
        });
        const smsReconciliationWorker = new SmsReconciliationWorkerService({
            prisma,
            producer: outboxProducer,
        });
        const dlqRecoveryService = new DlqRecoveryService(prisma, outboxProducer);
        outboxDispatcher.start();
        outboxReconciler.start();
        smsDispatchWorker.start();
        smsReconciliationWorker.start();

        let recoveryTimer: NodeJS.Timeout | undefined;
        let recoveryInFlight = false;
        if (
            process.env.SMS_WORKER_ENABLED?.trim().toLowerCase() === "true" ||
            process.env.SMS_RECONCILIATION_WORKER_ENABLED?.trim().toLowerCase() === "true"
        ) {
            recoveryTimer = setInterval(async () => {
                if (recoveryInFlight) return;
                recoveryInFlight = true;
                try {
                    await dlqRecoveryService.reconcileMissingDeadLetterJobs(50);
                    await smsReconciliationWorker.reconcileMissingReconciliationJobs(50);
                    await smsDispatchWorker.reconcileDueDeferredQuotaNotifications(50);
                    await outboxReconciler.ageWaitingDispatchJobs(100);
                } catch (err: any) {
                    logger.warn("Periodic DLQ/reconciliation sync failed", {
                        message: err?.message || String(err),
                    });
                } finally {
                    recoveryInFlight = false;
                }
            }, 60_000);
            recoveryTimer.unref();
        }

        // INITIALIZE HTTP SERVER (dual-stack :: accepts both IPv6 and IPv4 on Linux/Railway)
        logger.info("HTTP server initialization started", { port: PORT });

        const server = app.listen(PORT, () => {
            const addr = server.address();
            const listeningAddress =
                typeof addr === "string"
                    ? addr
                    : addr
                      ? `${addr.address} (${addr.family})`
                      : "unknown";
            const listeningPort =
                typeof addr === "object" && addr ? addr.port : PORT;

            logger.info("HTTP server listening", {
                environment: process.env.NODE_ENV || "development",
                address: listeningAddress,
                port: listeningPort,
                startupDurationMs: Date.now() - startupStartMs,
            });
        });

        server.on("error", (err: NodeJS.ErrnoException) => {
            logger.error("Fatal HTTP server error", {
                code: err.code,
                message: err.message,
            });
            process.exit(1);
        });

        
        // GRACEFUL SHUTDOWN
         

        const shutdown = async (
            signal: string
        ) => {
            logger.warn(
                `🛑 ${signal} received`
            );

            const forceTimer = setTimeout(() => {
                logger.error("Forced shutdown after timeout");
                process.exit(1);
            }, 10000);
            forceTimer.unref();

            server.close(async () => {
                clearTimeout(forceTimer);
                if (recoveryTimer) clearInterval(recoveryTimer);
                await outboxDispatcher.stop();
                await outboxReconciler.stop();
                await smsDispatchWorker.stop();
                await smsReconciliationWorker.stop();
                await outboxProducer.close();
                await prisma.$disconnect();
                await disconnectRedis();

                logger.info(
                    "✅ Server closed"
                );

                process.exit(0);
            });
        };

        process.on(
            "SIGINT",
            shutdown
        );

        process.on(
            "SIGTERM",
            shutdown
        );

    
        // UNHANDLED ERRORS
        

        process.on(
            "unhandledRejection",
            (error) => {
                logger.error(
                    "Unhandled Rejection",
                    {
                        error,
                    }
                );
            }
        );

        process.on(
            "uncaughtException",
            (error) => {
                logger.error(
                    "Uncaught Exception",
                    {
                        error,
                    }
                );
            }
        );
    } catch (error) {
        logger.error("Fatal startup error", {
            message: error instanceof Error ? error.message : String(error),
        });

        process.exit(1);
    }
};

startServer();