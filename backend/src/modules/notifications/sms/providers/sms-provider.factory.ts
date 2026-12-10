import type { SmsConfig } from "../types/sms.types.js";
import { AndroidSmsProvider } from "./android-sms.provider.js";
import { MockSmsProvider } from "./mock-sms.provider.js";
import type { SmsProvider } from "./sms-provider.interface.js";

/**
 * Resolves the configured SmsProvider implementation from validated SMS config.
 */
export function createSmsProvider(config: SmsConfig): SmsProvider {
  switch (config.provider) {
    case "mock":
      return new MockSmsProvider({
        deviceId: config.deviceId,
      });
    case "android":
    default:
      return new AndroidSmsProvider(config);
  }
}

