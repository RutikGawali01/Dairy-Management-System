import type {
  GatewayHealthResult,
  NormalizedSendSmsInput,
  SendSmsResult,
  SmsProviderType,
  SmsStatusResult,
} from "../types/sms.types.js";

export interface SmsProvider {
  readonly name: SmsProviderType;

  sendSms(input: NormalizedSendSmsInput): Promise<SendSmsResult>;

  getMessageStatus(messageId: string): Promise<SmsStatusResult>;

  checkHealth(): Promise<GatewayHealthResult>;
}

