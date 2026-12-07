import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

/**
 * Función que guarda notificaciones dentro de la página (la API la implementa con Prisma,
 * por ejemplo `prisma.notification.createMany`). Recibe un lote para poder insertar en bloque.
 */
export type InAppPersist = (messages: NotificationMessage[]) => Promise<void>;

/** Canal IN_APP: la campanita de la web. Es el único canal activo hoy. */
export class InAppChannel implements NotificationChannel {
  readonly name = "IN_APP" as const;

  constructor(private readonly persist: InAppPersist) {}

  async send(msg: NotificationMessage): Promise<DeliveryResult> {
    return (await this.sendMany([msg]))[0] ?? { status: "FAILED", error: "Sin resultado" };
  }

  /** Inserta muchas notificaciones en una sola operación (publicación de predicciones). */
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
