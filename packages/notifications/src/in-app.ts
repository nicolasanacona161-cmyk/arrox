import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

export type InAppPersist = (messages: NotificationMessage[]) => Promise<void>;

export class InAppChannel implements NotificationChannel {
  readonly name = "IN_APP" as const;

  constructor(private readonly persist: InAppPersist) {}

  async send(msg: NotificationMessage): Promise<DeliveryResult> {
    return (await this.sendMany([msg]))[0] ?? { status: "FAILED", error: "Sin resultado" };
  }

  async sendMany(messages: NotificationMessage[]): Promise<DeliveryResult[]> {
    if (messages.length === 0) return [];
    try {
      await this.persist(messages);
      return messages.map(() => ({ status: "SENT" as const }));
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return messages.map(() => ({ status: "FAILED" as const, error }));
    }
  }
}
