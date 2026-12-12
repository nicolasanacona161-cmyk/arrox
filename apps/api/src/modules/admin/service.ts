import type { Request } from "express";
import { prisma, Prisma } from "@arrox/database";
import {
  PLAN,
  SUBSCRIPTION_STATUSES,
  type AdminStatsDTO,
  type AdminUpdateSubscriptionInput,
  type AdminUserDTO,
  type BulkPricesInput,
  type PriceEntryDTO,
  type ProductDTO,
  type SubscriptionStatus,
} from "@arrox/shared";
import { audit } from "../../lib/audit";
import { addDays, DAY_MS, maxDate, mondayOf, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";
import { badRequest } from "../../lib/errors";
import { toPriceEntryDTO, toProductDTO, toSubscriptionDTO, toUserDTO } from "../../lib/mappers";
import { logger } from "../../lib/logger";
import { notifyInApp } from "../../services/notify";
import { latestPriceMoves, sendPriceAlerts } from "../alerts/service";
import { ensurePlan } from "../billing/service";

export async function adminStats(): Promise<AdminStatsDTO> {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const [total, tenderos, newLast30d, grouped, revenue, lastPrice, lastPublished, pending] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "TENDERO" } }),
    prisma.user.count({ where: { createdAt: { gte: since } } }),
    prisma.subscription.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.payment.aggregate({
      where: { status: "APPROVED", createdAt: { gte: since } },
      _sum: { amountInCents: true },
    }),
    prisma.priceEntry.findFirst({ orderBy: { date: "desc" }, select: { date: true } }),
    prisma.forecast.findFirst({
      where: { publishedAt: { not: null } },
      orderBy: { publishedAt: "desc" },
      select: { publishedAt: true },
    }),
    prisma.forecast.count({ where: { status: { in: ["DRAFT", "APPROVED"] } } }),
  ]);
  const subscriptions = Object.fromEntries(SUBSCRIPTION_STATUSES.map((s) => [s, 0])) as Record<
    SubscriptionStatus,
    number
  >;
  for (const g of grouped) subscriptions[g.status] = g._count._all;
  const activeSubs = await prisma.subscription.aggregate({ where: { status: "ACTIVE" }, _sum: { priceCop: true } });
  return {
    users: { total, tenderos, newLast30d },
    subscriptions,
    mrrCop: activeSubs._sum.priceCop ?? 0,
    revenueLast30dCop: Math.round((revenue._sum.amountInCents ?? 0) / 100),
    lastPriceDate: lastPrice ? toIsoDate(lastPrice.date) : null,
    lastPublishedForecastAt: lastPublished?.publishedAt?.toISOString() ?? null,
    pendingForecasts: pending,
  };
}

export async function bulkUpsertPrices(
  req: Request,
  input: BulkPricesInput,
): Promise<{ created: number; updated: number; alertsSent: number }> {
  // Una misma (producto, fecha) repetida en el lote: gana la última.
  const unique = new Map<string, BulkPricesInput["entries"][number]>();
  for (const e of input.entries) unique.set(`${e.productId}|${e.date}`, e);
  const entries = [...unique.values()];

  const productIds = [...new Set(entries.map((e) => e.productId))];
  const found = await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true } });
  const missing = productIds.filter((id) => !found.some((p) => p.id === id));
  if (missing.length > 0) throw badRequest("Hay productos que no existen", { productIds: missing });

  const today = todayIsoDate();
  const future = entries.filter((e) => e.date > today);
  if (future.length > 0)
    throw badRequest("No se pueden cargar precios con fecha futura", { dates: future.map((e) => e.date) });

  const actorId = req.auth?.user.id ?? null;
  const result = await prisma.$transaction(
    async (tx) => {
      const existing = await tx.priceEntry.findMany({
        where: { OR: entries.map((e) => ({ productId: e.productId, date: parseIsoDate(e.date) })) },
        select: { productId: true, date: true, priceCop: true },
      });
      const existingKeys = new Map(existing.map((e) => [`${e.productId}|${toIsoDate(e.date)}`, e.priceCop]));
      let created = 0;
      let updated = 0;
      const changes: { productId: string; date: string; from: number | null; to: number }[] = [];
      for (const e of entries) {
        const key = `${e.productId}|${e.date}`;
        const before = existingKeys.get(key);
        await tx.priceEntry.upsert({
          where: { productId_date: { productId: e.productId, date: parseIsoDate(e.date) } },
          create: {
            productId: e.productId,
            date: parseIsoDate(e.date),
            priceCop: e.priceCop,
            source: e.source ?? null,
            notes: e.notes ?? null,
            createdById: actorId,
          },
          update: {
            priceCop: e.priceCop,
            ...(e.source !== undefined ? { source: e.source } : {}),
            ...(e.notes !== undefined ? { notes: e.notes } : {}),
          },
        });
        if (before === undefined) created++;
        else updated++;
        if (before !== e.priceCop)
          changes.push({ productId: e.productId, date: e.date, from: before ?? null, to: e.priceCop });
      }
      await audit(
        req,
        "PRICE_BULK_UPSERT",
        "PriceEntry",
        null,
        { created, updated, changes: changes.slice(0, 500) },
        tx,
      );
      return { created, updated };
    },
    { timeout: 60_000 },
  );

  // Las alarmas no deben tumbar la carga: los precios ya quedaron guardados.
  let alertsSent = 0;
  try {
    alertsSent = await sendPriceAlerts(await latestPriceMoves(entries));
  } catch (err) {
    logger.error({ err }, "no se pudieron enviar las alarmas de precio");
  }
  return { ...result, alertsSent };
}

export async function priceGrid(weeks: number): Promise<{
  dates: string[];
  products: ProductDTO[];
  cells: Record<string, Record<string, PriceEntryDTO>>;
}> {
  const thisMonday = mondayOf(parseIsoDate(todayIsoDate()));
  const from = addDays(thisMonday, -7 * (weeks - 1));
  const [products, entries] = await Promise.all([
    prisma.product.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.priceEntry.findMany({ where: { date: { gte: from } }, orderBy: { date: "asc" } }),
  ]);
  const dates = new Set<string>();
  for (let i = 0; i < weeks; i++) dates.add(toIsoDate(addDays(from, 7 * i)));
  const cells: Record<string, Record<string, PriceEntryDTO>> = {};
  for (const p of products) cells[p.id] = {};
  for (const e of entries) {
    const row = cells[e.productId];
    if (!row) continue;
    const dto = toPriceEntryDTO(e);
    row[dto.date] = dto;
    dates.add(dto.date);
  }
  return { dates: [...dates].sort(), products: products.map(toProductDTO), cells };
}

const userInclude = { subscription: { include: { paymentSource: true } } } as const;
type UserWithSub = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export function toAdminUserDTO(u: UserWithSub): AdminUserDTO {
  return {
    ...toUserDTO(u),
    subscription: u.subscription ? toSubscriptionDTO(u.subscription) : null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  };
}

export async function listUsers(page: number, pageSize: number, q?: string) {
  const where: Prisma.UserWhereInput = q
    ? {
        OR: [
          { email: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { businessName: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
          { city: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};
  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: userInclude,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { items: items.map(toAdminUserDTO), page, pageSize, total };
}

export async function adminUpdateSubscription(
  req: Request,
  userId: string,
  input: AdminUpdateSubscriptionInput,
): Promise<AdminUserDTO> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user) throw badRequest("Usuario no encontrado");
  if (input.action === "EXTEND_DAYS" && !input.days) throw badRequest("Indica cuántos días extender (days)");

  await ensurePlan();
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const sub =
      user.subscription ??
      (await tx.subscription.create({
        data: { userId, planCode: PLAN.code, status: "EXPIRED", priceCop: PLAN.priceCop },
      }));
    let data: Prisma.SubscriptionUpdateInput;
    let message: string;
    switch (input.action) {
      case "EXTEND_DAYS": {
        const days = input.days!;
        if (sub.status === "TRIALING") {
          data = { trialEndsAt: addDays(maxDate(now, sub.trialEndsAt), days) };
          message = `Te regalamos ${days} días más de prueba.`;
        } else {
          const start = sub.status === "ACTIVE" || sub.status === "PAST_DUE" ? maxDate(now, sub.currentPeriodEnd) : now;
          data = {
            status: "ACTIVE",
            currentPeriodStart: sub.status === "ACTIVE" && sub.currentPeriodStart ? sub.currentPeriodStart : now,
            currentPeriodEnd: addDays(start, days),
            failedAttempts: 0,
            nextRetryAt: null,
          };
          message = `Extendimos tu plan ${days} días.`;
        }
        break;
      }
      case "ACTIVATE_MANUAL": {
        const days = input.days ?? PLAN.periodDays;
        const start = maxDate(now, sub.status === "ACTIVE" ? sub.currentPeriodEnd : null);
        data = {
          status: "ACTIVE",
          currentPeriodStart: start,
          currentPeriodEnd: addDays(start, days),
          failedAttempts: 0,
          nextRetryAt: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
        };
        message = `Activamos tu plan por ${days} días. ¡Gracias por tu pago!`;
        break;
      }
      case "CANCEL":
        data = { status: "CANCELED", canceledAt: now, cancelAtPeriodEnd: false, nextRetryAt: null };
        message = "Tu suscripción fue cancelada.";
        break;
      case "EXPIRE":
        data = { status: "EXPIRED", nextRetryAt: null };
        message = "Tu suscripción terminó.";
        break;
    }
    await tx.subscription.update({ where: { id: sub.id }, data });
    await notifyInApp(
      { userId, type: "BILLING", title: "Tu suscripción cambió", body: message, link: "/panel/suscripcion" },
      tx,
    );
    await audit(
      req,
      `SUBSCRIPTION_${input.action}`,
      "Subscription",
      sub.id,
      { userId, days: input.days ?? null, note: input.note ?? null, previousStatus: sub.status },
      tx,
    );
  });
  const updated = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: userInclude });
  return toAdminUserDTO(updated);
}
