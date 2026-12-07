/**
 * Webhook de Wompi. Público, protegido por la firma del evento (checksum).
 * - Firma inválida ⇒ 401 y NO se guarda (así nadie puede "reservar" un checksum para bloquear el real).
 * - Firma válida ⇒ 200, idempotente por checksum (WebhookEvent), aunque ya se haya procesado.
 */
import express, { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@arrox/database";
import { env } from "../../config/env";
import { HttpError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { parseTransaction } from "../../integrations/wompi/client";
import { verifyEventChecksum, type WompiEvent } from "../../integrations/wompi/signature";
import { applyTransactionUpdate } from "../billing/service";

const eventSchema = z.object({
  event: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
  environment: z.string().optional(),
  signature: z.object({
    properties: z.array(z.string()).min(1),
    checksum: z.string().min(1),
  }),
  timestamp: z.coerce.number().int(),
  sent_at: z.string().optional(),
});

async function processEvent(event: WompiEvent): Promise<void> {
  if (event.event !== "transaction.updated") return; // otros eventos: solo se registran
  const raw = event.data.transaction;
  if (!raw || typeof raw !== "object") return;
  await applyTransactionUpdate(parseTransaction(raw as Record<string, unknown>));
}

export function webhooksRouter(): Router {
  const r = Router();

  // Cuerpo crudo → JSON aquí (límite propio), para no depender del parser global.
  r.post("/wompi", express.raw({ type: "*/*", limit: "100kb" }), async (req, res) => {
    let body: unknown;
    try {
      body = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "{}");
    } catch {
      throw new HttpError(400, "VALIDATION_ERROR", "El cuerpo no es un JSON válido");
    }
    const parsed = eventSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "VALIDATION_ERROR", "Evento inválido");
    const event = parsed.data as WompiEvent;

    const headerChecksum = req.get("x-event-checksum");
    const valid =
      verifyEventChecksum(event, env.WOMPI_EVENTS_SECRET ?? "") &&
      (!headerChecksum || headerChecksum.toLowerCase() === event.signature.checksum.toLowerCase());
    if (!valid) {
      logger.warn({ eventType: event.event }, "wompi: evento con firma inválida");
      throw new HttpError(401, "UNAUTHENTICATED", "Firma inválida");
    }

    const checksum = event.signature.checksum.toLowerCase();
    let record = await prisma.webhookEvent.findUnique({ where: { checksum } });
    if (record?.processedAt) {
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (!record) {
      try {
        record = await prisma.webhookEvent.create({
          data: {
            eventType: event.event,
            checksum,
            signatureValid: true,
            payload: body as Prisma.InputJsonValue,
          },
        });
      } catch (err) {
        // Llegó el mismo evento en paralelo: el otro proceso lo atiende.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          res.json({ ok: true, duplicate: true });
          return;
        }
        throw err;
      }
    }

    try {
      await processEvent(event);
      await prisma.webhookEvent.update({ where: { id: record.id }, data: { processedAt: new Date(), error: null } });
    } catch (err) {
      await prisma.webhookEvent
        .update({ where: { id: record.id }, data: { error: err instanceof Error ? err.message.slice(0, 500) : "error" } })
        .catch(() => undefined);
      throw err; // 500 ⇒ Wompi reintenta
    }
    res.json({ ok: true });
  });

  return r;
}
