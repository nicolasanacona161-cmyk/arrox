import type { Request } from "express";
import { prisma, Prisma, type Product, type ForecastItem } from "@arrox/database";
import { forecastProduct, InsufficientDataError, type Observation, type ProductForecast } from "@arrox/prediction";
import {
  pctChange,
  TREND_THRESHOLD_PCT,
  type EditForecastInput,
  type ForecastDTO,
  type GenerateForecastInput,
  type Trend,
} from "@arrox/shared";
import { ACCESS_STATUSES } from "@arrox/shared";
import { audit } from "../../lib/audit";
import { formatDayEs, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { DIAGNOSTIC_PREFIX, forecastInclude, toForecastDTO } from "../../lib/mappers";
import { enqueueForecastWhatsApp, inAppChannel } from "../../services/notify";
import { sendForecastAlerts } from "../alerts/service";
import { plantingEstimates } from "../planting/service";

const UNIT_NOUN: Record<Product["unit"], string> = {
  BULTO_50KG: "El bulto de",
  ARROBA: "La arroba de",
  LIBRA: "La libra de",
  KILO: "El kilo de",
  TONELADA: "La tonelada de",
  CARGA: "La carga de",
};

function pctEs(value: number): string {
  return `${Math.abs(value).toFixed(1).replace(".", ",")} %`;
}

export function trendFor(changePct: number, threshold = TREND_THRESHOLD_PCT): Trend {
  if (changePct >= threshold) return "UP";
  if (changePct <= -threshold) return "DOWN";
  return "STABLE";
}

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function buildHeadline(
  product: Pick<Product, "name" | "unit">,
  item: { trend: Trend; changePct: number; expectedDate: string | null; lastDate: string | null },
  horizonWeeks: number,
): string {
  const subject = `${UNIT_NOUN[product.unit]} ${lowerFirst(product.name)}`;
  const when = item.expectedDate ?? item.lastDate;
  if (item.trend === "STABLE") {
    return `${subject} se mantendría estable en las próximas ${horizonWeeks} semanas`;
  }
  const verb = item.trend === "UP" ? "subiría" : "bajaría";
  return `${subject} ${verb} ${pctEs(item.changePct)}${when ? ` hacia el ${formatDayEs(when)}` : ""}`;
}

function diagnosticsLine(d: ProductForecast["diagnostics"]): string {
  const parts = [
    `observaciones: ${d.observations}`,
    `semanas de historial: ${d.weeksOfHistory}`,
    `error del backtest (MAPE): ${d.backtestMape === null ? "n/d" : `${(d.backtestMape * 100).toFixed(2).replace(".", ",")} %`}`,
    `si dijera "no cambia": ${d.naiveMape === null ? "n/d" : `${(d.naiveMape * 100).toFixed(2).replace(".", ",")} %`}`,
    `pruebas de dirección: ${d.directionTests}`,
    `rezago paddy: ${d.paddyLagWeeks === null ? "n/d" : `${d.paddyLagWeeks} semanas`}`,
    `efecto siembra: ${d.plantingBeta === null ? "no se usa" : d.plantingBeta.toFixed(2).replace(".", ",")}`,
  ];
  return `${DIAGNOSTIC_PREFIX}${parts.join(" · ")}`;
}

async function loadSeries(productId: string): Promise<Observation[]> {
  const rows = await prisma.priceEntry.findMany({
    where: { productId },
    orderBy: { date: "asc" },
    select: { date: true, priceCop: true },
  });
  return rows.map((r) => ({ date: toIsoDate(r.date), priceCop: r.priceCop }));
}

async function loadForecast(id: string) {
  const f = await prisma.forecast.findUnique({ where: { id }, include: forecastInclude });
  if (!f) throw notFound("Predicción no encontrada");
  return f;
}

export async function getAdminForecast(id: string): Promise<ForecastDTO> {
  return toForecastDTO(await loadForecast(id), { admin: true });
}

export async function generateForecast(req: Request, input: GenerateForecastInput): Promise<ForecastDTO> {
  const actorId = req.auth?.user.id ?? null;
  const filter = input.productIds && input.productIds.length > 0 ? { id: { in: input.productIds } } : {};
  const products = await prisma.product.findMany({
    where: { active: true, ...filter },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  if (products.length === 0) throw badRequest("No hay productos activos para predecir");

  const paddy = await prisma.product.findFirst({
    where: { category: "PADDY" },
    orderBy: [{ active: "desc" }, { sortOrder: "asc" }],
  });
  const paddySeries = paddy ? await loadSeries(paddy.id) : [];
  const planting = await plantingEstimates();

  const results: { product: Product; fc: ProductForecast; lastDate: string }[] = [];
  const skipped: { product: Product; weeks: number | null; reason: string }[] = [];

  for (const product of products) {
    const series = await loadSeries(product.id);
    const isPaddy = product.category === "PADDY";
    try {
      const fc = forecastProduct(series, {
        horizonWeeks: input.horizonWeeks,
        thresholdPct: TREND_THRESHOLD_PCT,
        // Proyecta desde hoy aunque el último dato oficial sea de hace semanas (el DANE publica mensual y con rezago).
        asOf: todayIsoDate(),
        ...(!isPaddy && paddySeries.length > 0 ? { leadingIndicator: paddySeries } : {}),
        ...(planting.length > 0 ? { planting } : {}),
      });
      results.push({ product, fc, lastDate: series.at(-1)?.date ?? "" });
    } catch (err) {
      if (err instanceof InsufficientDataError) {
        skipped.push({ product, weeks: err.weeks, reason: `historial insuficiente (${err.weeks} semanas, mínimo 8)` });
      } else {
        logger.error({ err, productId: product.id }, "el motor de predicción falló para un producto");
        skipped.push({ product, weeks: null, reason: "error del motor de predicción" });
      }
    }
  }
  if (results.length === 0) {
    throw conflict("Ningún producto tiene historial suficiente para predecir (mínimo 8 semanas de precios)", {
      skipped: skipped.map((s) => ({ productId: s.product.id, name: s.product.name, reason: s.reason })),
    });
  }

  const dataUntil =
    results
      .map((r) => r.lastDate)
      .sort()
      .at(-1) ?? toIsoDate(new Date());
  const lead = results.find((r) => r.product.isReference) ?? results[0]!;
  const headline = buildHeadline(
    lead.product,
    {
      trend: lead.fc.trend,
      changePct: lead.fc.changePct,
      expectedDate: lead.fc.expectedDate,
      lastDate: lead.fc.series.at(-1)?.date ?? null,
    },
    input.horizonWeeks,
  );

  const summaryLines = [
    `Predicción a ${input.horizonWeeks} semanas con precios cargados hasta el ${formatDayEs(dataUntil, true)}.`,
    ...results.map(({ product, fc }) => summaryLine(product.name, fc.trend, fc.changePct, fc.expectedDate)),
    ...(skipped.length > 0
      ? [`Productos omitidos: ${skipped.map((s) => `${s.product.name} (${s.reason})`).join("; ")}.`]
      : []),
  ];

  const forecast = await prisma.$transaction(async (tx) => {
    const f = await tx.forecast.create({
      data: {
        status: "DRAFT",
        headline: headline.slice(0, 160),
        summary: summaryLines.join("\n").slice(0, 4000),
        horizonWeeks: input.horizonWeeks,
        dataUntil: parseIsoDate(dataUntil),
        createdById: actorId,
        items: {
          create: results.map(({ product, fc }) => ({
            productId: product.id,
            currentPrice: Math.round(fc.currentPrice),
            predictedPrice: Math.round(fc.predictedPrice),
            modelPrice: Math.round(fc.predictedPrice),
            peakPrice: Math.round(fc.peakPrice),
            peakDate: fc.peakDate ? parseIsoDate(fc.peakDate) : null,
            changePct: fc.changePct,
            trend: fc.trend,
            expectedDate: fc.expectedDate ? parseIsoDate(fc.expectedDate) : null,
            confidence: fc.confidence,
            lowerBound: Math.round(fc.lowerBound),
            upperBound: Math.round(fc.upperBound),
            series: fc.series as unknown as Prisma.InputJsonValue,
            method: fc.method,
            explanation: [...fc.explanation, diagnosticsLine(fc.diagnostics)],
          })),
        },
      },
    });
    await audit(
      req,
      "FORECAST_GENERATE",
      "Forecast",
      f.id,
      {
        horizonWeeks: input.horizonWeeks,
        products: results.length,
        skipped: skipped.map((s) => ({ productId: s.product.id, reason: s.reason })),
      },
      tx,
    );
    return f;
  });
  return getAdminForecast(forecast.id);
}

function summaryLine(name: string, trend: Trend, changePct: number, expectedDate: string | null): string {
  const dir =
    trend === "UP"
      ? `subiría ${pctEs(changePct)}`
      : trend === "DOWN"
        ? `bajaría ${pctEs(changePct)}`
        : "se mantendría estable";
  return `• ${name}: ${dir}${expectedDate && trend !== "STABLE" ? ` (hacia el ${formatDayEs(expectedDate)})` : ""}.`;
}

export async function editForecast(req: Request, id: string, input: EditForecastInput): Promise<ForecastDTO> {
  const f = await loadForecast(id);
  if (f.status !== "DRAFT") throw conflict("Solo se puede editar una predicción en borrador");
  const itemsById = new Map<string, ForecastItem>(f.items.map((i) => [i.id, i]));
  for (const it of input.items ?? []) {
    if (!itemsById.has(it.id)) throw badRequest(`El ítem ${it.id} no pertenece a esta predicción`);
  }

  const changes: Record<string, unknown>[] = [];
  await prisma.$transaction(async (tx) => {
    // Bloqueo optimista: solo se edita si sigue en DRAFT.
    const touched = await tx.forecast.updateMany({
      where: { id, status: "DRAFT" },
      data: {
        ...(input.headline !== undefined ? { headline: input.headline } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
      },
    });
    if (touched.count === 0) throw conflict("Solo se puede editar una predicción en borrador");

    for (const it of input.items ?? []) {
      const current = itemsById.get(it.id)!;
      const data: Prisma.ForecastItemUpdateInput = {};
      if (it.predictedPrice !== undefined && it.predictedPrice !== current.predictedPrice) {
        const changePct = pctChange(current.currentPrice, it.predictedPrice);
        data.predictedPrice = it.predictedPrice;
        data.changePct = changePct;
        data.trend = trendFor(changePct);
        // la curva termina en el valor del admin para que la gráfica coincida con la cifra publicada
        const series =
          (current.series as unknown as { date: string; price: number; lower: number; upper: number }[]) ?? [];
        const delta = it.predictedPrice - current.predictedPrice;
        if (series.length > 0 && delta !== 0) {
          const n = series.length;
          const adjusted = series.map((p, i) => {
            const shift = Math.round((delta * (i + 1)) / n);
            return {
              date: p.date,
              price: p.price + shift,
              lower: Math.max(0, p.lower + shift),
              upper: p.upper + shift,
            };
          });
          const last = adjusted[n - 1]!;
          last.price = it.predictedPrice;
          const peak = adjusted.reduce((a, b) => (b.price > a.price ? b : a));
          data.series = adjusted as unknown as Prisma.InputJsonValue;
          data.lowerBound = last.lower;
          data.upperBound = last.upper;
          data.peakPrice = peak.price;
          data.peakDate = parseIsoDate(peak.date);
          // Si el admin no fijó la fecha, se recalcula: primera semana que cruza el umbral.
          if (it.expectedDate === undefined) {
            const trend = trendFor(changePct);
            const hit =
              trend === "STABLE"
                ? undefined
                : adjusted.find((p) => {
                    const c = pctChange(current.currentPrice, p.price);
                    return trend === "UP" ? c >= TREND_THRESHOLD_PCT : c <= -TREND_THRESHOLD_PCT;
                  });
            data.expectedDate = hit ? parseIsoDate(hit.date) : null;
          }
        }
      }
      if (it.expectedDate !== undefined) data.expectedDate = it.expectedDate ? parseIsoDate(it.expectedDate) : null;
      if (it.adminNote !== undefined) data.adminNote = it.adminNote;
      if (Object.keys(data).length > 0) {
        const updated = await tx.forecastItem.update({ where: { id: it.id }, data, include: { product: true } });
        if (input.summary === undefined) {
          const prefix = `• ${updated.product.name}:`;
          const line = summaryLine(
            updated.product.name,
            updated.trend,
            updated.changePct,
            updated.expectedDate ? toIsoDate(updated.expectedDate) : null,
          );
          const fresh = await tx.forecast.findUniqueOrThrow({ where: { id }, select: { summary: true } });
          const lines = fresh.summary.split("\n");
          const idx = lines.findIndex((l) => l.startsWith(prefix));
          if (idx >= 0 && lines[idx] !== line) {
            lines[idx] = line;
            await tx.forecast.update({ where: { id }, data: { summary: lines.join("\n") } });
          }
        }
        changes.push({
          itemId: it.id,
          productId: current.productId,
          ...(data.predictedPrice !== undefined
            ? { predictedPrice: { from: current.predictedPrice, to: it.predictedPrice } }
            : {}),
          ...(it.expectedDate !== undefined ? { expectedDate: it.expectedDate } : {}),
          ...(it.adminNote !== undefined ? { adminNote: true } : {}),
        });
      }
    }
    await audit(
      req,
      "FORECAST_EDIT",
      "Forecast",
      id,
      {
        headline: input.headline !== undefined ? { from: f.headline, to: input.headline } : undefined,
        summaryChanged: input.summary !== undefined,
        items: changes,
      },
      tx,
    );
  });
  return getAdminForecast(id);
}

export async function approveForecast(req: Request, id: string): Promise<ForecastDTO> {
  await loadForecast(id);
  await prisma.$transaction(async (tx) => {
    const res = await tx.forecast.updateMany({
      where: { id, status: "DRAFT" },
      data: { status: "APPROVED", approvedById: req.auth?.user.id ?? null, approvedAt: new Date() },
    });
    if (res.count === 0) throw conflict("Solo se puede aprobar una predicción en borrador");
    await audit(req, "FORECAST_APPROVE", "Forecast", id, undefined, tx);
  });
  return getAdminForecast(id);
}

export async function rejectForecast(req: Request, id: string, reason: string): Promise<ForecastDTO> {
  await loadForecast(id);
  await prisma.$transaction(async (tx) => {
    const res = await tx.forecast.updateMany({
      where: { id, status: { in: ["DRAFT", "APPROVED"] } },
      data: { status: "REJECTED", rejectedReason: reason },
    });
    if (res.count === 0) throw conflict("Solo se puede rechazar una predicción en borrador o aprobada");
    await audit(req, "FORECAST_REJECT", "Forecast", id, { reason }, tx);
  });
  return getAdminForecast(id);
}

export async function publishForecast(req: Request, id: string): Promise<ForecastDTO> {
  const f = await loadForecast(id);
  const recipients = await prisma.user.findMany({
    where: { disabledAt: null, subscription: { status: { in: [...ACCESS_STATUSES] } } },
    select: { id: true, name: true, phone: true, whatsappOptIn: true },
  });

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const archived = await tx.forecast.updateMany({
      where: { status: "PUBLISHED", id: { not: id } },
      data: { status: "ARCHIVED" },
    });
    const res = await tx.forecast.updateMany({
      where: { id, status: "APPROVED" },
      data: { status: "PUBLISHED", publishedAt: now },
    });
    if (res.count === 0) throw conflict("Solo se puede publicar una predicción aprobada");

    const results = await inAppChannel(tx).sendMany(
      recipients.map((u) => ({
        userId: u.id,
        type: "FORECAST_PUBLISHED" as const,
        title: "Nueva predicción del precio del arroz",
        body: f.headline,
        link: `/panel/predicciones/${id}`,
      })),
    );
    const failed = results.find((r) => r.status === "FAILED");
    if (failed) throw new Error(failed.error ?? "No se pudieron crear las notificaciones");

    await audit(
      req,
      "FORECAST_PUBLISH",
      "Forecast",
      id,
      { archivedPrevious: archived.count, notifiedUsers: recipients.length },
      tx,
    );
  });

  try {
    const alerts = await sendForecastAlerts(id);
    if (alerts > 0) logger.info({ forecastId: id, alerts }, "alarmas de predicción enviadas");
  } catch (err) {
    logger.error({ err, forecastId: id }, "no se pudieron enviar las alarmas de predicción");
  }

  try {
    const outbound = await enqueueForecastWhatsApp(recipients, f.headline);
    logger.info({ forecastId: id, ...outbound }, "predicción publicada");
  } catch (err) {
    logger.error({ err, forecastId: id }, "no se pudo encolar WhatsApp");
  }
  return getAdminForecast(id);
}
