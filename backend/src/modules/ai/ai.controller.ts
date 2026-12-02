import { Request, Response } from "express";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import { aiService } from "./ai.service.js";

function getAdminId(req: Request): string {
  return req.aiContext!.adminId;
}

export const aiController = {
  getTodayCollection: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const data = await aiService.getTodayCollection(getAdminId(req), page, limit);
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
      limit
    );
    res.status(200).json(new ApiResponse(200, "Collection summary fetched", data));
  }),

  searchFarmers: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const q = req.query.q as string | undefined;
    const data = await aiService.searchFarmers(getAdminId(req), q, page, limit);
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
    const data = await aiService.getFeedStock(getAdminId(req), page, limit);
    res.status(200).json(new ApiResponse(200, "Feed stock fetched", data));
  }),

  getExpenseSummary: asyncHandler(async (req: Request, res: Response) => {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const data = await aiService.getExpenseSummary(getAdminId(req), startDate, endDate);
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
      limit
    );
    res.status(200).json(new ApiResponse(200, "Daily analytics fetched", data));
  }),
};

