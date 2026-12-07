export * from "./types";
export * from "./in-app";
export * from "./whatsapp";

import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

export class NotificationDispatcher {
  constructor(private readonly channels: NotificationChannel[]) {}

  async send(msg: NotificationMessage): Promise<Record<string, DeliveryResult>> {
    const results: Record<string, DeliveryResult> = {};
    for (const channel of this.channels) {
      try {
        results[channel.name] = await channel.send(msg);
      } catch (err) {
        results[channel.name] = { status: "FAILED", error: err instanceof Error ? err.message : String(err) };
      }
    }
    return results;
  }
}

export function forecastTemplateParams(userName: string, headline: string): string[] {
  const firstName = userName.trim().split(/\s+/)[0] ?? userName;
  return [firstName, headline];
}
