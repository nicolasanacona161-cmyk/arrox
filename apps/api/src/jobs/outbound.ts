/** 5. Cola de salida: envía OutboundMessage QUEUED (WhatsApp cuando se active). */
import { prisma } from "@arrox/database";
import { logger } from "../lib/logger";
import { whatsappChannel } from "../services/notify";
import type { JobResult } from "./billing";

const MAX_ATTEMPTS = 3;

export async function runOutboundQueueJob(): Promise<JobResult> {
  const queued = await prisma.outboundMessage.findMany({
    where: { status: "QUEUED" },
    orderBy: { createdAt: "asc" },
    take: 200,
    include: { user: { select: { whatsappOptIn: true, disabledAt: true } } },
  });
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const channel = whatsappChannel();
  for (const msg of queued) {
    if (msg.channel !== "WHATSAPP") continue; // EMAIL por cola aún no se usa
    // El usuario pudo retirar el opt-in después de encolar.
    if (!msg.user.whatsappOptIn || msg.user.disabledAt) {
      await prisma.outboundMessage.update({ where: { id: msg.id }, data: { status: "SKIPPED", error: "Sin opt-in" } });
      skipped++;
      continue;
    }
    const payload = (msg.payload ?? {}) as { bodyParams?: string[] };
    const result = await channel.send({
      userId: msg.userId,
      type: "FORECAST_PUBLISHED",
      title: "",
      body: "",
      to: msg.to,
      template: { name: msg.template, bodyParams: payload.bodyParams ?? [] },
    });
    const attempts = msg.attempts + 1;
    const status =
      result.status === "SENT" ? "SENT" : result.status === "SKIPPED" ? "SKIPPED" : attempts >= MAX_ATTEMPTS ? "FAILED" : "QUEUED";
    await prisma.outboundMessage.update({
      where: { id: msg.id },
      data: {
        status,
        attempts,
        providerId: result.providerId ?? null,
        error: result.error ?? null,
        sentAt: result.status === "SENT" ? new Date() : null,
      },
    });
    if (status === "SENT") sent++;
    else if (status === "SKIPPED") skipped++;
    else failed++;
  }
  if (queued.length > 0) logger.info({ sent, failed, skipped }, "cola de salida procesada");
  return { processed: queued.length, sent, failed, skipped };
}
