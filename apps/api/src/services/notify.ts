/**
 * Puente entre la API y @arrox/notifications.
 *  - IN_APP: se persiste en la tabla Notification (con Prisma, opcionalmente dentro de una transacción).
 *  - WHATSAPP: se encola en OutboundMessage. Con el canal apagado o sin opt-in queda SKIPPED.
 */
import { prisma, Prisma } from "@arrox/database";
import {
  InAppChannel,
  WhatsAppCloudChannel,
  forecastTemplateParams,
  whatsappConfigFromEnv,
  type NotificationMessage,
} from "@arrox/notifications";
import { logger } from "../lib/logger";

type Db = Prisma.TransactionClient | typeof prisma;

export function inAppChannel(db: Db = prisma): InAppChannel {
  return new InAppChannel(async (messages) => {
    await db.notification.createMany({
      data: messages.map((m) => ({
        userId: m.userId,
        type: m.type,
        title: m.title,
        body: m.body,
        link: m.link ?? null,
      })),
    });
  });
}

let whatsapp: WhatsAppCloudChannel | null = null;
export function whatsappChannel(): WhatsAppCloudChannel {
  if (!whatsapp) whatsapp = new WhatsAppCloudChannel(whatsappConfigFromEnv());
  return whatsapp;
}

/** Notificación dentro de la página para un usuario (no lanza: se registra si falla). */
export async function notifyInApp(msg: NotificationMessage, db: Db = prisma): Promise<void> {
  const result = await inAppChannel(db).send(msg);
  if (result.status === "FAILED") {
    if (db !== prisma) throw new Error(result.error ?? "No se pudo crear la notificación");
    logger.error({ userId: msg.userId, error: result.error }, "no se pudo crear la notificación");
  }
}

/**
 * Encola el aviso de WhatsApp de una predicción publicada para cada usuario.
 * Estado inicial: QUEUED solo si el canal está encendido y el usuario dio opt-in; si no, SKIPPED.
 */
export async function enqueueForecastWhatsApp(
  users: { id: string; name: string; phone: string; whatsappOptIn: boolean }[],
  headline: string,
): Promise<{ queued: number; skipped: number }> {
  const channel = whatsappChannel();
  const channelReason = channel.skipReason();
  const template = whatsappConfigFromEnv().forecastTemplate;
  const data = users.map((u) => {
    const reason = channelReason ?? (u.whatsappOptIn ? null : "El usuario no aceptó recibir WhatsApp (sin opt-in)");
    return {
      userId: u.id,
      channel: "WHATSAPP" as const,
      to: u.phone,
      template,
      payload: { bodyParams: forecastTemplateParams(u.name, headline) } as Prisma.InputJsonValue,
      status: reason ? ("SKIPPED" as const) : ("QUEUED" as const),
      error: reason,
    };
  });
  if (data.length > 0) await prisma.outboundMessage.createMany({ data });
  const queued = data.filter((d) => d.status === "QUEUED").length;
  return { queued, skipped: data.length - queued };
}
