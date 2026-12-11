import { prisma, type PlantingReport } from "@arrox/database";
import type { PlantingEstimate } from "@arrox/prediction";
import {
  UNIT_LABEL,
  type PlantingCaseDTO,
  type PlantingIntentionInput,
  type PlantingReportDTO,
  type PlantingSummaryDTO,
} from "@arrox/shared";
import { parseIsoDate, toIsoDate } from "../../lib/dates";

export const periodLabel = (year: number, semester: number) => `${year}-${semester === 1 ? "I" : "II"}`;

/** Cambio % de cada reporte frente al área oficial del mismo semestre del año anterior. */
export function changeVsLastYear(reports: PlantingReport[]): Map<string, number | null> {
  const official = new Map<string, number>();
  for (const r of reports) if (r.kind === "OFFICIAL") official.set(`${r.year}-${r.semester}`, r.plantedHa);
  const out = new Map<string, number | null>();
  for (const r of reports) {
    const base = official.get(`${r.year - 1}-${r.semester}`);
    out.set(r.id, base && base > 0 ? (r.plantedHa / base - 1) * 100 : null);
  }
  return out;
}

/** Datos de siembra en el formato del motor. El motor decide qué se sabía en cada fecha según `publishedAt`. */
export async function plantingEstimates(): Promise<PlantingEstimate[]> {
  const reports = await prisma.plantingReport.findMany({ orderBy: [{ year: "asc" }, { semester: "asc" }] });
  const change = changeVsLastYear(reports);
  const out: PlantingEstimate[] = [];
  for (const r of reports) {
    const c = change.get(r.id);
    if (c === null || c === undefined) continue;
    out.push({
      period: periodLabel(r.year, r.semester),
      publishedAt: toIsoDate(r.publishedAt),
      changePct: c,
      official: r.kind === "OFFICIAL",
    });
  }
  return out;
}

/** Cambios de siembra de al menos este tamaño (en %) cuentan como "parecidos" al último. */
const SIMILAR_MIN_PCT = 10;
const CASE_MONTHS = 6;
const HISTORY_SEMESTERS = 10;

export function toPlantingDTO(r: PlantingReport, changePct: number | null): PlantingReportDTO {
  return {
    id: r.id,
    period: periodLabel(r.year, r.semester),
    year: r.year,
    semester: r.semester === 1 ? 1 : 2,
    kind: r.kind,
    plantedHa: r.plantedHa,
    changePct: changePct === null ? null : Math.round(changePct * 10) / 10,
    productionT: r.productionT,
    publishedAt: toIsoDate(r.publishedAt),
    source: r.source,
    notes: r.notes,
  };
}

const order = (r: { year: number; semester: number }) => r.year * 2 + r.semester;

function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setUTCMonth(out.getUTCMonth() + months);
  return out;
}

/** Último precio con fecha ≤ `d`. */
function priceOn(prices: { date: Date; priceCop: number }[], d: Date): number | null {
  let out: number | null = null;
  for (const p of prices) {
    if (p.date.getTime() > d.getTime()) break;
    out = p.priceCop;
  }
  return out;
}

export async function listPlanting(): Promise<PlantingReportDTO[]> {
  const reports = await prisma.plantingReport.findMany({
    orderBy: [{ year: "desc" }, { semester: "desc" }, { kind: "asc" }],
  });
  const change = changeVsLastYear(reports);
  return reports.map((r) => toPlantingDTO(r, change.get(r.id) ?? null));
}

/** Lo que el tendero debe saber de la siembra: último dato, intención y qué pasó con el precio en casos parecidos. */
export async function plantingSummary(): Promise<PlantingSummaryDTO> {
  const reports = await prisma.plantingReport.findMany({ orderBy: [{ year: "asc" }, { semester: "asc" }] });
  const change = changeVsLastYear(reports);
  const officials = reports.filter((r) => r.kind === "OFFICIAL");
  const latestRow = officials.at(-1) ?? null;
  const intentionRow =
    reports
      .filter((r) => r.kind === "INTENTION" && (!latestRow || order(r) > order(latestRow)))
      .sort((a, b) => order(b) - order(a) || b.publishedAt.getTime() - a.publishedAt.getTime())[0] ?? null;
  const dto = (r: PlantingReport | null) => (r ? toPlantingDTO(r, change.get(r.id) ?? null) : null);

  const product = await prisma.product.findFirst({
    where: { active: true },
    orderBy: [{ isReference: "desc" }, { sortOrder: "asc" }],
    include: { prices: { orderBy: { date: "asc" }, select: { date: true, priceCop: true } } },
  });
  const prices = product?.prices ?? [];
  const lastPrice = prices.at(-1);

  let priceSinceLatestPct: number | null = null;
  const similarCases: PlantingCaseDTO[] = [];
  const latestChange = latestRow ? (change.get(latestRow.id) ?? null) : null;
  if (latestRow && lastPrice) {
    const at = priceOn(prices, latestRow.publishedAt);
    if (at && lastPrice.date > latestRow.publishedAt)
      priceSinceLatestPct = Math.round((lastPrice.priceCop / at - 1) * 1000) / 10;
  }
  if (latestRow && latestChange !== null && Math.abs(latestChange) >= SIMILAR_MIN_PCT && lastPrice) {
    for (const r of officials) {
      if (r === latestRow) continue;
      const c = change.get(r.id);
      if (c === null || c === undefined || Math.abs(c) < SIMILAR_MIN_PCT || Math.sign(c) !== Math.sign(latestChange)) {
        continue;
      }
      const end = addMonths(r.publishedAt, CASE_MONTHS);
      if (end > lastPrice.date || prices.length === 0 || prices[0]!.date > r.publishedAt) continue;
      const a = priceOn(prices, r.publishedAt);
      const b = priceOn(prices, end);
      if (!a || !b) continue;
      similarCases.push({
        period: periodLabel(r.year, r.semester),
        changePct: Math.round(c * 10) / 10,
        priceChangePct: Math.round((b / a - 1) * 1000) / 10,
      });
    }
  }

  return {
    latest: dto(latestRow),
    intention: dto(intentionRow),
    product: product ? { name: product.name, unitLabel: UNIT_LABEL[product.unit] } : null,
    priceSinceLatestPct,
    similarCases,
    history: officials.slice(-HISTORY_SEMESTERS).map((r) => dto(r)!),
  };
}

export async function saveIntention(input: PlantingIntentionInput, actorId: string | null): Promise<PlantingReport> {
  const data = {
    plantedHa: input.plantedHa,
    publishedAt: parseIsoDate(input.publishedAt),
    source: input.source,
    notes: input.notes || null,
    createdById: actorId,
  };
  return prisma.plantingReport.upsert({
    where: { year_semester_kind: { year: input.year, semester: input.semester, kind: "INTENTION" } },
    create: { year: input.year, semester: input.semester, kind: "INTENTION", ...data },
    update: data,
  });
}
