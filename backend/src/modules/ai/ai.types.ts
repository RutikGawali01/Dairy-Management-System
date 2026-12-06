export interface AiServiceContext {
  adminId: string;
  role: "OWNER" | "ADMIN" | "MANAGER" | "OPERATOR" | "ACCOUNTANT";
  actorType: "AI_SERVICE";
  requestId: string;
}

export interface AiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AiPaginatedResult<T> {
  items: T[];
  pagination: AiPaginationMeta;
}

export interface AiCollectionSummaryDto {
  dateRange: { startDate: string; endDate: string };
  totalEntries: number;
  totalLitres: number;
  totalAmount: number;
  averageFat: number;
  averageSnf: number;
  byShift: Record<string, { entries: number; litres: number; amount: number }>;
}

export interface AiFarmerDto {
  id: string;
  code: number | string;
  name: string;
  mobile: string;
  milkType: string;
  isActive: boolean;
  advanceBalance?: number;
}

export interface AiFeedStockDto {
  purchaseId: string;
  feedName: string;
  dealerName: string;
  remainingQuantity: number;
  unitPrice: number;
  totalValue: number;
}

export interface AiExpenseSummaryDto {
  dateRange: { startDate: string; endDate: string };
  totalOutflow: number;
  categories: {
    feedPurchases: number;
    advancesDisbursed: number;
    farmerSettlementsPaid: number;
  };
}

export interface AiDailyAnalyticsPointDto {
  date: string;
  entries: number;
  totalLitres: number;
  totalAmount: number;
  averageFat: number;
  averageSnf: number;
}

export interface AiPendingPaymentDto {
  customerId: string;
  customerCode: number | string;
  customerName: string;
  unsettledEntries: number;
  totalLitres: number;
  grossPendingAmount: number;
}
