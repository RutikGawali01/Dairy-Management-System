import { Router } from "express";
import { validate } from "../../middleware/validate.middleware.js";
import { aiServiceAuthMiddleware } from "./ai-auth.middleware.js";
import { aiController } from "./ai.controller.js";
import {
  dateRangeQuerySchema,
  farmerLedgerParamsSchema,
  farmerLedgerQuerySchema,
  farmerSearchQuerySchema,
  paginationQuerySchema,
} from "./ai.validation.js";

const router = Router();

router.use(aiServiceAuthMiddleware);

router.get(
  "/collection/today",
  validate({ query: paginationQuerySchema }),
  aiController.getTodayCollection
);

router.get(
  "/collection/summary",
  validate({ query: dateRangeQuerySchema }),
  aiController.getCollectionSummary
);

router.get(
  "/farmers/search",
  validate({ query: farmerSearchQuerySchema }),
  aiController.searchFarmers
);

router.get(
  "/farmers/:id/ledger",
  validate({ params: farmerLedgerParamsSchema, query: farmerLedgerQuerySchema }),
  aiController.getFarmerLedger
);

router.get(
  "/feed/stock",
  validate({ query: paginationQuerySchema }),
  aiController.getFeedStock
);

router.get(
  "/expenses/summary",
  validate({ query: dateRangeQuerySchema }),
  aiController.getExpenseSummary
);

router.get(
  "/analytics/daily",
  validate({ query: dateRangeQuerySchema }),
  aiController.getDailyAnalytics
);

export default router;

