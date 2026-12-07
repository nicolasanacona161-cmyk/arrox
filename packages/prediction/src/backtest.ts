import { clamp } from "./math";
import { MODEL_NAMES, runModels, type ModelName } from "./models";

const MIN_TRAIN = 6;
const TARGET_WINDOWS = 10;
const MAX_WINDOWS = 12;

export interface BacktestWindow {
  /** Índice del último punto de entrenamiento. */
  origin: number;
  actual: number[];
  forecasts: Record<ModelName, number[]>;
}

/** Backtest con origen rodante sobre las últimas ventanas disponibles. */
export function backtest(values: number[], start: number, H: number): BacktestWindow[] {
  const n = values.length;
  const hb = clamp(n - MIN_TRAIN + 1 - TARGET_WINDOWS, 1, H);
  const k = Math.min(MAX_WINDOWS, n - hb - MIN_TRAIN + 1);
  const windows: BacktestWindow[] = [];
  for (let o = n - 1 - hb - k + 1; o <= n - 1 - hb; o++) {
    if (o < MIN_TRAIN - 1) continue;
    const run = runModels(values.slice(0, o + 1), start, hb);
    windows.push({ origin: o, actual: values.slice(o + 1, o + 1 + hb), forecasts: run.forecasts });
  }
  return windows;
}

export function mapeOf(windows: BacktestWindow[], pick: (w: BacktestWindow) => number[]): number {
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

export function combine(forecasts: Record<ModelName, number[]>, weights: Record<ModelName, number>): number[] {
  const len = forecasts["holt-damped"].length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const m of MODEL_NAMES) s += weights[m] * forecasts[m][i]!;
    out.push(s);
  }
  return out;
}
