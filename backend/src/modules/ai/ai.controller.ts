import { Request, Response } from "express";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { buildScopeHash } from "../../utils/cacheKeys.js";
import { aiService } from "./ai.service.js";

function getAdminId(req: Request): string {
  return req.aiContext!.adminId;
}

function getScopeHash(req: Request): string {
  return buildScopeHash({
    dairyId: req.aiContext!.adminId,
    role: req.aiContext!.role,
    actorType: req.aiContext!.actorType,
  });
}

export const aiController = {
  getTodayCollection: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const data = await aiService.getTodayCollection(getAdminId(req), page, limit, getScopeHash(req));
    res.status(200).json(new ApiResponse(200, "Today's collection fetched", data));
  }),

  getCollectionSummary: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const data = await aiService.getCollectionSummary(
      getAdminId(req),
      startDate,
      endDate,
      page,
      limit,
      getScopeHash(req)
    );
    res.status(200).json(new ApiResponse(200, "Collection summary fetched", data));
  }),

  searchFarmers: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const q = req.query.q as string | undefined;
    const includeAdvanceBalance = req.aiContext?.role !== "OPERATOR";
    const data = await aiService.searchFarmers(
      getAdminId(req),
      q,
      page,
      limit,
      getScopeHash(req),
      includeAdvanceBalance
    );
    res.status(200).json(new ApiResponse(200, "Farmers fetched", data));
  }),

  getFarmerLedger: asyncHandler(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const data = await aiService.getFarmerLedger(getAdminId(req), id, startDate, endDate);
    res.status(200).json(new ApiResponse(200, "Farmer ledger fetched", data));
  }),

  getFeedStock: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const data = await aiService.getFeedStock(getAdminId(req), page, limit, getScopeHash(req));
    res.status(200).json(new ApiResponse(200, "Feed stock fetched", data));
  }),

  getExpenseSummary: asyncHandler(async (req: Request, res: Response) => {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const data = await aiService.getExpenseSummary(getAdminId(req), startDate, endDate, getScopeHash(req));
    res.status(200).json(new ApiResponse(200, "Expense summary fetched", data));
  }),

  getDailyAnalytics: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const data = await aiService.getDailyAnalytics(
      getAdminId(req),
      startDate,
      endDate,
      page,
      limit,
      getScopeHash(req)
    );
    res.status(200).json(new ApiResponse(200, "Daily analytics fetched", data));
  }),

  getPendingPayments: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const data = await aiService.getPendingPayments(getAdminId(req), page, limit);
    res.status(200).json(new ApiResponse(200, "Pending payments fetched", data));
  }),

  getFarmerOutstandingSummary: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;
    const data = await aiService.getFarmerOutstandingSummary(getAdminId(req), {
      farmerId: q.farmerId,
      farmerCode: q.farmerCode !== undefined ? Number(q.farmerCode) : undefined,
      startDate: q.startDate,
      endDate: q.endDate,
      hasMilkCollection: q.hasMilkCollection,
      hasOutstandingFeed: q.hasOutstandingFeed,
      hasOutstandingAdvance: q.hasOutstandingAdvance,
      hasPendingPayment: q.hasPendingPayment,
      purchasedFeedOnCreditInPeriod: q.purchasedFeedOnCreditInPeriod,
      milkType: q.milkType,
      sortBy: q.sortBy || "pendingPayment",
      sortOrder: q.sortOrder || "desc",
      page: Number(q.page || 1),
      limit: Number(q.limit || 20),
    });
    res.status(200).json(new ApiResponse(200, "Farmer outstanding summary fetched", data));
  }),

  getFarmerBusinessSummary: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;
    const data = await aiService.getFarmerBusinessSummary(
      getAdminId(req),
      q.farmerId,
      q.farmerCode !== undefined ? Number(q.farmerCode) : undefined,
      q.startDate,
      q.endDate
    );
    res.status(200).json(new ApiResponse(200, "Farmer business summary fetched", data));
  }),

  getBusinessOverview: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;
    const data = await aiService.getBusinessOverview(getAdminId(req), q.startDate, q.endDate, getScopeHash(req));
    res.status(200).json(new ApiResponse(200, "Business overview fetched", data));
  }),

  compareBusinessPeriods: asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as Record<string, any>;
    const data = await aiService.compareBusinessPeriods(
      getAdminId(req),
      String(q.currentStartDate),
      String(q.currentEndDate),
      String(q.previousStartDate),
      String(q.previousEndDate),
      getScopeHash(req)
    );
    res.status(200).json(new ApiResponse(200, "Business period comparison fetched", data));
  }),
};

