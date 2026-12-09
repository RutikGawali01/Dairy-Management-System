import type { Decimal } from "../../../utils/decimal.js";
import type { NOTIFICATION_EVENTS } from "../constants/notification-events.js";
import type {
  MilkShift,
  NotificationEvent,
  NotificationPaymentMode,
} from "./notification-event.types.js";

export type NumericInput = number | string | Decimal;
export type DateInput = Date | string;

export interface MilkCollectionCreatedPayload {
  dairyName: string;
  collectionDate: DateInput;
  shift: MilkShift;
  quantity: NumericInput;
  fat: NumericInput;
  snf?: NumericInput | null;
  rate: NumericInput;
  totalAmount: NumericInput;
  collectionType?: "FIXED_RATE" | "FAT_BASED" | "FAT_SNF_BASED";
}

export interface MilkCollectionCorrectedPayload {
  dairyName: string;
  collectionDate: DateInput;
  shift: MilkShift;
  quantity: NumericInput;
  fat: NumericInput;
  snf?: NumericInput | null;
  rate: NumericInput;
  totalAmount: NumericInput;
  previousAmount?: NumericInput | null;
  collectionType?: "FIXED_RATE" | "FAT_BASED" | "FAT_SNF_BASED";
}

export interface MilkCollectionReversedPayload {
  dairyName: string;
  collectionDate: DateInput;
  shift: MilkShift;
  quantity: NumericInput;
  reversedAmount: NumericInput;
}

export interface FeedSaleCreatedPayload {
  dairyName: string;
  feedName: string;
  quantity: NumericInput;
  quantityUnit: string;
  totalAmount: NumericInput;
  transactionDate: DateInput;
  outstandingFeedBalance?: NumericInput | null;
}

export interface AdvanceIssuedPayload {
  dairyName: string;
  advanceAmount: NumericInput;
  outstandingBalance: NumericInput;
  transactionDate: DateInput;
}

export interface AdvanceRepaidPayload {
  dairyName: string;
  repaidAmount: NumericInput;
  remainingBalance: NumericInput;
  transactionDate: DateInput;
}

export interface BillSettledPayload {
  dairyName: string;
  periodStartDate: DateInput;
  periodEndDate: DateInput;
  grossMilkAmount: NumericInput;
  feedDeduction: NumericInput;
  advanceDeduction: NumericInput;
  netPayableAmount: NumericInput;
}

export interface PaymentRecordedPayload {
  dairyName: string;
  paymentAmount: NumericInput;
  paymentMode: NotificationPaymentMode;
  remainingPayableBalance: NumericInput;
  paymentDate: DateInput;
}

export interface PaymentReversedPayload {
  dairyName: string;
  reversedAmount: NumericInput;
  updatedOutstandingBalance: NumericInput;
  reversalDate: DateInput;
}

export interface DailyMilkSummaryPayload {
  dairyName: string;
  summaryDate: DateInput;
  morningQuantity: NumericInput;
  eveningQuantity: NumericInput;
  totalQuantity: NumericInput;
  totalAmount: NumericInput;
}

export interface NotificationPayloadMap {
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED]: MilkCollectionCreatedPayload;
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CORRECTED]: MilkCollectionCorrectedPayload;
  [NOTIFICATION_EVENTS.MILK_COLLECTION_REVERSED]: MilkCollectionReversedPayload;
  [NOTIFICATION_EVENTS.FEED_SALE_CREATED]: FeedSaleCreatedPayload;
  [NOTIFICATION_EVENTS.ADVANCE_ISSUED]: AdvanceIssuedPayload;
  [NOTIFICATION_EVENTS.ADVANCE_REPAID]: AdvanceRepaidPayload;
  [NOTIFICATION_EVENTS.BILL_SETTLED]: BillSettledPayload;
  [NOTIFICATION_EVENTS.PAYMENT_RECORDED]: PaymentRecordedPayload;
  [NOTIFICATION_EVENTS.PAYMENT_REVERSED]: PaymentReversedPayload;
  [NOTIFICATION_EVENTS.DAILY_MILK_SUMMARY]: DailyMilkSummaryPayload;
}

export type NotificationEventEnvelope<
  E extends NotificationEvent = NotificationEvent,
> = {
  [K in E]: {
    event: K;
    payload: NotificationPayloadMap[K];
  };
}[E];

