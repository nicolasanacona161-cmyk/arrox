import { MODEL_NAMES, runModels, type ModelName } from "./models";

const MIN_TRAIN = 6;
const MAX_WINDOWS = 36;
/** Las pruebas se reparten en los últimos ~3 años: más atrás el mercado era otro. */
const LOOKBACK_WEEKS = 156;
const WEIGHT_STEP = 0.1;
/** Los modelos solo se apartan de "el precio no cambia" si mejoran su error al menos un 2 %. */
const MIN_GAIN_OVER_NAIVE = 0.05;
/** "No cambia" e inercia siempre compiten; los modelos de tendencia y temporada solo si, solos, mejoran un 5 %. */
const BASE_MODELS: readonly ModelName[] = ["naive", "momentum"];
const MIN_GAIN_TO_ENTER = 0.05;

export interface BacktestWindow {
  /** Índice del último punto de entrenamiento (siempre una semana con dato real). */
  origin: number;
  /** Pasos (1 = semana siguiente) cuyo valor real se conoce. Las semanas interpoladas no cuentan. */
  steps: number[];
  actual: number[];
  /** Pronóstico de cada modelo, paso a paso, para todo el horizonte. */
  forecasts: Record<ModelName, number[]>;
}

/** Pruebas con origen rodante: se predice desde semanas pasadas y se compara solo contra datos reales. */
export function backtest(values: number[], observed: boolean[], start: number, H: number): BacktestWindow[] {
  const n = values.length;
  const candidates: number[] = [];
  for (let o = Math.max(MIN_TRAIN - 1, n - 1 - LOOKBACK_WEEKS); o <= n - 2; o++) {
    if (!observed[o]) continue;
    let hasTarget = false;
    for (let j = 1; j <= H && o + j < n; j++) if (observed[o + j]) hasTarget = true;
    if (hasTarget) candidates.push(o);
  }
  const picked =
    candidates.length <= MAX_WINDOWS
      ? candidates
      : Array.from(
          { length: MAX_WINDOWS },
          (_, i) => candidates[Math.round((i * (candidates.length - 1)) / (MAX_WINDOWS - 1))]!,
        );

  const windows: BacktestWindow[] = [];
  for (const o of new Set(picked)) {
    const steps: number[] = [];
    const actual: number[] = [];
    for (let j = 1; j <= H && o + j < n; j++) {
      if (observed[o + j]) {
        steps.push(j);
        actual.push(values[o + j]!);
      }
    }
    windows.push({
      origin: o,
      steps,
      actual,
      forecasts: runModels(values.slice(0, o + 1), start, H, observed.slice(0, o + 1)).forecasts,
    });
  }
  return windows;
}

/** Errores relativos (real − pronóstico) / pronóstico de un camino, con el paso al que corresponden. */
export function errorsOf(
  windows: BacktestWindow[],
  pick: (w: BacktestWindow) => number[],
): { e: number; step: number }[] {
  const out: { e: number; step: number }[] = [];
  for (const w of windows) {
    const f = pick(w);
    w.steps.forEach((step, i) => {
      const fc = f[step - 1]!;
      if (fc > 0) out.push({ e: (w.actual[i]! - fc) / fc, step });
    });
  }
  return out;
}

export function mapeOf(windows: BacktestWindow[], pick: (w: BacktestWindow) => number[]): number {
  let sum = 0;
  let count = 0;
  for (const w of windows) {
    const f = pick(w);
    w.steps.forEach((step, i) => {
      const a = w.actual[i]!;
      if (a > 0) {
        sum += Math.abs(a - f[step - 1]!) / a;
        count++;
      }
    });
  }
  return count ? sum / count : NaN;
}

export function combine(forecasts: Record<ModelName, number[]>, weights: Record<ModelName, number>): number[] {
  const len = forecasts.naive.length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const m of MODEL_NAMES) s += weights[m] * forecasts[m][i]!;
    out.push(s);
  }
  return out;
}

const zeroWeights = (): Record<ModelName, number> =>
  Object.fromEntries(MODEL_NAMES.map((m) => [m, 0])) as Record<ModelName, number>;

/** Todas las combinaciones de pesos (múltiplos de 0,1 que suman 1) entre los modelos dados. */
function* simplex(models: ModelName[], left = Math.round(1 / WEIGHT_STEP)): Generator<Record<ModelName, number>> {
  const [first, ...rest] = models;
  if (!first) return;
  if (rest.length === 0) {
    const w = zeroWeights();
    w[first] = left * WEIGHT_STEP;
    yield w;
    return;
  }
  for (let k = 0; k <= left; k++) {
    for (const w of simplex(rest, left - k)) {
      w[first] = k * WEIGHT_STEP;
      yield w;
    }
  }
}

/**
 * Pesos que minimizan el error del backtest. "El precio no cambia" es una de las combinaciones posibles,
 * así que el resultado nunca queda peor que esa opción en las pruebas.
 */
export function fitWeights(
  windows: BacktestWindow[],
  models: ModelName[],
): { weights: Record<ModelName, number>; mape: number; naiveMape: number } {
  const naive = zeroWeights();
  naive.naive = 1;
  const naiveMape = mapeOf(windows, (w) => w.forecasts.naive);
  if (!Number.isFinite(naiveMape)) return { weights: naive, mape: NaN, naiveMape };
  const candidates = models.filter(
    (m) => BASE_MODELS.includes(m) || mapeOf(windows, (x) => x.forecasts[m]) <= naiveMape * (1 - MIN_GAIN_TO_ENTER),
  );
  let best = { weights: naive, mape: naiveMape };
  for (const w of simplex(candidates)) {
    const mape = mapeOf(windows, (x) => combine(x.forecasts, w));
    if (mape < best.mape - 1e-12) best = { weights: { ...w }, mape };
  }
  if (best.mape > naiveMape * (1 - MIN_GAIN_OVER_NAIVE)) return { weights: naive, mape: naiveMape, naiveMape };
  return { ...best, naiveMape };
}

/** Cuantil 80 % de |error| / √paso: con él, el rango de 80 % se ensancha como √semanas. */
export function intervalScale(errors: { e: number; step: number }[]): number | null {
  if (errors.length < 8) return null;
  const scaled = errors.map((x) => Math.abs(x.e) / Math.sqrt(x.step)).sort((a, b) => a - b);
  return scaled[Math.min(scaled.length - 1, Math.ceil(0.8 * scaled.length) - 1)]!;
}

/** Cuántas veces acertó si subía, bajaba o se mantenía, comparando el último dato real de cada prueba. */
export function directionHits(
  windows: BacktestWindow[],
  pick: (w: BacktestWindow) => number[],
  values: number[],
  threshold: number,
): { hits: number; total: number } {
  const cls = (pct: number) => (pct >= threshold ? 1 : pct <= -threshold ? -1 : 0);
  let hits = 0;
  let total = 0;
  for (const w of windows) {
    if (w.steps.length === 0) continue;
    const i = w.steps.length - 1;
    const step = w.steps[i]!;
    const base = values[w.origin]!;
    const real = ((w.actual[i]! - base) / base) * 100;
    const fc = ((pick(w)[step - 1]! - base) / base) * 100;
    total++;
    if (cls(real) === cls(fc)) hits++;
  }
  return { hits, total };
}
