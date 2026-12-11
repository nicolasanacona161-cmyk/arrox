// Examen del motor con los precios cargados: se para en cada dato de los últimos 3 años, predice solo con lo que
// se sabía entonces y compara contra lo que de verdad pasó. La vara de medir es "el precio no cambia".
//
//   npm run forecast:evaluate            horizonte de la predicción actual: 12 semanas
//   npm run forecast:evaluate -- 8
//   npm run forecast:evaluate -- 12 --sin-siembra   el mismo examen sin los datos de siembra, para comparar
import { prisma } from "@arrox/database";
import { forecastProduct, InsufficientDataError, type Observation, type PlantingEstimate } from "@arrox/prediction";
import { plantingEstimates } from "../modules/planting/service";

const args = process.argv.slice(2);
const horizon = Number(args.find((a) => !a.startsWith("--")) ?? 12);
const usePlanting = !args.includes("--sin-siembra");
const THRESHOLD = 2;
const DAY = 86_400_000;
const TEST_SPAN_DAYS = 3 * 365;
const AHEAD = [1, 2, 3];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const cls = (p: number) => (p >= THRESHOLD ? 1 : p <= -THRESHOLD ? -1 : 0);
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface Score {
  n: number;
  err: number[];
  naive: number[];
  dir: number;
  dirNaive: number;
  inRange: number;
}

function walkForward(series: Observation[], lead: Observation[] | undefined, planting: PlantingEstimate[]): Score[] {
  const scores: Score[] = AHEAD.map(() => ({ n: 0, err: [], naive: [], dir: 0, dirNaive: 0, inRange: 0 }));
  const lastMs = Date.parse(series.at(-1)!.date);
  for (let i = 0; i < series.length - 1; i++) {
    const origin = series[i]!;
    if (lastMs - Date.parse(origin.date) > TEST_SPAN_DAYS * DAY) continue;
    const train = series.slice(0, i + 1);
    let f;
    try {
      f = forecastProduct(train, {
        horizonWeeks: 14,
        asOf: origin.date,
        thresholdPct: THRESHOLD,
        leadingIndicator: lead?.filter((o) => o.date <= origin.date),
        planting,
      });
    } catch {
      continue;
    }
    AHEAD.forEach((k, idx) => {
      const target = series[i + k];
      if (!target) return;
      const t = Date.parse(target.date);
      const point = f.series.reduce((b, x) =>
        Math.abs(Date.parse(x.date) - t) < Math.abs(Date.parse(b.date) - t) ? x : b,
      );
      if (Math.abs(Date.parse(point.date) - t) > 7 * DAY) return;
      const s = scores[idx]!;
      const real = target.priceCop;
      s.n++;
      s.err.push(Math.abs(point.price - real) / real);
      s.naive.push(Math.abs(origin.priceCop - real) / real);
      const realDir = cls(((real - origin.priceCop) / origin.priceCop) * 100);
      if (cls(((point.price - origin.priceCop) / origin.priceCop) * 100) === realDir) s.dir++;
      if (realDir === 0) s.dirNaive++;
      if (real >= point.lower && real <= point.upper) s.inRange++;
    });
  }
  return scores;
}

async function main() {
  const products = await prisma.product.findMany({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
    include: { prices: { orderBy: { date: "asc" }, select: { date: true, priceCop: true } } },
  });
  const toObs = (ps: { date: Date; priceCop: number }[]): Observation[] =>
    ps.map((p) => ({ date: iso(p.date), priceCop: p.priceCop }));
  const paddy = products.find((p) => p.category === "PADDY");
  const paddySeries = paddy ? toObs(paddy.prices) : undefined;
  // El motor solo usa cada dato de siembra desde su fecha de publicación.
  const planting = usePlanting ? await plantingEstimates() : [];
  console.log(usePlanting ? `Con datos de siembra (${planting.length} semestres).` : "Sin datos de siembra.");

  for (const p of products) {
    const series = toObs(p.prices);
    const lead = p.category === "PADDY" ? undefined : paddySeries;
    console.log(`\n${p.name} (${series.length} datos, ${series[0]?.date ?? "-"} → ${series.at(-1)?.date ?? "-"})`);
    try {
      const f = forecastProduct(series, {
        horizonWeeks: horizon,
        asOf: iso(new Date()),
        leadingIndicator: lead,
        planting,
      });
      console.log(
        `  Hoy: ${f.currentPrice} → ${f.predictedPrice} (${f.changePct.toFixed(1)} %, ${f.trend}) · rango ${f.lowerBound}–${f.upperBound} · confianza ${Math.round(f.confidence * 100)} %`,
      );
      console.log(`  Método: ${f.method}`);
    } catch (e) {
      console.log(`  ${e instanceof InsufficientDataError ? `sin datos suficientes (${e.weeks} semanas)` : String(e)}`);
      continue;
    }
    const spacing =
      series.length > 1
        ? (Date.parse(series.at(-1)!.date) - Date.parse(series[0]!.date)) / (series.length - 1) / DAY
        : 7;
    const unit = spacing > 20 ? "mes" : "sem";
    console.log(
      `  ${pad("", 8)}${pad("pruebas", 9)}${pad("error", 9)}${pad("no cambia", 11)}${pad("dirección", 15)}${pad("no cambia", 11)}en el rango 80 %`,
    );
    walkForward(series, lead, planting).forEach((s, idx) => {
      if (s.n === 0) return;
      console.log(
        `  ${pad(`+${AHEAD[idx]} ${unit}`, 8)}${pad(s.n, 9)}${pad(pct(avg(s.err)), 9)}${pad(pct(avg(s.naive)), 11)}` +
          `${pad(`${s.dir}/${s.n}`, 15)}${pad(`${s.dirNaive}/${s.n}`, 11)}${s.inRange}/${s.n} (${Math.round((100 * s.inRange) / s.n)} %)`,
      );
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
