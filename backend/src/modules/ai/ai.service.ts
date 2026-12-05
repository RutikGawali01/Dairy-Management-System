import { aiCollectionService } from "./services/ai-collection.service.js";
import { aiFarmerService } from "./services/ai-farmer.service.js";
import { aiFeedService } from "./services/ai-feed.service.js";
import { aiExpenseService } from "./services/ai-expense.service.js";
import { aiAnalyticsService } from "./services/ai-analytics.service.js";
import { aiPaymentService } from "./services/ai-payment.service.js";
import { aiCrossAnalyticsService } from "./services/ai-cross-analytics.service.js";

export const aiService = {
  getTodayCollection: aiCollectionService.getTodayCollection,
  getCollectionSummary: aiCollectionService.getCollectionSummary,
  searchFarmers: aiFarmerService.searchFarmers,
  getFarmerLedger: aiFarmerService.getFarmerLedger,
  getFeedStock: aiFeedService.getFeedStock,
  getExpenseSummary: aiExpenseService.getExpenseSummary,
  getDailyAnalytics: aiAnalyticsService.getDailyAnalytics,
  getPendingPayments: aiPaymentService.getPendingPayments,
  getFarmerOutstandingSummary: aiCrossAnalyticsService.getFarmerOutstandingSummary,
  getFarmerBusinessSummary: aiCrossAnalyticsService.getFarmerBusinessSummary,
  getBusinessOverview: aiCrossAnalyticsService.getBusinessOverview,
  compareBusinessPeriods: aiCrossAnalyticsService.compareBusinessPeriods,
};

