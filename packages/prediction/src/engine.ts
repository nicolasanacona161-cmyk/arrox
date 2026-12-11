import { TREND_THRESHOLD_PCT, type Trend } from "@arrox/shared";
import {
  backtest,
  combine,
  directionHits,
  errorsOf,
  fitWeights,
  intervalScale,
  mapeOf,
  type BacktestWindow,
} from "./backtest";
import { isoOfWeek, parseIsoDate, weekIndexOf } from "./calendar";
import { buildExplanation } from "./explain";
import { applyLead, estimateLead, type LeadSignal } from "./lead";
import { applyPlanting, estimatePlanting, knownPlanting, prepareEstimates, type PlantingSignal } from "./planting";
import { clamp, round2 } from "./math";
import { MODEL_NAMES, runModels, SEASONAL_MIN_WEEKS, type ModelName } from "./models";
import { cleanObservations, MIN_WEEKS, toWeekly } from "./series";
import { InsufficientDataError, type ForecastPoint, type ForecastProduct } from "./types";

/** z del intervalo 80 %: 1,28 desviaciones estándar. */
const Z80 = 1.28;
/** Pruebas mínimas para medir la confianza como tasa de acierto de la dirección. */
const MIN_DIRECTION_TESTS = 6;
/** El ajuste del paddy y el de la siembra solo se usan si bajan el error del backtest al menos un 5 %. */
const MIN_LEAD_GAIN = 0.05;

/** Redondeo comercial: múltiplos de 50 (< 500.000) o de 1.000. */
function roundPrice(p: number): number {
  const step = p < 500_000 ? 50 : 1000;
  return Math.max(0, Math.round(p / step) * step);
}

export const forecastProduct: ForecastProduct = (series, options) => {
  const H = Math.round(options.horizonWeeks);
  if (!Number.isFinite(H) || H < 1 || H > 52) {
    throw new RangeError(`horizonWeeks debe estar entre 1 y 52 (recibido ${options.horizonWeeks})`);
  }
  const threshold = options.thresholdPct ?? TREND_THRESHOLD_PCT;
  const asOfMs = options.asOf ? parseIsoDate(options.asOf) : null;

  const clean = cleanObservations(series ?? [], asOfMs);
  const weekly = toWeekly(clean);
  const n = weekly.values.length;
  if (n < MIN_WEEKS) throw new InsufficientDataError(n);

  const lastWeek = weekly.start + n - 1;
  const lastValue = weekly.values[n - 1]!;
  const currentPrice = clean[clean.length - 1]!.price;
  // Si asOf cae después de la última observación se pronostica desde esa semana.
  const originWeek = asOfMs !== null ? Math.max(lastWeek, weekIndexOf(options.asOf!)) : lastWeek;
  const gap = originWeek - lastWeek;

  const windows = backtest(weekly.values, weekly.observed, weekly.start, gap + H);
  const run = runModels(weekly.values, weekly.start, gap + H, weekly.observed);
  // Sin índices estacionales el modelo estacional repite el último valor: sería un "no cambia" duplicado.
  const models = MODEL_NAMES.filter((m) => m !== "seasonal" || run.factors !== null);
  const fit = windows.length > 0 ? fitWeights(windows, models) : null;
  const haveBacktest = fit !== null && Number.isFinite(fit.mape);
  const weights = {} as Record<ModelName, number>;
  for (const m of MODEL_NAMES) weights[m] = haveBacktest ? fit.weights[m] : models.includes(m) ? 1 / models.length : 0;
  let backtestMape = haveBacktest ? fit.mape : null;
  const naiveMape = haveBacktest ? fit.naiveMape : null;
  let pathOf = (w: BacktestWindow) => combine(w.forecasts, weights);

  let path = combine(run.forecasts, weights);

  // El paddy solo se usa si mejora el error del backtest.
  let lead: LeadSignal | null = null;
  if (options.leadingIndicator && options.leadingIndicator.length > 0) {
    const leadWeekly = toWeekly(cleanObservations(options.leadingIndicator, asOfMs));
    const sig = estimateLead(weekly, leadWeekly);
    if (sig && haveBacktest) {
      const withLead = (w: BacktestWindow) =>
        applyLead(
          combine(w.forecasts, weights),
          weekly.start + w.origin,
          weekly.values[w.origin]!,
          sig,
          weekly.start + w.origin,
        );
      const adjMape = mapeOf(windows, withLead);
      if (Number.isFinite(adjMape) && backtestMape !== null && adjMape < backtestMape * (1 - MIN_LEAD_GAIN)) {
        lead = sig;
        backtestMape = adjMape;
        pathOf = withLead;
      }
    }
    if (lead) path = applyLead(path, lastWeek, lastValue, lead, lead.lastWeek);
  }

  // La siembra también tiene que ganarse el puesto. En cada prueba el efecto se mide solo con lo sabido entonces.
  let planting: PlantingSignal | null = null;
  const plantingEstimates = prepareEstimates(options.planting ?? []);
  if (plantingEstimates.length > 0 && haveBacktest) {
    const sig = estimatePlanting(weekly, plantingEstimates, originWeek);
    if (sig) {
      const before = pathOf;
      const perWindow = new Map<number, PlantingSignal | null>();
      const withPlanting = (w: BacktestWindow) => {
        const week = weekly.start + w.origin;
        if (!perWindow.has(w.origin)) perWindow.set(w.origin, estimatePlanting(weekly, plantingEstimates, week));
        const s = perWindow.get(w.origin) ?? null;
        return s ? applyPlanting(before(w), week, s, week) : before(w);
      };
      const adjMape = mapeOf(windows, withPlanting);
      if (Number.isFinite(adjMape) && backtestMape !== null && adjMape < backtestMape * (1 - MIN_LEAD_GAIN)) {
        planting = sig;
        backtestMape = adjMape;
        pathOf = withPlanting;
        path = applyPlanting(path, lastWeek, sig, originWeek);
      }
    }
  }

  // Rango de 80 % con los errores reales del backtest; sin pruebas suficientes, ±1,28σ√h con σ del ajuste de Holt.
  const scale = haveBacktest ? intervalScale(errorsOf(windows, pathOf)) : null;
  const sigmaRel = Number.isFinite(run.relRmse) ? run.relRmse : 0;
  const points: ForecastPoint[] = [];
  for (let h = 1; h <= H; h++) {
    const k = gap + h;
    const raw = path[k - 1]!;
    const half = (scale ?? Z80 * sigmaRel) * raw * Math.sqrt(k);
    const price = roundPrice(raw);
    const lower = Math.min(price, roundPrice(Math.max(0, raw - half)));
    const upper = Math.max(price, roundPrice(raw + half));
    points.push({ date: isoOfWeek(originWeek + h), price, lower, upper });
  }

  const last = points[points.length - 1]!;
  const predictedPrice = last.price;
  const changePct = round2(((predictedPrice - currentPrice) / currentPrice) * 100);
  const trend: Trend = changePct >= threshold ? "UP" : changePct <= -threshold ? "DOWN" : "STABLE";
  let peak = points[0]!;
  for (const p of points) if (p.price > peak.price) peak = p;
  let expectedDate: string | null = null;
  if (trend !== "STABLE") {
    const hit = points.find((p) => {
      const c = ((p.price - currentPrice) / currentPrice) * 100;
      return trend === "UP" ? c >= threshold : c <= -threshold;
    });
    expectedDate = hit ? hit.date : last.date;
  }
  // Confianza = qué tan seguido acertó si subía, bajaba o se mantenía (suavizado de Laplace).
  const dir = haveBacktest ? directionHits(windows, pathOf, weekly.values, threshold) : { hits: 0, total: 0 };
  let confidence =
    dir.total >= MIN_DIRECTION_TESTS
      ? (dir.hits + 1) / (dir.total + 2)
      : backtestMape !== null
        ? clamp(1 - backtestMape * 4, 0.2, 0.5)
        : 0.3;
  if (n < SEASONAL_MIN_WEEKS) confidence *= 0.7 + (0.3 * n) / SEASONAL_MIN_WEEKS;
  confidence = round2(clamp(confidence, 0.2, 0.95));

  const wl = MODEL_NAMES.filter((m) => weights[m] > 0)
    .map((m) => `${m} ${weights[m].toFixed(2)}`)
    .join(", ");
  // La temporada solo cuenta (y solo se menciona) si algún modelo que la usa pasó el examen.
  const usesSeason = run.factors !== null && (weights.seasonal > 0 || weights["holt-damped"] > 0 || weights.linear > 0);
  const method = `ensemble(${wl})${usesSeason ? "+estacional-mensual" : ""}${lead ? `+paddy-lag${lead.lag}` : ""}${planting ? "+siembra" : ""}`;

  const explanation = buildExplanation({
    weekly,
    factors: usesSeason ? run.factors : null,
    lead,
    planting: planting ? (knownPlanting(planting.estimates, originWeek).at(-1) ?? null) : null,
    originWeek,
    lastWeek,
    points,
    trend,
    changePct,
    expectedDate,
    peak,
    currentPrice,
    threshold,
    confidence,
    weeks: n,
  });

  return {
    currentPrice,
    predictedPrice,
    peakPrice: peak.price,
    peakDate: peak.date,
    changePct,
    trend,
    expectedDate,
    confidence,
    lowerBound: last.lower,
    upperBound: last.upper,
    series: points,
    method,
    explanation,
    diagnostics: {
      observations: clean.length,
      weeksOfHistory: n,
      backtestMape: backtestMape !== null ? Math.round(backtestMape * 10_000) / 10_000 : null,
      naiveMape: naiveMape !== null ? Math.round(naiveMape * 10_000) / 10_000 : null,
      directionTests: dir.total,
      paddyLagWeeks: lead ? lead.lag : null,
      plantingBeta: planting ? round2(planting.beta) : null,
    },
  };
};
