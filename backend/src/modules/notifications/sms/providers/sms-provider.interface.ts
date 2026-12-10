import type {
  GatewayHealth,
  SmsDeliveryStatus,
  SmsProviderType,
  SmsSendRequest,
  SmsSendResult,
} from "../types/sms.types.js";

export interface SmsProvider {
  readonly name: SmsProviderType;

  send(request: SmsSendRequest): Promise<SmsSendResult>;

  getStatus(providerMessageId: string): Promise<SmsDeliveryStatus>;

  healthCheck(): Promise<GatewayHealth>;
}

