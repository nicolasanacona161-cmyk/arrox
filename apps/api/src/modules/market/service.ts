import { prisma, type Product } from "@arrox/database";
import { KG, pctChange, type CurrentPriceDTO, type ForecastDTO, type MarketSummaryDTO, type PricePointDTO } from "@arrox/shared";
import { addDays, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";
import { forecastInclude, toForecastDTO, toProductDTO } from "../../lib/mappers";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Precio de referencia ~N días antes de `latest` (acepta el dato más cercano dentro de una ventana). */
async function priceDaysBefore(productId: string, latest: Date, days: number): Promise<number | null> {
  const target = addDays(latest, -days);
  const entry = await prisma.priceEntry.findFirst({
    where: { productId, date: { lte: target, gte: addDays(target, -Math.max(7, Math.round(days / 2))) } },
    orderBy: { date: "desc" },
    select: { priceCop: true },
  });
  return entry?.priceCop ?? null;
}

export async function currentPrice(product: Product): Promise<CurrentPriceDTO> {
  const latest = await prisma.priceEntry.findFirst({
    where: { productId: product.id },
    orderBy: { date: "desc" },
  });
  if (!latest) {
    return { product: toProductDTO(product), latest: null, change7dPct: null, change30dPct: null, perKg: null, perArroba: null, perLibra: null };
  }
  const [p7, p30] = await Promise.all([
    priceDaysBefore(product.id, latest.date, 7),
    priceDaysBefore(product.id, latest.date, 30),
  ]);
  const perKg = latest.priceCop / KG[product.unit];
  return {
    product: toProductDTO(product),
    latest: { date: toIsoDate(latest.date), priceCop: latest.priceCop },
    change7dPct: p7 ? round1(pctChange(p7, latest.priceCop)) : null,
    change30dPct: p30 ? round1(pctChange(p30, latest.priceCop)) : null,
    perKg: Math.round(perKg),
    perArroba: Math.round(perKg * KG.ARROBA),
    perLibra: Math.round(perKg * KG.LIBRA),
  };
}

export async function latestPublishedForecast(): Promise<ForecastDTO | null> {
  const f = await prisma.forecast.findFirst({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    include: forecastInclude,
  });
  return f ? toForecastDTO(f) : null;
}

export async function marketSummary(): Promise<MarketSummaryDTO> {
  const products = await prisma.product.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const [prices, forecast] = await Promise.all([Promise.all(products.map(currentPrice)), latestPublishedForecast()]);
  const dates = prices.map((p) => p.latest?.date).filter((d): d is string => Boolean(d)).sort();
  return { asOf: dates.at(-1) ?? null, prices, forecast };
}

export async function priceHistory(productId: string, from?: string, to?: string): Promise<PricePointDTO[]> {
  const toDate = to ?? todayIsoDate();
  const fromDate = from ?? toIsoDate(addDays(parseIsoDate(toDate), -365));
  const entries = await prisma.priceEntry.findMany({
    where: { productId, date: { gte: parseIsoDate(fromDate), lte: parseIsoDate(toDate) } },
    orderBy: { date: "asc" },
    select: { date: true, priceCop: true },
  });
  return entries.map((e) => ({ date: toIsoDate(e.date), priceCop: e.priceCop }));
}
