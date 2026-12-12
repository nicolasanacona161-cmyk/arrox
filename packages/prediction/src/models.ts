import { monthOfWeek, monthPosition } from "./calendar";
import { clamp, linearFit, mean } from "./math";

export const SEASONAL_MIN_WEEKS = 52;
const LINEAR_WINDOW = 12;
const ALPHAS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const BETAS = [0.01, 0.05, 0.1, 0.2, 0.3];
const PHIS = [0.8, 0.85, 0.9, 0.95, 0.98];
const MOMENTUM_MIN_OBS = 6;

export const MODEL_NAMES = ["holt-damped", "seasonal", "linear", "naive", "momentum"] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

interface HoltFit {
  level: number;
  trend: number;
  phi: number;
  relRmse: number;
}

export interface ModelRun {
  forecasts: Record<ModelName, number[]>;
  factors: number[] | null;
  relRmse: number;
}

/** Índice mensual = precio / media móvil centrada 2x52 semanas, promediado por mes y normalizado a media 1. */
function seasonalFactors(values: number[], start: number): number[] | null {
  const n = values.length;
  if (n < SEASONAL_MIN_WEEKS) return null;
  const half = 26;
  const sums = new Array<number>(12).fill(0);
  const counts = new Array<number>(12).fill(0);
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

/** Interpola entre centros de mes para que el factor no salte al cambiar de mes. */
export function factorAt(factors: number[] | null, week: number): number {
  if (!factors) return 1;
  const pos = monthPosition(week) - 0.5;
  const lo = Math.floor(pos);
  const frac = pos - lo;
  const a = factors[(lo + 12) % 12]!;
  const b = factors[(lo + 1 + 12) % 12]!;
  return a + (b - a) * frac;
}

/** Holt con tendencia amortiguada; elige (alpha, beta, phi) por rejilla minimizando el SSE a 1 paso. */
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

/**
 * Inercia: el último cambio entre datos reales se prolonga y se va apagando. El factor de apagado (phi) es la
 * autocorrelación de los cambios observados, entre 0 y 0,9. Trabaja sobre los datos reales, no sobre las semanas
 * interpoladas, y devuelve el camino semana a semana.
 */
function momentumForecast(values: number[], observed: boolean[], H: number): number[] {
  const idx: number[] = [];
  observed.forEach((o, i) => o && idx.push(i));
  const last = values[values.length - 1]!;
  if (idx.length < MOMENTUM_MIN_OBS) return new Array<number>(H).fill(last);
  const changes: number[] = [];
  const gaps: number[] = [];
  for (let j = 1; j < idx.length; j++) {
    changes.push(Math.log(values[idx[j]!]! / values[idx[j - 1]!]!));
    gaps.push(idx[j]! - idx[j - 1]!);
  }
  let sxy = 0;
  let sxx = 0;
  for (let j = 1; j < changes.length; j++) {
    sxy += changes[j - 1]! * changes[j]!;
    sxx += changes[j - 1]! ** 2;
  }
  const phi = clamp(sxx > 0 ? sxy / sxx : 0, 0, 0.9);
  const spacing = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  const lastChange = changes[changes.length - 1]!;
  const out: number[] = [];
  for (let h = 1; h <= H; h++) {
    const q = h / spacing;
    const cum = phi > 0 ? (lastChange * phi * (1 - phi ** q)) / (1 - phi) : 0;
    out.push(last * Math.exp(cum));
  }
  return out;
}

/** Ajusta los cinco modelos (el ingenuo es "el precio no cambia") y pronostica `H` pasos; con estacionalidad, Holt y la regresión usan la serie desestacionalizada. */
export function runModels(values: number[], start: number, H: number, observed?: boolean[]): ModelRun {
  const n = values.length;
  const factors = seasonalFactors(values, start);
  const d = values.map((v, i) => v / factorAt(factors, start + i));
  const holt = fitHolt(d);
  const lin = linearFit(d.slice(-LINEAR_WINDOW));
  const linN = Math.min(LINEAR_WINDOW, n);
  // Sin índices estacionales este modelo es el ingenuo (último valor).
  const level = factors ? mean(d.slice(-4)) : d[n - 1]!;
  const floor = values[n - 1]! * 0.05;
  const out: Record<ModelName, number[]> = {
    "holt-damped": [],
    seasonal: [],
    linear: [],
    naive: [],
    momentum: momentumForecast(values, observed ?? values.map(() => true), H),
  };
  for (let h = 1; h <= H; h++) {
    const s = factorAt(factors, start + n - 1 + h);
    out["holt-damped"].push(Math.max(floor, holtForecast(holt, h) * s));
    out.seasonal.push(Math.max(floor, level * s));
    out.linear.push(Math.max(floor, (lin.a + lin.b * (linN - 1 + h)) * s));
    out.naive.push(values[n - 1]!);
  }
  return { forecasts: out, factors, relRmse: holt.relRmse };
}
