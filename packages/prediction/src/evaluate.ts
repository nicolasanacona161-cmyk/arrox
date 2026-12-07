/**
 * Evaluación del motor con los precios de la base de datos local.
 * Uso (desde packages/prediction):  npm run evaluate [-- <horizonteSemanas>]
 *
 * Para cada producto muestra: MAPE del backtest interno, MAPE de una prueba "a ciegas"
 * (se corta la historia `horizonte` semanas antes y se compara con lo que pasó),
 * tendencia, cambio %, fecha esperada y la explicación para el tendero.
 */
import { prisma } from "@arrox/database";
import { forecastProduct } from "./engine";
import { InsufficientDataError, type Observation } from "./types";

const horizon = Number(process.argv[2] ?? 12);

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function pad(s: string | number, n: number) {
  return String(s).padEnd(n);
}

/** MAPE fuera de muestra: pronostica desde `horizon` semanas atrás y compara con lo observado. */
function holdoutMape(series: Observation[], lead: Observation[] | undefined): number | null {
  if (series.length < horizon + 8) return null;
  const cut = series[series.length - 1 - horizon]!.date;
  try {
    const f = forecastProduct(series, { horizonWeeks: horizon, asOf: cut, leadingIndicator: lead });
    const real = new Map(series.map((o) => [o.date, o.priceCop]));
    let sum = 0;
    let n = 0;
    for (const p of f.series) {
      const a = real.get(p.date);
      if (a) {
        sum += Math.abs(a - p.price) / a;
        n++;
      }
    }
    return n ? sum / n : null;
  } catch {
    return null;
  }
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

  console.log(`\nEvaluación del motor — horizonte ${horizon} semanas\n`);
  console.log(
    pad("producto", 26) + pad("sem", 5) + pad("MAPE bt", 9) + pad("MAPE ciego", 11) + pad("tend.", 7) +
      pad("cambio%", 9) + pad("actual", 10) + pad("predicho", 10) + pad("fecha esp.", 12) + pad("conf", 6) + "paddy",
  );
  const details: string[] = [];
  for (const p of products) {
    const series = toObs(p.prices);
    // Si la serie ES el paddy, no se pasa indicador adelantado.
    const lead = p.category === "PADDY" ? undefined : paddySeries;
    try {
      const f = forecastProduct(series, { horizonWeeks: horizon, leadingIndicator: lead });
      const ho = holdoutMape(series, lead);
      const bt = f.diagnostics.backtestMape;
      console.log(
        pad(p.slug, 26) + pad(f.diagnostics.weeksOfHistory, 5) +
          pad(bt === null ? "-" : (bt * 100).toFixed(2) + "%", 9) +
          pad(ho === null ? "-" : (ho * 100).toFixed(2) + "%", 11) +
          pad(f.trend, 7) + pad(f.changePct.toFixed(2), 9) + pad(f.currentPrice, 10) + pad(f.predictedPrice, 10) +
          pad(f.expectedDate ?? "-", 12) + pad(f.confidence.toFixed(2), 6) + (f.diagnostics.paddyLagWeeks ?? "-"),
      );
      details.push(`\n• ${p.name} (${p.slug})\n  método: ${f.method}\n  ` + f.explanation.join("\n  "));
    } catch (e) {
      const msg = e instanceof InsufficientDataError ? `sin datos suficientes (${e.weeks} semanas)` : String(e);
      console.log(pad(p.slug, 26) + msg);
    }
  }
  console.log(details.join("\n"));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
