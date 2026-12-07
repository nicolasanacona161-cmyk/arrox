/**
 * Motor de predicción de precios de Arrox (TypeScript puro, sin dependencias externas).
 *
 * Flujo:
 *  1. Normaliza las observaciones (fechas irregulares) a una serie semanal (lunes UTC).
 *  2. Si hay ≥ 52 semanas, estima índices estacionales mensuales y desestacionaliza.
 *  3. Ajusta tres modelos (Holt amortiguado, estacional/ingenuo, regresión lineal 12 semanas).
 *  4. Backtest con origen rodante → MAPE de cada modelo → pesos del ensemble (1/MAPE).
 *  5. Opcional: indicador adelantado (paddy) con rezago y pass-through estimados.
 *  6. Intervalos al 80 %, redondeo, tendencia y explicación en español sencillo.
 * Todo es determinístico: no usa Math.random ni el reloj del sistema.
 */
import { TREND_THRESHOLD_PCT, type Trend } from "@arrox/shared";
import {
  InsufficientDataError,
  type ForecastOptions,
  type ForecastPoint,
  type ForecastProduct,
  type Observation,
  type ProductForecast,
} from "./types";

// ───────────────────────────── Constantes ─────────────────────────────

const MIN_WEEKS = 8;
/** Huecos de hasta 3 semanas se interpolan; más largos cortan la serie. */
const MAX_GAP_FILL = 3;
const SEASONAL_MIN_WEEKS = 52;
const LINEAR_WINDOW = 12;
/** Tamaño mínimo de entrenamiento en cada ventana del backtest. */
const MIN_TRAIN = 6;
const BACKTEST_TARGET_WINDOWS = 10;
const BACKTEST_MAX_WINDOWS = 12;
const Z80 = 1.28;
const MAX_LAG = 10;
const MIN_LAG_CORR = 0.3;
const MIN_LAG_PAIRS = 16;
const DAY_MS = 86_400_000;

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// ───────────────────────────── Fechas / semanas ─────────────────────────────

/** Índice de semana: 0 = lunes 1970-01-05 (el 1970-01-01 fue jueves). */
function weekIndexOf(isoDate: string): number {
  const ms = parseIsoDate(isoDate);
  const days = Math.floor(ms / DAY_MS);
  return Math.floor((days - 4) / 7);
}

function parseIsoDate(isoDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) throw new RangeError(`Fecha inválida: ${isoDate}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Lunes (UTC) de una semana como Date. */
function mondayDate(week: number): Date {
  return new Date((week * 7 + 4) * DAY_MS);
}

function isoOfWeek(week: number): string {
  return mondayDate(week).toISOString().slice(0, 10);
}

/** "12 de enero" */
function fechaLarga(week: number): string {
  const d = mondayDate(week);
  return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}

/** Posición continua en el año (0..12, en meses) del jueves de la semana. */
function monthPosition(week: number): number {
  const d = new Date((week * 7 + 7) * DAY_MS); // jueves: representa mejor la semana
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCMonth() + (d.getUTCDate() - 1) / daysInMonth;
}

function monthOfWeek(week: number): number {
  return Math.floor(monthPosition(week));
}

// ───────────────────────────── Formato ─────────────────────────────

/** 1.234 → "1,2" */
function pct(n: number, decimals = 1): string {
  return Math.abs(n).toFixed(decimals).replace(".", ",");
}

/** 165500 → "$165.500" */
function pesos(n: number): string {
  return "$" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Redondeo comercial: múltiplos de 50 (< 500.000) o de 1.000. */
function roundPrice(p: number): number {
  const step = p < 500_000 ? 50 : 1000;
  return Math.max(0, Math.round(p / step) * step);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

// ───────────────────────────── Normalización ─────────────────────────────

interface WeeklySeries {
  /** Semana (índice) del primer valor. */
  start: number;
  values: number[];
}

interface CleanObs {
  ms: number;
  order: number;
  price: number;
}

/** Filtra, ordena (fecha, orden de llegada) y corta en asOf. */
function cleanObservations(obs: Observation[], asOfMs: number | null): CleanObs[] {
  const out: CleanObs[] = [];
  obs.forEach((o, order) => {
    if (!o || typeof o.date !== "string") return;
    const price = Number(o.priceCop);
    if (!Number.isFinite(price) || price <= 0) return;
    const ms = parseIsoDate(o.date);
    if (asOfMs !== null && ms > asOfMs) return;
    out.push({ ms, order, price });
  });
  out.sort((a, b) => a.ms - b.ms || a.order - b.order);
  return out;
}

/**
 * Serie semanal: último precio de cada semana, interpola huecos ≤ 3 semanas y
 * se queda con el tramo continuo más reciente (no inventa datos en huecos largos).
 */
function toWeekly(clean: CleanObs[]): WeeklySeries {
  if (clean.length === 0) return { start: 0, values: [] };
  const byWeek = new Map<number, number>();
  for (const o of clean) {
    const days = Math.floor(o.ms / DAY_MS);
    byWeek.set(Math.floor((days - 4) / 7), o.price); // la última gana
  }
  const weeks = [...byWeek.keys()].sort((a, b) => a - b);
  // Recorre hacia atrás desde la última semana hasta encontrar un hueco largo.
  let firstIdx = weeks.length - 1;
  while (firstIdx > 0 && weeks[firstIdx]! - weeks[firstIdx - 1]! - 1 <= MAX_GAP_FILL) firstIdx--;
  const start = weeks[firstIdx]!;
  const values: number[] = [];
  for (let i = firstIdx; i < weeks.length; i++) {
    const w = weeks[i]!;
    const v = byWeek.get(w)!;
    if (i > firstIdx) {
      const prevW = weeks[i - 1]!;
      const prevV = byWeek.get(prevW)!;
      // Interpolación lineal de semanas faltantes.
      for (let g = prevW + 1; g < w; g++) values.push(prevV + ((v - prevV) * (g - prevW)) / (w - prevW));
    }
    values.push(v);
  }
  return { start, values };
}

// ───────────────────────────── Estadística básica ─────────────────────────────

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN;
}

function linearFit(ys: number[]): { a: number; b: number } {
  const n = ys.length;
  if (n === 1) return { a: ys[0]!, b: 0 };
  const xm = (n - 1) / 2;
  const ym = mean(ys);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (i - xm) * (ys[i]! - ym);
    sxx += (i - xm) ** 2;
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: ym - b * xm, b };
}

function correlation(xs: number[], ys: number[]): number {
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

// ───────────────────────────── Estacionalidad ─────────────────────────────

/**
 * Índices estacionales por mes: razón precio / media móvil centrada de 52 semanas,
 * promediada por mes. Meses con < 2 razones quedan en 1. Normalizado a media 1.
 * Devuelve null si hay < 52 semanas o no hay razones suficientes.
 */
function seasonalFactors(values: number[], start: number): number[] | null {
  const n = values.length;
  if (n < SEASONAL_MIN_WEEKS) return null;
  const half = 26;
  const sums = new Array<number>(12).fill(0);
  const counts = new Array<number>(12).fill(0);
  // Media móvil 2×52 (ventana par centrada).
  let window = 0;
  for (let i = 0; i <= 2 * half && i < n; i++) window += values[i]!;
  for (let t = half; t + half < n; t++) {
    if (t > half) window += values[t + half]! - values[t - half - 1]!;
    const ma = (window - 0.5 * values[t - half]! - 0.5 * values[t + half]!) / 52;
    if (ma <= 0) continue;
    const m = monthOfWeek(start + t);
    sums[m]! += values[t]! / ma;
    counts[m]! += 1;
  }
  let used = 0;
  const raw = sums.map((s, m) => {
    if (counts[m]! >= 2) {
      used++;
      return clamp(s / counts[m]!, 0.7, 1.3);
    }
    return 1;
  });
  if (used < 3) return null;
  const avg = mean(raw);
  return raw.map((f) => f / avg);
}

/** Factor estacional suave: interpola linealmente entre centros de mes. */
function factorAt(factors: number[] | null, week: number): number {
  if (!factors) return 1;
  const pos = monthPosition(week) - 0.5; // centro del mes = x,5
  const lo = Math.floor(pos);
  const frac = pos - lo;
  const a = factors[(lo + 12) % 12]!;
  const b = factors[(lo + 1 + 12) % 12]!;
  return a + (b - a) * frac;
}

// ───────────────────────────── Modelos ─────────────────────────────

interface HoltFit {
  level: number;
  trend: number;
  phi: number;
  /** Error relativo cuadrático medio a 1 paso (en la muestra). */
  relRmse: number;
}

const ALPHAS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const BETAS = [0.01, 0.05, 0.1, 0.2, 0.3];
const PHIS = [0.8, 0.85, 0.9, 0.95, 0.98];

/** Holt con tendencia amortiguada; parámetros por rejilla minimizando SSE a 1 paso. */
function fitHolt(x: number[]): HoltFit {
  const n = x.length;
  const trend0 = n >= 4 ? (x[3]! - x[0]!) / 3 : n >= 2 ? x[1]! - x[0]! : 0;
  let best: HoltFit | null = null;
  let bestSse = Infinity;
  for (const alpha of ALPHAS) {
    for (const beta of BETAS) {
      for (const phi of PHIS) {
        let l = x[0]!;
        let b = trend0;
        let sse = 0;
        let rel = 0;
        for (let t = 1; t < n; t++) {
          const fc = l + phi * b;
          const e = x[t]! - fc;
          sse += e * e;
          rel += fc !== 0 ? (e / fc) ** 2 : 0;
          const lPrev = l;
          l = alpha * x[t]! + (1 - alpha) * (lPrev + phi * b);
          b = beta * (l - lPrev) + (1 - beta) * phi * b;
        }
        if (sse < bestSse - 1e-9) {
          bestSse = sse;
          best = { level: l, trend: b, phi, relRmse: n > 1 ? Math.sqrt(rel / (n - 1)) : 0 };
        }
      }
    }
  }
  return best!;
}

function holtForecast(f: HoltFit, h: number): number {
  let damp = 0;
  let p = 1;
  for (let i = 1; i <= h; i++) {
    p *= f.phi;
    damp += p;
  }
  return f.level + damp * f.trend;
}

const MODEL_NAMES = ["holt-damped", "seasonal", "linear"] as const;
type ModelName = (typeof MODEL_NAMES)[number];

interface ModelRun {
  /** Pronóstico de cada modelo para los pasos 1..H (en pesos). */
  forecasts: Record<ModelName, number[]>;
  factors: number[] | null;
  relRmse: number;
}

/**
 * Ajusta los tres modelos sobre `values` (semanas start..start+n-1) y pronostica H pasos.
 * Si hay índices estacionales, Holt y lineal trabajan sobre la serie desestacionalizada.
 */
function runModels(values: number[], start: number, H: number): ModelRun {
  const n = values.length;
  const factors = seasonalFactors(values, start);
  const d = values.map((v, i) => v / factorAt(factors, start + i));
  const holt = fitHolt(d);
  const lin = linearFit(d.slice(-LINEAR_WINDOW));
  const linN = Math.min(LINEAR_WINDOW, n);
  // Componente estacional: nivel reciente × índice; sin índices es el ingenuo (último valor).
  const level = factors ? mean(d.slice(-4)) : d[n - 1]!;
  const floor = values[n - 1]! * 0.05;
  const out: Record<ModelName, number[]> = { "holt-damped": [], seasonal: [], linear: [] };
  for (let h = 1; h <= H; h++) {
    const s = factorAt(factors, start + n - 1 + h);
    out["holt-damped"].push(Math.max(floor, holtForecast(holt, h) * s));
    out.seasonal.push(Math.max(floor, level * s));
    out.linear.push(Math.max(floor, (lin.a + lin.b * (linN - 1 + h)) * s));
  }
  return { forecasts: out, factors, relRmse: holt.relRmse };
}

// ───────────────────────────── Backtest ─────────────────────────────

interface BacktestWindow {
  origin: number; // índice del último punto de entrenamiento
  actual: number[];
  forecasts: Record<ModelName, number[]>;
}

/** Backtest con origen rodante sobre las últimas ventanas disponibles. */
function backtest(values: number[], start: number, H: number): { windows: BacktestWindow[]; hb: number } {
  const n = values.length;
  const hb = clamp(n - MIN_TRAIN + 1 - BACKTEST_TARGET_WINDOWS, 1, H);
  const k = Math.min(BACKTEST_MAX_WINDOWS, n - hb - MIN_TRAIN + 1);
  const windows: BacktestWindow[] = [];
  for (let o = n - 1 - hb - k + 1; o <= n - 1 - hb; o++) {
    if (o < MIN_TRAIN - 1) continue;
    const run = runModels(values.slice(0, o + 1), start, hb);
    windows.push({ origin: o, actual: values.slice(o + 1, o + 1 + hb), forecasts: run.forecasts });
  }
  return { windows, hb };
}

function mapeOf(windows: BacktestWindow[], pick: (w: BacktestWindow) => number[]): number {
  let sum = 0;
  let count = 0;
  for (const w of windows) {
    const f = pick(w);
    w.actual.forEach((a, i) => {
      if (a > 0) {
        sum += Math.abs(a - f[i]!) / a;
        count++;
      }
    });
  }
  return count ? sum / count : NaN;
}

function combine(forecasts: Record<ModelName, number[]>, weights: Record<ModelName, number>): number[] {
  const len = forecasts["holt-damped"].length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const m of MODEL_NAMES) s += weights[m] * forecasts[m][i]!;
    out.push(s);
  }
  return out;
}

// ───────────────────────────── Indicador adelantado ─────────────────────────────

interface LeadSignal {
  lag: number;
  corr: number;
  /** Pass-through (0..1): fracción del cambio del paddy que llega al producto. */
  beta: number;
  /** Cambios % semanales del indicador por semana. */
  returns: Map<number, number>;
  /** Precio normalizado del indicador por semana. */
  levels: Map<number, number>;
  lastWeek: number;
}

function weeklyReturns(series: WeeklySeries): Map<number, number> {
  const r = new Map<number, number>();
  for (let i = 1; i < series.values.length; i++) {
    const prev = series.values[i - 1]!;
    if (prev > 0) r.set(series.start + i, series.values[i]! / prev - 1);
  }
  return r;
}

/** Busca el rezago 1..10 con mayor correlación positiva entre cambios % semanales. */
function estimateLead(target: WeeklySeries, lead: WeeklySeries): LeadSignal | null {
  if (lead.values.length < MIN_WEEKS) return null;
  const ry = weeklyReturns(target);
  const rx = weeklyReturns(lead);
  let best: { lag: number; corr: number; xs: number[]; ys: number[] } | null = null;
  for (let lag = 1; lag <= MAX_LAG; lag++) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [w, y] of ry) {
      const x = rx.get(w - lag);
      if (x !== undefined) {
        xs.push(x);
        ys.push(y);
      }
    }
    if (xs.length < MIN_LAG_PAIRS) continue;
    const c = correlation(xs, ys);
    if (!best || c > best.corr) best = { lag, corr: c, xs, ys };
  }
  // Umbral: 0,3 o el de significancia (~2,5/√pares) si hay pocos datos, porque probamos 10 rezagos.
  if (!best || best.corr <= Math.max(MIN_LAG_CORR, 2.5 / Math.sqrt(best.xs.length))) return null;
  // Pass-through por regresión simple de cambios del producto sobre cambios rezagados del paddy.
  const mx = mean(best.xs);
  const my = mean(best.ys);
  let sxy = 0;
  let sxx = 0;
  best.xs.forEach((x, i) => {
    sxy += (x - mx) * (best!.ys[i]! - my);
    sxx += (x - mx) ** 2;
  });
  const beta = clamp(sxx > 0 ? sxy / sxx : 0, 0, 1);
  if (beta === 0) return null;
  const levels = new Map<number, number>();
  lead.values.forEach((v, i) => levels.set(lead.start + i, v));
  return {
    lag: best.lag,
    corr: best.corr,
    beta,
    returns: rx,
    levels,
    lastWeek: lead.start + lead.values.length - 1,
  };
}

/**
 * Ajusta las primeras semanas del pronóstico con los cambios del paddy ya observados
 * (hasta `knownUntil`). Mezcla el camino del modelo con el camino implícito del paddy
 * y mantiene el desplazamiento resultante en las semanas siguientes.
 */
function applyLead(base: number[], lastWeek: number, lastValue: number, sig: LeadSignal, knownUntil: number): number[] {
  const w = clamp(sig.corr, 0, 0.8);
  const out: number[] = [];
  let implied = lastValue;
  let delta = 0;
  for (let k = 1; k <= base.length; k++) {
    const srcWeek = lastWeek + k - sig.lag;
    const r = srcWeek <= knownUntil ? sig.returns.get(srcWeek) : undefined;
    if (r !== undefined) {
      implied *= 1 + sig.beta * r;
      delta = w * (implied - base[k - 1]!);
    }
    out.push(Math.max(base[k - 1]! * 0.5, base[k - 1]! + delta));
  }
  return out;
}

// ───────────────────────────── Motor principal ─────────────────────────────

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
  const currentPrice = clean[clean.length - 1]!.price; // último precio real
  // Si asOf está después de la última observación, pronosticamos desde la semana de asOf.
  const originWeek = asOfMs !== null ? Math.max(lastWeek, weekIndexOf(options.asOf!)) : lastWeek;
  const gap = originWeek - lastWeek;
  const Htot = gap + H;

  // 1) Backtest y pesos del ensemble.
  const bt = backtest(weekly.values, weekly.start, Htot);
  const modelMape = {} as Record<ModelName, number>;
  for (const m of MODEL_NAMES) modelMape[m] = mapeOf(bt.windows, (w) => w.forecasts[m]);
  const weights = {} as Record<ModelName, number>;
  const haveBacktest = bt.windows.length > 0 && MODEL_NAMES.every((m) => Number.isFinite(modelMape[m]));
  let wsum = 0;
  for (const m of MODEL_NAMES) {
    weights[m] = haveBacktest ? 1 / Math.max(modelMape[m], 1e-4) : 1;
    wsum += weights[m];
  }
  for (const m of MODEL_NAMES) weights[m] /= wsum;
  let backtestMape = haveBacktest ? mapeOf(bt.windows, (w) => combine(w.forecasts, weights)) : null;

  // 2) Pronóstico con toda la historia.
  const run = runModels(weekly.values, weekly.start, Htot);
  let path = combine(run.forecasts, weights);

  // 3) Indicador adelantado (paddy), solo si no empeora el backtest.
  let lead: LeadSignal | null = null;
  if (options.leadingIndicator && options.leadingIndicator.length > 0) {
    const leadWeekly = toWeekly(cleanObservations(options.leadingIndicator, asOfMs));
    const sig = estimateLead(weekly, leadWeekly);
    if (sig && haveBacktest) {
      const adjMape = mapeOf(bt.windows, (w) =>
        applyLead(combine(w.forecasts, weights), weekly.start + w.origin, weekly.values[w.origin]!, sig, weekly.start + w.origin),
      );
      if (Number.isFinite(adjMape) && backtestMape !== null && adjMape <= backtestMape) {
        lead = sig;
        backtestMape = adjMape;
      }
    }
    if (lead) path = applyLead(path, lastWeek, lastValue, lead, lead.lastWeek);
  }

  // 4) Serie final: intervalos 80 % y redondeo.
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

  // 5) Métricas de negocio.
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

  // 6) Descripción del método y explicación.
  const wl = MODEL_NAMES.map((m) => `${m === "seasonal" && !run.factors ? "naive" : m} ${weights[m].toFixed(2)}`).join(", ");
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

// ───────────────────────────── Explicación ─────────────────────────────

interface ExplainCtx {
  weekly: WeeklySeries;
  factors: number[] | null;
  lead: LeadSignal | null;
  originWeek: number;
  lastWeek: number;
  points: ForecastPoint[];
  trend: Trend;
  changePct: number;
  expectedDate: string | null;
  peak: ForecastPoint;
  currentPrice: number;
  threshold: number;
  confidence: number;
  weeks: number;
}

function weekOfIso(iso: string): number {
  return weekIndexOf(iso);
}

/** 2 a 5 frases cortas, sin jerga, para el tendero. */
function buildExplanation(c: ExplainCtx): string[] {
  const out: string[] = [];
  const v = c.weekly.values;
  const n = v.length;

  // a) Lo que ha pasado en el último mes.
  const back = Math.min(4, n - 1);
  const weekly = (Math.pow(v[n - 1]! / v[n - 1 - back]!, 1 / back) - 1) * 100;
  if (Math.abs(weekly) < 0.25) {
    out.push("El precio se ha mantenido casi quieto en el último mes.");
  } else {
    out.push(`El precio viene ${weekly > 0 ? "subiendo" : "bajando"} ${pct(weekly)} % por semana en el último mes.`);
  }

  // b) Temporada (solo si hay índices y el efecto en el horizonte es notable).
  if (c.factors) {
    const nowW = c.lastWeek;
    const endW = c.originWeek + c.points.length;
    let extW = nowW;
    let extF = factorAt(c.factors, nowW);
    const f0 = extF;
    const endF = factorAt(c.factors, endW);
    const up = endF >= f0;
    for (let w = nowW + 1; w <= endW; w++) {
      const f = factorAt(c.factors, w);
      if (up ? f > extF : f < extF) {
        extF = f;
        extW = w;
      }
    }
    const effect = (extF / f0 - 1) * 100;
    if (Math.abs(effect) >= 1) {
      const m1 = MONTHS[monthOfWeek(nowW)]!;
      const m2 = MONTHS[monthOfWeek(extW)]!;
      const rango = m1 === m2 ? `en ${m1}` : `entre ${m1} y ${m2}`;
      out.push(
        effect > 0
          ? `Normalmente ${rango} el arroz sube cerca de ${pct(effect)} % porque hay menos cosecha.`
          : `Normalmente ${rango} el arroz baja cerca de ${pct(effect)} % porque llega la cosecha.`,
      );
    }
  }

  // c) Paddy (indicador adelantado).
  if (c.lead) {
    const lw = Math.min(c.lead.lastWeek, c.originWeek);
    const span = c.lead.lag;
    const now = c.lead.levels.get(lw);
    const before = c.lead.levels.get(lw - span);
    if (now !== undefined && before !== undefined && before > 0) {
      const ch = (now / before - 1) * 100;
      const semanas = span === 1 ? "la última semana" : `las últimas ${span} semanas`;
      if (Math.abs(ch) >= 1) {
        out.push(
          `El paddy ${ch > 0 ? "subió" : "bajó"} ${pct(ch)} % en ${semanas}; eso suele llegar a este precio en unas ${c.lead.lag} semanas.`,
        );
      } else {
        out.push(`El paddy se ha mantenido estable en ${semanas}, así que no esperamos empujones por ese lado.`);
      }
    }
  }

  // d) Lo que esperamos.
  const endDate = fechaLarga(weekOfIso(c.points[c.points.length - 1]!.date));
  if (c.trend === "STABLE") {
    out.push(`Esperamos que el precio se mantenga estable (cambio de ${pct(c.changePct)} %) hasta la semana del ${endDate}.`);
  } else {
    const verbo = c.trend === "UP" ? "suba" : "baje";
    out.push(`Esperamos que ${verbo} alrededor de ${pct(c.changePct)} % hacia la semana del ${endDate}.`);
    if (c.expectedDate && c.expectedDate !== c.points[c.points.length - 1]!.date) {
      out.push(
        `El cambio de más de ${pct(c.threshold, 0)} % se empezaría a notar desde la semana del ${fechaLarga(weekOfIso(c.expectedDate))}.`,
      );
    }
  }

  // e) Pico intermedio (sube y luego baja).
  const peakPct = ((c.peak.price - c.currentPrice) / c.currentPrice) * 100;
  if (c.trend !== "UP" && peakPct >= c.threshold && out.length < 5) {
    out.push(`El punto más alto sería cerca de ${pesos(c.peak.price)} la semana del ${fechaLarga(weekOfIso(c.peak.date))}.`);
  }

  // f) Advertencia de confianza baja.
  if (c.confidence < 0.5 && out.length < 5) {
    out.push(
      c.weeks < SEASONAL_MIN_WEEKS
        ? "Tómelo con cuidado: todavía tenemos poco historial de este precio."
        : "Tómelo con cuidado: este precio ha cambiado mucho y es difícil de anticipar.",
    );
  }

  return out.slice(0, 5);
}
