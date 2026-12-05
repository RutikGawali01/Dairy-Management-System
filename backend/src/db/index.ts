import { PrismaClient } from "@prisma/client";
import { recordDbQueryMetric } from "../utils/requestMetrics.js";

const globalForPrisma =
  globalThis as unknown as {
    prisma: any | undefined;
  };

function createInstrumentedPrisma() {
  const base = new PrismaClient({
    log:
      process.env.PRISMA_LOG_QUERIES === "true"
        ? ["query", "error", "warn"]
        : ["error", "warn"],
  });

  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }: { args: any; query: (a: any) => Promise<any> }) {
          const t0 = performance.now();
          try {
            return await query(args);
          } finally {
            recordDbQueryMetric(performance.now() - t0);
          }
        },
      },
      async $queryRaw({ args, query }: { args: any; query: (a: any) => Promise<any> }) {
        const t0 = performance.now();
        try {
          return await query(args);
        } finally {
          recordDbQueryMetric(performance.now() - t0);
        }
      },
      async $executeRaw({ args, query }: { args: any; query: (a: any) => Promise<any> }) {
        const t0 = performance.now();
        try {
          return await query(args);
        } finally {
          recordDbQueryMetric(performance.now() - t0);
        }
      },
    },
  });
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createInstrumentedPrisma();

if (
  process.env.NODE_ENV !== "production"
) {
  globalForPrisma.prisma = prisma;
}

export default prisma;