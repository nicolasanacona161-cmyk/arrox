import { clamp, correlation, mean } from "./math";
import { MIN_WEEKS, type WeeklySeries } from "./series";

const MAX_LAG = 10;
const MIN_LAG_CORR = 0.3;
const MIN_LAG_PAIRS = 16;

export interface LeadSignal {
  lag: number;
  corr: number;
  /** Fracción (0..1) del cambio del indicador que llega al producto. */
  beta: number;
  /** Cambio % semanal del indicador, por semana. */
  returns: Map<number, number>;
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

/** Rezago 1..10 con mayor correlación positiva entre cambios semanales; beta por regresión simple. */
export function estimateLead(target: WeeklySeries, lead: WeeklySeries): LeadSignal | null {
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
  // Con pocos datos exige más que 0,3 (~2,5/√pares) porque se prueban 10 rezagos.
  if (!best || best.corr <= Math.max(MIN_LAG_CORR, 2.5 / Math.sqrt(best.xs.length))) return null;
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

/** Mezcla el camino del modelo con el implícito por el indicador (solo cambios ya observados) y arrastra el desvío. */
export function applyLead(
  base: number[],
  lastWeek: number,
  lastValue: number,
  sig: LeadSignal,
  knownUntil: number,
): number[] {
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
