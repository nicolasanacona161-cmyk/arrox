import { prisma } from "@arrox/database";
import { PLAN } from "@arrox/shared";
import { addDays, DAY_MS } from "../lib/dates";
import { logger } from "../lib/logger";
import { getWompi } from "../integrations/wompi/client";
import { chargeSubscription, refreshPendingPayment } from "../modules/billing/service";
import { notifyInApp } from "../services/notify";

export interface JobResult {
  processed: number;
  [key: string]: number;
}

export async function runTrialEndJob(now = new Date()): Promise<JobResult> {
  const subs = await prisma.subscription.findMany({
    where: { status: "TRIALING", trialEndsAt: { lte: now } },
    include: { paymentSource: true },
  });
  let charged = 0;
  let expired = 0;
  let canceled = 0;
  for (const sub of subs) {
    try {
      if (sub.cancelAtPeriodEnd) {
        await prisma.subscription.update({ where: { id: sub.id }, data: { status: "CANCELED", canceledAt: now } });
        canceled++;
        continue;
      }
      if (sub.paymentSource && sub.paymentSource.status === "AVAILABLE") {
        await chargeSubscription(sub.id, sub.trialEndsAt ?? now);
        charged++;
        continue;
      }
      const res = await prisma.subscription.updateMany({
        where: { id: sub.id, status: "TRIALING" },
        data: { status: "EXPIRED" },
      });
      if (res.count > 0) {
        expired++;
        await notifyInApp({
          userId: sub.userId,
          type: "BILLING",
          title: "Tu prueba gratis terminó",
          body: `Activa el ${PLAN.name} por $12.000 al mes para seguir viendo el precio del arroz y las predicciones.`,
          link: "/panel/suscripcion",
        });
      }
    } catch (err) {
      logger.error({ err, subscriptionId: sub.id }, "job fin de prueba: error");
    }
  }
  return { processed: subs.length, charged, expired, canceled };
}

export async function runRenewalJob(now = new Date()): Promise<JobResult> {
  const subs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", currentPeriodEnd: { lte: now } },
    include: { paymentSource: true },
  });
  let charged = 0;
  let canceled = 0;
  let pastDue = 0;
  for (const sub of subs) {
    try {
      if (sub.cancelAtPeriodEnd) {
        await prisma.subscription.update({ where: { id: sub.id }, data: { status: "CANCELED", canceledAt: now } });
        await notifyInApp({
          userId: sub.userId,
          type: "BILLING",
          title: "Tu suscripción terminó",
          body: "Cancelaste la renovación automática. Puedes volver cuando quieras desde Mi suscripción.",
          link: "/panel/suscripcion",
        });
        canceled++;
        continue;
      }
      if (sub.paymentSource && sub.paymentSource.status === "AVAILABLE") {
        await chargeSubscription(sub.id, sub.currentPeriodEnd ?? now);
        charged++;
        continue;
      }
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { status: "PAST_DUE", nextRetryAt: null },
      });
      await notifyInApp({
        userId: sub.userId,
        type: "BILLING",
        title: "Renueva tu plan",
        body: `Tu periodo terminó. Tienes ${PLAN.graceDays} días para pagar con PSE, Nequi o tarjeta antes de perder el acceso.`,
        link: "/panel/suscripcion",
      });
      pastDue++;
    } catch (err) {
      logger.error({ err, subscriptionId: sub.id }, "job renovación: error");
    }
  }
  return { processed: subs.length, charged, canceled, pastDue };
}

export async function runRetryJob(now = new Date()): Promise<JobResult> {
  const subs = await prisma.subscription.findMany({
    where: { status: "PAST_DUE" },
    include: { paymentSource: true },
  });
  let retried = 0;
  let expired = 0;
  for (const sub of subs) {
    try {
      const periodKey = sub.currentPeriodEnd ?? sub.trialEndsAt ?? sub.updatedAt;
      if (addDays(periodKey, PLAN.graceDays) <= now) {
        const hasPending = await prisma.payment.count({ where: { subscriptionId: sub.id, status: "PENDING" } });
        if (hasPending > 0) continue;
        await prisma.subscription.update({ where: { id: sub.id }, data: { status: "EXPIRED", nextRetryAt: null } });
        await notifyInApp({
          userId: sub.userId,
          type: "BILLING",
          title: "Tu suscripción venció",
          body: "No pudimos cobrar tu plan. Paga desde Mi suscripción para recuperar el acceso.",
          link: "/panel/suscripcion",
        });
        expired++;
        continue;
      }
      if (sub.nextRetryAt && sub.nextRetryAt <= now && sub.paymentSource?.status === "AVAILABLE") {
        await prisma.subscription.update({ where: { id: sub.id }, data: { nextRetryAt: null } });
        await chargeSubscription(sub.id, periodKey);
        retried++;
      }
    } catch (err) {
      logger.error({ err, subscriptionId: sub.id }, "job reintentos: error");
    }
  }
  return { processed: subs.length, retried, expired };
}

export async function runReconcileJob(now = new Date()): Promise<JobResult> {
  if (getWompi().mode === "mock") return { processed: 0 };
  const pending = await prisma.payment.findMany({
    where: { status: "PENDING", createdAt: { lte: new Date(now.getTime() - 15 * 60_000) } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  let updated = 0;
  let abandoned = 0;
  for (const p of pending) {
    const after = await refreshPendingPayment(p);
    if (after.status !== "PENDING") {
      updated++;
    } else if (!after.wompiTransactionId && now.getTime() - p.createdAt.getTime() > 2 * DAY_MS) {
      await prisma.payment.update({
        where: { id: p.id },
        data: { status: "VOIDED", statusMessage: "Pago abandonado (sin transacción en Wompi)" },
      });
      abandoned++;
    }
  }
  return { processed: pending.length, updated, abandoned };
}
