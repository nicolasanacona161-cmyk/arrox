/**
 * @arrox/notifications — canales de notificación.
 *  - IN_APP: activo (la API persiste con Prisma a través de un callback).
 *  - WHATSAPP: preparado (Cloud API de Meta) pero apagado mientras WHATSAPP_ENABLED != "true".
 */
export * from "./types";
export * from "./in-app";
export * from "./whatsapp";

import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

/** Envía un mensaje por varios canales y devuelve el resultado de cada uno (nunca lanza). */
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

/** Parámetros de la plantilla de WhatsApp "nueva predicción" ({{1}} nombre, {{2}} titular). */
export function forecastTemplateParams(userName: string, headline: string): string[] {
  const firstName = userName.trim().split(/\s+/)[0] ?? userName;
  return [firstName, headline];
}
