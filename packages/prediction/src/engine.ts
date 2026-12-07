import { TREND_THRESHOLD_PCT, type Trend } from "@arrox/shared";
import { backtest, combine, mapeOf } from "./backtest";
import { isoOfWeek, parseIsoDate, weekIndexOf } from "./calendar";
import { buildExplanation } from "./explain";
import { applyLead, estimateLead, type LeadSignal } from "./lead";
import { clamp, round2 } from "./math";
import { MODEL_NAMES, runModels, SEASONAL_MIN_WEEKS, type ModelName } from "./models";
import { cleanObservations, MIN_WEEKS, toWeekly } from "./series";
import { InsufficientDataError, type ForecastPoint, type ForecastProduct } from "./types";

/** z del intervalo 80 %: 1,28 desviaciones estándar. */
const Z80 = 1.28;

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

  const windows = backtest(weekly.values, weekly.start, gap + H);
  const modelMape = {} as Record<ModelName, number>;
  for (const m of MODEL_NAMES) modelMape[m] = mapeOf(windows, (w) => w.forecasts[m]);
  const haveBacktest = windows.length > 0 && MODEL_NAMES.every((m) => Number.isFinite(modelMape[m]));
  // Peso de cada modelo inversamente proporcional a su MAPE en el backtest.
  const weights = {} as Record<ModelName, number>;
  let wsum = 0;
  for (const m of MODEL_NAMES) {
    weights[m] = haveBacktest ? 1 / Math.max(modelMape[m], 1e-4) : 1;
    wsum += weights[m];
  }
  for (const m of MODEL_NAMES) weights[m] /= wsum;
  let backtestMape = haveBacktest ? mapeOf(windows, (w) => combine(w.forecasts, weights)) : null;

  const run = runModels(weekly.values, weekly.start, gap + H);
  let path = combine(run.forecasts, weights);

  // El paddy solo se usa si mejora el MAPE del backtest.
  let lead: LeadSignal | null = null;
  if (options.leadingIndicator && options.leadingIndicator.length > 0) {
    const leadWeekly = toWeekly(cleanObservations(options.leadingIndicator, asOfMs));
    const sig = estimateLead(weekly, leadWeekly);
    if (sig && haveBacktest) {
      const adjMape = mapeOf(windows, (w) =>
        applyLead(
          combine(w.forecasts, weights),
          weekly.start + w.origin,
          weekly.values[w.origin]!,
          sig,
          weekly.start + w.origin,
        ),
      );
      if (Number.isFinite(adjMape) && backtestMape !== null && adjMape <= backtestMape) {
        lead = sig;
        backtestMape = adjMape;
      }
    }
    if (lead) path = applyLead(path, lastWeek, lastValue, lead, lead.lastWeek);
  }

  // Intervalo 80 %: ±1,28σ√h con σ relativa del error a 1 paso de Holt.
  const sigmaRel = Number.isFinite(run.relRmse) ? run.relRmse : 0;
  const points: ForecastPoint[] = [];
  for (let h = 1; h <= H; h++) {
    const k = gap + h;
    const raw = path[k - 1]!;
    const half = Z80 * sigmaRel * raw * Math.sqrt(k);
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
  let confidence = backtestMape !== null ? clamp(1 - backtestMape * 4, 0.2, 0.95) : 0.3;
  if (n < SEASONAL_MIN_WEEKS) confidence *= 0.7 + (0.3 * n) / SEASONAL_MIN_WEEKS;
  confidence = round2(clamp(confidence, 0.2, 0.95));

  const wl = MODEL_NAMES.map((m) => `${m === "seasonal" && !run.factors ? "naive" : m} ${weights[m].toFixed(2)}`).join(
    ", ",
  );
  const method = `ensemble(${wl})${run.factors ? "+estacional-mensual" : ""}${lead ? `+paddy-lag${lead.lag}` : ""}`;

  const explanation = buildExplanation({
    weekly,
    factors: run.factors,
    lead,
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
      paddyLagWeeks: lead ? lead.lag : null,
    },
  };
};
