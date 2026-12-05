import { Router } from "express";
import { validate } from "../../middleware/validate.middleware.js";
import { aiServiceAuthMiddleware, requireAiRoles } from "./ai-auth.middleware.js";
import { aiController } from "./ai.controller.js";
import {
  businessOverviewQuerySchema,
  dateRangeQuerySchema,
  farmerBusinessSummaryQuerySchema,
  farmerLedgerParamsSchema,
  farmerLedgerQuerySchema,
  farmerOutstandingSummaryQuerySchema,
  farmerSearchQuerySchema,
  paginationQuerySchema,
  periodComparisonQuerySchema,
} from "./ai.validation.js";

const router = Router();

router.use(aiServiceAuthMiddleware);

router.get(
  "/collection/today",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "OPERATOR", "ACCOUNTANT"),
  validate({ query: paginationQuerySchema }),
  aiController.getTodayCollection
);

router.get(
  "/collection/summary",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "OPERATOR", "ACCOUNTANT"),
  validate({ query: dateRangeQuerySchema }),
  aiController.getCollectionSummary
);

router.get(
  "/farmers/search",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "OPERATOR", "ACCOUNTANT"),
  validate({ query: farmerSearchQuerySchema }),
  aiController.searchFarmers
);

router.get(
  "/farmers/:id/ledger",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "OPERATOR", "ACCOUNTANT"),
  validate({ params: farmerLedgerParamsSchema, query: farmerLedgerQuerySchema }),
  aiController.getFarmerLedger
);

router.get(
  "/feed/stock",
  requireAiRoles("OWNER", "ADMIN", "MANAGER"),
  validate({ query: paginationQuerySchema }),
  aiController.getFeedStock
);

router.get(
  "/expenses/summary",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: dateRangeQuerySchema }),
  aiController.getExpenseSummary
);

router.get(
  "/analytics/daily",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: dateRangeQuerySchema }),
  aiController.getDailyAnalytics
);

router.get(
  "/payments/pending",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: paginationQuerySchema }),
  aiController.getPendingPayments
);

router.get(
  "/analytics/farmer-outstanding-summary",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: farmerOutstandingSummaryQuerySchema }),
  aiController.getFarmerOutstandingSummary
);

router.get(
  "/analytics/farmer-business-summary",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: farmerBusinessSummaryQuerySchema }),
  aiController.getFarmerBusinessSummary
);

router.get(
  "/analytics/business-overview",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: businessOverviewQuerySchema }),
  aiController.getBusinessOverview
);

router.get(
  "/analytics/period-comparison",
  requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"),
  validate({ query: periodComparisonQuerySchema }),
  aiController.compareBusinessPeriods
);

export default router;

