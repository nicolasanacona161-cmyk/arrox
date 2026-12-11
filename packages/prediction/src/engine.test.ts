import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastProduct } from "./engine";
import { InsufficientDataError, type Observation, type ProductForecast } from "./types";

const DAY = 86_400_000;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function iso(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

function weekly(lastMonday: string, weeks: number, price: (w: number, date: Date) => number): Observation[] {
  const end = Date.parse(lastMonday + "T00:00:00Z");
  const out: Observation[] = [];
  for (let w = 0; w < weeks; w++) {
    const ms = end - (weeks - 1 - w) * 7 * DAY;
    out.push({ date: iso(ms), priceCop: Math.round(price(w, new Date(ms))) });
  }
  return out;
}

function checkInvariants(f: ProductForecast, horizon: number) {
  assert.equal(f.series.length, horizon);
  let prev: number | null = null;
  for (const p of f.series) {
    for (const v of [p.price, p.lower, p.upper]) assert.ok(Number.isFinite(v), "sin NaN");
    assert.ok(p.lower >= 0, "lower no negativo");
    assert.ok(p.lower <= p.price && p.price <= p.upper, `lower ≤ price ≤ upper en ${p.date}`);
    const d = new Date(p.date + "T00:00:00Z");
    assert.equal(d.getUTCDay(), 1, `${p.date} es lunes`);
    if (prev !== null) assert.equal(d.getTime() - prev, 7 * DAY, "semanas consecutivas");
    prev = d.getTime();
  }
  for (const v of [
    f.currentPrice,
    f.predictedPrice,
    f.peakPrice,
    f.changePct,
    f.confidence,
    f.lowerBound,
    f.upperBound,
  ]) {
    assert.ok(Number.isFinite(v));
  }
  assert.ok(f.confidence >= 0.2 && f.confidence <= 0.95);
  assert.ok(f.explanation.length >= 2 && f.explanation.length <= 5, "2 a 5 frases");
  assert.equal(f.predictedPrice, f.series[horizon - 1]!.price);
}

test("serie plana ⇒ STABLE", () => {
  const r = rng(1);
  const s = weekly("2026-11-30", 30, () => 160_000 * (1 + (r() - 0.5) * 0.004));
  const f = forecastProduct(s, { horizonWeeks: 8 });
  checkInvariants(f, 8);
  assert.equal(f.trend, "STABLE");
  assert.equal(f.expectedDate, null);
  assert.ok(Math.abs(f.changePct) < 2);
  assert.equal(f.diagnostics.paddyLagWeeks, null);
});

test("tendencia lineal al alza ⇒ UP con expectedDate", () => {
  const s = weekly("2026-11-30", 40, (w) => 150_000 + 800 * w);
  const f = forecastProduct(s, { horizonWeeks: 8 });
  checkInvariants(f, 8);
  assert.equal(f.trend, "UP");
  assert.ok(f.changePct > 2);
  assert.ok(f.expectedDate, "expectedDate definido");
  assert.ok(f.expectedDate! > "2026-11-30" && f.expectedDate! <= f.series[7]!.date);
  assert.equal(f.series[0]!.date, "2026-12-07");
  assert.ok(!f.method.includes("estacional"));
  assert.ok(f.diagnostics.backtestMape !== null && f.diagnostics.backtestMape < 0.02);
});

test("tendencia a la baja ⇒ DOWN y pico en la primera semana", () => {
  const s = weekly("2026-11-30", 30, (w) => 200_000 - 1500 * w);
  const f = forecastProduct(s, { horizonWeeks: 6 });
  checkInvariants(f, 6);
  assert.equal(f.trend, "DOWN");
  assert.equal(f.peakDate, f.series[0]!.date);
});

test("datos insuficientes ⇒ InsufficientDataError", () => {
  const s = weekly("2026-11-30", 7, () => 150_000);
  assert.throws(() => forecastProduct(s, { horizonWeeks: 4 }), InsufficientDataError);
  assert.throws(() => forecastProduct([], { horizonWeeks: 4 }), InsufficientDataError);
  const ok = forecastProduct(
    weekly("2026-11-30", 8, () => 150_000),
    { horizonWeeks: 4 },
  );
  checkInvariants(ok, 4);
});

test("serie mensual (como la del DANE) se interpola semana a semana", () => {
  const obs: Observation[] = [];
  for (let m = 0; m < 36; m++) {
    const d = new Date(Date.UTC(2023, 11 + m, 1));
    obs.push({ date: d.toISOString().slice(0, 10), priceCop: 160_000 + 1500 * m + (m % 12 < 3 ? 4000 : 0) });
  }
  const f = forecastProduct(obs, { horizonWeeks: 8 });
  checkInvariants(f, 8);
  assert.ok(f.diagnostics.weeksOfHistory > 140, "usa los 3 años, no solo el último mes");
});

test("hueco largo (> 4 semanas) corta la serie y no inventa datos", () => {
  const viejo = weekly("2026-06-01", 20, () => 100_000);
  const nuevo = weekly("2026-11-30", 6, () => 150_000);
  assert.throws(() => forecastProduct([...viejo, ...nuevo], { horizonWeeks: 4 }), InsufficientDataError);
});

test("fechas irregulares, duplicadas y desordenadas", () => {
  const obs: Observation[] = [];
  const start = Date.parse("2026-05-04T00:00:00Z");
  for (let w = 0; w < 30; w++) {
    if (w === 10 || w === 11) continue;
    const base = 160_000 + 300 * w;
    const day = (w * 3) % 6;
    obs.push({ date: iso(start + (w * 7 + day) * DAY), priceCop: base - 1000 });
    if (w % 3 === 0) obs.push({ date: iso(start + (w * 7 + 6) * DAY), priceCop: base });
  }
  // Duplicado exacto de la última fecha: gana el último en llegar.
  const lastDate = obs.reduce((m, o) => (o.date > m ? o.date : m), "");
  obs.push({ date: lastDate, priceCop: 171_234 });
  obs.reverse();
  obs.push({ date: lastDate, priceCop: 171_000 });
  const f = forecastProduct(obs, { horizonWeeks: 6 });
  checkInvariants(f, 6);
  assert.equal(f.currentPrice, 171_000, "currentPrice = último precio real");
  assert.equal(f.diagnostics.weeksOfHistory, 30);
  assert.equal(f.diagnostics.observations, obs.length);
});

test("asOf ignora datos posteriores y pronostica desde esa semana", () => {
  const s = weekly("2026-11-30", 40, (w) => 150_000 + 500 * w);
  const f = forecastProduct(s, { horizonWeeks: 4, asOf: "2026-10-15" });
  checkInvariants(f, 4);
  assert.equal(f.series[0]!.date, "2026-10-19");
  assert.ok(f.currentPrice < 150_000 + 500 * 39);
});

test("estacionalidad sintética de 2 años ⇒ predice la subida de enero–marzo", () => {
  const SEASON = [1.06, 1.1, 1.09, 1.03, 1.0, 0.98, 0.96, 0.95, 0.96, 0.97, 0.96, 0.93];
  const r = rng(7);
  const s = weekly("2026-12-14", 104, (_w, d) => 150_000 * SEASON[d.getUTCMonth()]! * (1 + (r() - 0.5) * 0.006));
  const f = forecastProduct(s, { horizonWeeks: 12 });
  checkInvariants(f, 12);
  assert.ok(f.method.includes("estacional"), f.method);
  assert.equal(f.trend, "UP", `${f.changePct}% ${f.method}`);
  const peakMonth = new Date(f.peakDate! + "T00:00:00Z").getUTCMonth();
  assert.ok(peakMonth >= 0 && peakMonth <= 2, `pico en ene–mar (${f.peakDate})`);
  assert.ok(
    f.explanation.some((e) => e.includes("Normalmente")),
    f.explanation.join(" | "),
  );
});

test("paddy adelantado 4 semanas ⇒ detecta rezago ≈ 4", () => {
  const r = rng(42);
  const idx: number[] = [];
  let level = 1;
  for (let w = 0; w < 90; w++) {
    level *= 1 + (r() - 0.5) * 0.04;
    idx.push(level);
  }
  for (let w = 86; w < 90; w++) idx[w] = idx[w - 1]! * 1.02;
  const paddy = weekly("2026-11-30", 90, (w) => 1_500_000 * idx[w]!);
  const product = weekly("2026-11-30", 90, (w) => 160_000 * idx[Math.max(0, w - 4)]! * (1 + (r() - 0.5) * 0.004));
  const f = forecastProduct(product, { horizonWeeks: 8, leadingIndicator: paddy });
  checkInvariants(f, 8);
  assert.ok(f.diagnostics.paddyLagWeeks !== null, f.method);
  assert.ok(Math.abs(f.diagnostics.paddyLagWeeks! - 4) <= 1, `lag ${f.diagnostics.paddyLagWeeks}`);
  assert.ok(f.method.includes("paddy-lag"));
  assert.ok(
    f.explanation.some((e) => e.includes("paddy")),
    f.explanation.join(" | "),
  );
  assert.equal(f.trend, "UP", "el salto del paddy debe empujar el precio");
});

test("indicador sin relación ⇒ paddyLagWeeks null", () => {
  const r1 = rng(3);
  const r2 = rng(99);
  const product = weekly("2026-11-30", 60, () => 160_000 * (1 + (r1() - 0.5) * 0.02));
  const ruido = weekly("2026-11-30", 60, () => 1_500_000 * (1 + (r2() - 0.5) * 0.05));
  const f = forecastProduct(product, { horizonWeeks: 6, leadingIndicator: ruido });
  checkInvariants(f, 6);
  assert.equal(f.diagnostics.paddyLagWeeks, null);
});

test("determinístico y con redondeo comercial", () => {
  const s = weekly("2026-11-30", 60, (w) => 1_500_000 + 3000 * w + (w % 5) * 2000);
  const a = forecastProduct(s, { horizonWeeks: 10 });
  const b = forecastProduct(s, { horizonWeeks: 10 });
  assert.deepEqual(a, b);
  checkInvariants(a, 10);
  for (const p of a.series) assert.equal(p.price % 1000, 0, "precios ≥ 500.000 en múltiplos de 1.000");
  const small = forecastProduct(
    weekly("2026-11-30", 20, (w) => 51_000 + 37 * w),
    { horizonWeeks: 3 },
  );
  for (const p of small.series) assert.equal(p.price % 50, 0, "precios < 500.000 en múltiplos de 50");
});

function monthly(months: number, price: (m: number) => number): Observation[] {
  return Array.from({ length: months }, (_, m) => ({
    date: new Date(Date.UTC(2014, m, 15)).toISOString().slice(0, 10),
    priceCop: Math.round(price(m)),
  }));
}

test("camino aleatorio ⇒ en el backtest nunca queda peor que 'el precio no cambia'", () => {
  const r = rng(11);
  let p = 150_000;
  const s = monthly(120, () => (p *= 1 + (r() - 0.5) * 0.06));
  const f = forecastProduct(s, { horizonWeeks: 12 });
  checkInvariants(f, 12);
  assert.ok(f.diagnostics.backtestMape !== null && f.diagnostics.naiveMape !== null);
  assert.ok(f.diagnostics.backtestMape! <= f.diagnostics.naiveMape!, f.method);
  assert.ok(f.diagnostics.directionTests >= 6, "la confianza sale de pruebas reales");
});

test("cambios mensuales con inercia ⇒ usa el modelo de inercia", () => {
  const r = rng(5);
  let p = 150_000;
  let change = 0;
  const s = monthly(120, () => {
    change = 0.7 * change + (r() - 0.5) * 0.04;
    return (p *= Math.exp(change));
  });
  const f = forecastProduct(s, { horizonWeeks: 12 });
  checkInvariants(f, 12);
  assert.ok(f.method.includes("momentum"), f.method);
  assert.ok(f.diagnostics.backtestMape! < f.diagnostics.naiveMape!, "mejora a 'no cambia'");
});

/** Siembra semestral sintética: cada dato se publica en agosto o febrero y mueve el precio en los 6 meses siguientes. */
function plantingWorld(effect: number, seed: number) {
  const r = rng(seed);
  const estimates: { period: string; publishedAt: string; changePct: number }[] = [];
  for (let y = 2014; y <= 2023; y++) {
    estimates.push({ period: `${y}-I`, publishedAt: `${y}-08-10`, changePct: (r() - 0.5) * 50 });
    estimates.push({ period: `${y}-II`, publishedAt: `${y + 1}-02-10`, changePct: (r() - 0.5) * 50 });
  }
  let noise = 0;
  const s = monthly(120, (m) => {
    const ms = Date.UTC(2014, m, 15);
    noise += (r() - 0.5) * 0.03;
    let eff = 0;
    for (const e of estimates) {
      const weeks = (ms - Date.parse(e.publishedAt + "T00:00:00Z")) / (7 * DAY);
      eff += effect * Math.log(1 + e.changePct / 100) * Math.min(1, Math.max(0, weeks / 26));
    }
    return 150_000 * Math.exp(noise + eff);
  });
  return { s, estimates };
}

test("menos siembra ⇒ precio más alto: el motor mide el efecto y lo usa", () => {
  const { s, estimates } = plantingWorld(-0.6, 21);
  const f = forecastProduct(s, { horizonWeeks: 12, planting: estimates });
  checkInvariants(f, 12);
  assert.ok(f.method.endsWith("+siembra"), f.method);
  assert.ok(
    f.diagnostics.plantingBeta! < -0.3 && f.diagnostics.plantingBeta! >= -1,
    String(f.diagnostics.plantingBeta),
  );
  const sin = forecastProduct(s, { horizonWeeks: 12 });
  assert.ok(f.diagnostics.backtestMape! < sin.diagnostics.backtestMape!, "baja el error del backtest");
});

test("siembra sin relación con el precio ⇒ no se usa", () => {
  const { s } = plantingWorld(-0.6, 21);
  const { estimates } = plantingWorld(-0.6, 99);
  const f = forecastProduct(s, { horizonWeeks: 12, planting: estimates });
  assert.equal(f.diagnostics.plantingBeta, null);
  assert.ok(!f.method.includes("siembra"), f.method);
});

test("un dato de siembra publicado después de asOf no se usa", () => {
  const { s, estimates } = plantingWorld(-0.6, 21);
  const late = estimates.map((e) => ({ ...e, publishedAt: "2030-01-01" }));
  const f = forecastProduct(s, { horizonWeeks: 12, planting: late });
  assert.equal(f.diagnostics.plantingBeta, null);
});
