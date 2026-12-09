/** Pluggable transport contract. Implement a provider adapter and wire it into the dispatcher when an SMS gateway is selected. */
export type SmsMessage = { to: string; body: string; idempotencyKey: string };
export type SmsResult = { accepted: boolean; providerMessageId?: string };

export interface SmsGateway {
  send(message: SmsMessage): Promise<SmsResult>;
}

/** No gateway is configured yet; deliberately safe no-op for preview/local environments. */
export async function sendOrderSms(message: SmsMessage): Promise<SmsResult> {
  void message;
  console.info("[order-sms] skipped: no SMS gateway adapter configured");
  return { accepted: false };
}
