import { weekIndexOf } from "./calendar";
import { clamp, correlation, mean } from "./math";
import type { WeeklySeries } from "./series";
import type { PlantingEstimate } from "./types";

/** Semanas en que el efecto de una siembra termina de llegar al precio: una cosecha (~6 meses). */
export const PLANTING_RAMP_WEEKS = 26;
/** Semestres mínimos con precio antes y después para medir el efecto. */
const MIN_PLANTING_PAIRS = 8;
/** Con pocos semestres la relación tiene que ser clara: |r| > máx(0,3; 2/√pares). */
const MIN_PLANTING_CORR = 0.3;
/** Elasticidad máxima: un 10 % menos de siembra no mueve el precio más de 10 %. */
const MAX_ELASTICITY = 1;

export interface KnownPlanting {
  period: string;
  /** Semana en que se supo el primer dato del semestre (intención u oficial). */
  week: number;
  /** ln(1 + cambio) del área sembrada frente al mismo semestre del año anterior, con el último dato conocido. */
  g: number;
  changePct: number;
  official: boolean;
}

export interface PlantingSignal {
  /** Efecto (en logaritmos) de 1 unidad de g sobre el precio, ya completo; ≤ 0: menos siembra ⇒ precio más alto. */
  beta: number;
  corr: number;
  pairs: number;
  estimates: { period: string; week: number; g: number; changePct: number; official: boolean }[];
}

/** Por semestre: la primera semana en que se supo algo y el último dato conocido hasta `week`. */
export function knownPlanting(estimates: PlantingSignal["estimates"], week: number): KnownPlanting[] {
  const byPeriod = new Map<string, KnownPlanting>();
  for (const e of [...estimates].sort((a, b) => a.week - b.week)) {
    if (e.week > week) continue;
    const prev = byPeriod.get(e.period);
    byPeriod.set(e.period, { ...e, week: prev ? prev.week : e.week });
  }
  return [...byPeriod.values()].sort((a, b) => a.week - b.week);
}

export function prepareEstimates(raw: PlantingEstimate[]): PlantingSignal["estimates"] {
  const out: PlantingSignal["estimates"] = [];
  for (const e of raw ?? []) {
    if (!e || typeof e.period !== "string" || typeof e.publishedAt !== "string") continue;
    const c = Number(e.changePct);
    if (!Number.isFinite(c) || c <= -100) continue;
    let week: number;
    try {
      week = weekIndexOf(e.publishedAt);
    } catch {
      continue;
    }
    out.push({ period: e.period, week, g: Math.log(1 + c / 100), changePct: c, official: e.official !== false });
  }
  return out;
}

const ramp = (weeks: number) => clamp(weeks / PLANTING_RAMP_WEEKS, 0, 1);

/**
 * Mide, con lo que se sabía hasta `asOfWeek`, cuánto se movió el precio en las 26 semanas siguientes a cada
 * dato de siembra. Pendiente de la regresión ln(precio 26 semanas después / precio al publicarse) sobre g.
 */
export function estimatePlanting(
  target: WeeklySeries,
  estimates: PlantingSignal["estimates"],
  asOfWeek: number,
): PlantingSignal | null {
  const known = knownPlanting(estimates, asOfWeek);
  if (known.length === 0) return null;
  const valueAt = (week: number) => target.values[week - target.start];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const k of known) {
    const end = k.week + PLANTING_RAMP_WEEKS;
    if (end > asOfWeek) continue;
    const a = valueAt(k.week);
    const b = valueAt(end);
    if (a === undefined || b === undefined || a <= 0 || b <= 0) continue;
    xs.push(k.g);
    ys.push(Math.log(b / a));
  }
  if (xs.length < MIN_PLANTING_PAIRS) return null;
  const corr = correlation(xs, ys);
  if (corr >= -Math.max(MIN_PLANTING_CORR, 2 / Math.sqrt(xs.length))) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i]! - my);
    sxx += (x - mx) ** 2;
  });
  const beta = clamp(sxx > 0 ? sxy / sxx : 0, -MAX_ELASTICITY, 0);
  if (beta === 0) return null;
  return { beta, corr, pairs: xs.length, estimates };
}

/**
 * Ajusta el camino del modelo (que arranca en `fromWeek`) con lo que falta por llegar de cada siembra conocida
 * hasta `knownWeek`: efecto = β · g · (rampa(t + k − publicación) − rampa(t − publicación)).
 */
export function applyPlanting(base: number[], fromWeek: number, sig: PlantingSignal, knownWeek: number): number[] {
  const known = knownPlanting(sig.estimates, knownWeek);
  return base.map((v, i) => {
    const k = i + 1;
    let eff = 0;
    for (const p of known) eff += p.g * (ramp(fromWeek + k - p.week) - ramp(fromWeek - p.week));
    return v * Math.exp(sig.beta * eff);
  });
}
