import { prisma, Prisma } from "@arrox/database";
import {
  InAppChannel,
  WhatsAppCloudChannel,
  templateParams,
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

export async function notifyInApp(msg: NotificationMessage, db: Db = prisma): Promise<void> {
  const result = await inAppChannel(db).send(msg);
  if (result.status === "FAILED") {
    if (db !== prisma) throw new Error(result.error ?? "No se pudo crear la notificación");
    logger.error({ userId: msg.userId, error: result.error }, "no se pudo crear la notificación");
  }
}

type WhatsAppRecipient = { id: string; name: string; phone: string; whatsappOptIn: boolean };

export function enqueueForecastWhatsApp(users: WhatsAppRecipient[], headline: string) {
  return enqueueWhatsApp(
    users.map((user) => ({ user, text: headline })),
    whatsappConfigFromEnv().forecastTemplate,
  );
}

export function enqueuePriceAlertWhatsApp(messages: { user: WhatsAppRecipient; text: string }[]) {
  return enqueueWhatsApp(messages, whatsappConfigFromEnv().priceAlertTemplate);
}

/** Deja los mensajes en la cola de salida; el job de outbound los envía cuando WhatsApp esté activo. */
async function enqueueWhatsApp(
  messages: { user: WhatsAppRecipient; text: string }[],
  template: string,
): Promise<{ queued: number; skipped: number }> {
  const channelReason = whatsappChannel().skipReason();
  const data = messages.map(({ user: u, text }) => {
    const reason = channelReason ?? (u.whatsappOptIn ? null : "El usuario no aceptó recibir WhatsApp (sin opt-in)");
    return {
      userId: u.id,
      channel: "WHATSAPP" as const,
      to: u.phone,
      template,
      payload: { bodyParams: templateParams(u.name, text) } as Prisma.InputJsonValue,
      status: reason ? ("SKIPPED" as const) : ("QUEUED" as const),
      error: reason,
    };
  });
  if (data.length > 0) await prisma.outboundMessage.createMany({ data });
  const queued = data.filter((d) => d.status === "QUEUED").length;
  return { queued, skipped: data.length - queued };
}
