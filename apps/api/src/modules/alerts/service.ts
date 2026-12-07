import { prisma, Prisma } from "@arrox/database";
import {
  ACCESS_STATUSES,
  ALERT_MAX_PRICE_AGE_DAYS,
  formatCop,
  formatPct,
  pctChange,
  type PriceAlertDTO,
  type PriceAlertInput,
} from "@arrox/shared";
import { addIsoDays, formatDayEs, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";
import { notFound } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { toProductDTO } from "../../lib/mappers";
import { enqueuePriceAlertWhatsApp } from "../../services/notify";

export interface PriceMove {
  productId: string;
  date: string;
  from: number;
  to: number;
  pct: number;
}

/** Una subida siempre cuenta; una bajada solo si el tendero pidió que también le avisen. */
export function crossesThreshold(pct: number, thresholdPct: number, onDrop: boolean): boolean {
  return pct >= thresholdPct || (onDrop && pct <= -thresholdPct);
}

export async function listAlerts(userId: string): Promise<PriceAlertDTO[]> {
  const [products, alerts] = await Promise.all([
    prisma.product.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { prices: { orderBy: { date: "desc" }, take: 1, select: { priceCop: true } } },
    }),
    prisma.priceAlert.findMany({ where: { userId } }),
  ]);
  const byProduct = new Map(alerts.map((a) => [a.productId, a]));
  return products.map(({ prices, ...product }) => {
    const a = byProduct.get(product.id);
    return {
      product: toProductDTO(product),
      alert: a ? { active: a.active, thresholdPct: a.thresholdPct, onDrop: a.onDrop } : null,
      latestPrice: prices[0]?.priceCop ?? null,
    };
  });
}

export async function saveAlert(userId: string, productId: string, input: PriceAlertInput): Promise<void> {
  const product = await prisma.product.findFirst({ where: { id: productId, active: true }, select: { id: true } });
  if (!product) throw notFound("Producto no encontrado");
  await prisma.priceAlert.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId, ...input },
    update: input,
  });
}

/**
 * De los precios recién guardados, los que quedaron como último precio de su producto,
 * comparados con el precio anterior. Las cargas de históricos viejos no cuentan.
 */
export async function latestPriceMoves(entries: { productId: string; date: string }[]): Promise<PriceMove[]> {
  const oldest = addIsoDays(todayIsoDate(), -ALERT_MAX_PRICE_AGE_DAYS);
  const touched = new Map<string, Set<string>>();
  for (const e of entries) {
    if (e.date < oldest) continue;
    if (!touched.has(e.productId)) touched.set(e.productId, new Set());
    touched.get(e.productId)!.add(e.date);
  }
  const moves: PriceMove[] = [];
  for (const [productId, dates] of touched) {
    const [last, prev] = await prisma.priceEntry.findMany({
      where: { productId },
      orderBy: { date: "desc" },
      take: 2,
      select: { date: true, priceCop: true },
    });
    if (!last || !prev) continue;
    const date = toIsoDate(last.date);
    if (!dates.has(date)) continue;
    moves.push({
      productId,
      date,
      from: prev.priceCop,
      to: last.priceCop,
      pct: pctChange(prev.priceCop, last.priceCop),
    });
  }
  return moves;
}

const subscriberFilter = {
  active: true,
  user: { disabledAt: null, subscription: { status: { in: [...ACCESS_STATUSES] } } },
} satisfies Prisma.PriceAlertWhereInput;

const alertInclude = {
  product: { select: { name: true } },
  user: { select: { id: true, name: true, phone: true, whatsappOptIn: true } },
} satisfies Prisma.PriceAlertInclude;

type AlertRow = Prisma.PriceAlertGetPayload<{ include: typeof alertInclude }>;

interface Hit {
  alert: AlertRow;
  line: string;
  rise: boolean;
}

function groupByUser(hits: Hit[]): Map<string, Hit[]> {
  const out = new Map<string, Hit[]>();
  for (const h of hits) {
    const list = out.get(h.alert.userId) ?? [];
    list.push(h);
    out.set(h.alert.userId, list);
  }
  return out;
}

async function deliver(
  groups: Map<string, Hit[]>,
  build: (hits: Hit[]) => { title: string; body: string; link: string },
): Promise<number> {
  if (groups.size === 0) return 0;
  const messages = [...groups.values()].map((hits) => ({ user: hits[0]!.alert.user, ...build(hits) }));
  await prisma.notification.createMany({
    data: messages.map((m) => ({
      userId: m.user.id,
      type: "PRICE_ALERT" as const,
      title: m.title,
      body: m.body,
      link: m.link,
    })),
  });
  try {
    await enqueuePriceAlertWhatsApp(messages.map((m) => ({ user: m.user, text: m.body })));
  } catch (err) {
    logger.error({ err }, "no se pudo encolar la alarma por WhatsApp");
  }
  return messages.length;
}

/** Avisa a los tenderos cuyo producto vigilado se movió más que su umbral. Devuelve a cuántos avisó. */
export async function sendPriceAlerts(moves: PriceMove[]): Promise<number> {
  if (moves.length === 0) return 0;
  const byProduct = new Map(moves.map((m) => [m.productId, m]));
  const alerts = await prisma.priceAlert.findMany({
    where: { ...subscriberFilter, productId: { in: [...byProduct.keys()] } },
    include: alertInclude,
  });

  const hits: Hit[] = [];
  for (const alert of alerts) {
    const move = byProduct.get(alert.productId)!;
    if (!crossesThreshold(move.pct, alert.thresholdPct, alert.onDrop)) continue;
    const date = parseIsoDate(move.date);
    // Reclamar la alarma de forma atómica: si dos cargas corren a la vez, solo una avisa.
    const claimed = await prisma.priceAlert.updateMany({
      where: { id: alert.id, OR: [{ lastPriceDate: null }, { lastPriceDate: { lt: date } }] },
      data: { lastPriceDate: date },
    });
    if (claimed.count === 0) continue;
    hits.push({
      alert,
      rise: move.pct > 0,
      line: `${alert.product.name}: pasó de ${formatCop(move.from)} a ${formatCop(move.to)} (${formatPct(move.pct)}).`,
    });
  }

  return deliver(groupByUser(hits), (list) => {
    const [first] = list;
    const title =
      list.length > 1
        ? "Alarma: se movió el precio del arroz"
        : first!.rise
          ? `Alarma: subió el precio de ${first!.alert.product.name}`
          : `Bajó el precio de ${first!.alert.product.name}`;
    return { title, body: list.map((h) => h.line).join(" "), link: "/panel/historial" };
  });
}

/** Avisa con anticipación cuando una predicción publicada supera el umbral de la alarma. */
export async function sendForecastAlerts(forecastId: string): Promise<number> {
  const items = await prisma.forecastItem.findMany({
    where: { forecastId },
    select: { productId: true, currentPrice: true, predictedPrice: true, changePct: true, expectedDate: true },
  });
  if (items.length === 0) return 0;
  const byProduct = new Map(items.map((i) => [i.productId, i]));
  const alerts = await prisma.priceAlert.findMany({
    where: { ...subscriberFilter, productId: { in: [...byProduct.keys()] } },
    include: alertInclude,
  });

  const hits: Hit[] = [];
  for (const alert of alerts) {
    const item = byProduct.get(alert.productId)!;
    if (!crossesThreshold(item.changePct, alert.thresholdPct, alert.onDrop)) continue;
    const claimed = await prisma.priceAlert.updateMany({
      where: { id: alert.id, OR: [{ lastForecastId: null }, { lastForecastId: { not: forecastId } }] },
      data: { lastForecastId: forecastId },
    });
    if (claimed.count === 0) continue;
    const rise = item.changePct > 0;
    const when = item.expectedDate ? ` hacia el ${formatDayEs(toIsoDate(item.expectedDate))}` : "";
    hits.push({
      alert,
      rise,
      line: `${alert.product.name}: ${rise ? "subiría" : "bajaría"} de ${formatCop(item.currentPrice)} a ${formatCop(item.predictedPrice)} (${formatPct(item.changePct)})${when}.`,
    });
  }

  return deliver(groupByUser(hits), (list) => {
    const anyRise = list.some((h) => h.rise);
    const title =
      list.length > 1
        ? anyRise
          ? "Alarma: se espera alza del arroz"
          : "Se espera que baje el arroz"
        : list[0]!.rise
          ? `Alarma: se espera que suba el precio de ${list[0]!.alert.product.name}`
          : `Se espera que baje el precio de ${list[0]!.alert.product.name}`;
    const advice = anyRise ? " Si puedes, compra antes de la subida." : " Puede convenir esperar para comprar.";
    return { title, body: list.map((h) => h.line).join(" ") + advice, link: `/panel/predicciones/${forecastId}` };
  });
}
