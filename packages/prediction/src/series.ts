import { parseIsoDate, weekIndexOfMs } from "./calendar";
import type { Observation } from "./types";

export const MIN_WEEKS = 8;
/** Hasta 4 semanas seguidas sin dato se interpolan: cubre series mensuales como la del DANE-SIPSA. */
const MAX_GAP_FILL = 4;

export interface WeeklySeries {
  /** Índice de la semana del primer valor. */
  start: number;
  values: number[];
  /** true en las semanas con dato real; false en las interpoladas. */
  observed: boolean[];
}

export interface CleanObs {
  ms: number;
  order: number;
  price: number;
}

/** Descarta datos inválidos, ordena por fecha (desempata por orden de llegada) y corta en `asOfMs`. */
export function cleanObservations(obs: Observation[], asOfMs: number | null): CleanObs[] {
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

/** Último precio de cada semana; interpola huecos cortos y conserva solo el tramo continuo más reciente. */
export function toWeekly(clean: CleanObs[]): WeeklySeries {
  if (clean.length === 0) return { start: 0, values: [], observed: [] };
  const byWeek = new Map<number, number>();
  for (const o of clean) byWeek.set(weekIndexOfMs(o.ms), o.price);
  const weeks = [...byWeek.keys()].sort((a, b) => a - b);
  let firstIdx = weeks.length - 1;
  while (firstIdx > 0 && weeks[firstIdx]! - weeks[firstIdx - 1]! - 1 <= MAX_GAP_FILL) firstIdx--;
  const start = weeks[firstIdx]!;
  const values: number[] = [];
  const observed: boolean[] = [];
  for (let i = firstIdx; i < weeks.length; i++) {
    const w = weeks[i]!;
    const v = byWeek.get(w)!;
    if (i > firstIdx) {
      const prevW = weeks[i - 1]!;
      const prevV = byWeek.get(prevW)!;
      for (let g = prevW + 1; g < w; g++) {
        values.push(prevV + ((v - prevV) * (g - prevW)) / (w - prevW));
        observed.push(false);
      }
    }
    values.push(v);
    observed.push(true);
  }
  return { start, values, observed };
}
