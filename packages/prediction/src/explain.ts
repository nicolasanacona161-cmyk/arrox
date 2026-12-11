import type { Trend } from "@arrox/shared";
import { fechaLarga, MONTHS, monthOfWeek, weekIndexOf } from "./calendar";
import type { LeadSignal } from "./lead";
import type { KnownPlanting } from "./planting";
import { factorAt, SEASONAL_MIN_WEEKS } from "./models";
import type { WeeklySeries } from "./series";
import type { ForecastPoint } from "./types";

export interface ExplainCtx {
  weekly: WeeklySeries;
  factors: number[] | null;
  lead: LeadSignal | null;
  /** Último semestre de siembra conocido, solo si la siembra pasó el examen. */
  planting: KnownPlanting | null;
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

/** 1.234 → "1,2" */
function pct(n: number, decimals = 1): string {
  return Math.abs(n).toFixed(decimals).replace(".", ",");
}

/** 165500 → "$165.500" */
function pesos(n: number): string {
  return (
    "$" +
    Math.round(n)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  );
}

/** "2026-I" → "el primer semestre de 2026" */
function periodoLargo(period: string): string {
  const m = /^(\d{4})-(I{1,2})$/.exec(period);
  if (!m) return period;
  return `el ${m[2] === "I" ? "primer" : "segundo"} semestre de ${m[1]}`;
}

/** De 2 a 5 frases cortas, sin jerga, para el tendero. */
export function buildExplanation(c: ExplainCtx): string[] {
  const out: string[] = [];
  const v = c.weekly.values;
  const n = v.length;
  const lastPoint = c.points[c.points.length - 1]!;

  const back = Math.min(4, n - 1);
  const weekly = (Math.pow(v[n - 1]! / v[n - 1 - back]!, 1 / back) - 1) * 100;
  if (Math.abs(weekly) < 0.25) {
    out.push("El precio se ha mantenido casi quieto en el último mes.");
  } else {
    out.push(`El precio viene ${weekly > 0 ? "subiendo" : "bajando"} ${pct(weekly)} % por semana en el último mes.`);
  }

  if (c.factors) {
    const nowW = c.lastWeek;
    const endW = c.originWeek + c.points.length;
    let extW = nowW;
    let extF = factorAt(c.factors, nowW);
    const f0 = extF;
    const up = factorAt(c.factors, endW) >= f0;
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

  if (c.planting && Math.abs(c.planting.changePct) >= 3) {
    const p = c.planting;
    const fuente = p.official ? "según el DANE" : "según la intención de siembra";
    const sem = periodoLargo(p.period);
    out.push(
      p.changePct < 0
        ? `En ${sem} se sembró ${pct(p.changePct, 0)} % menos arroz que un año antes (${fuente}): menos cosecha suele empujar el precio hacia arriba.`
        : `En ${sem} se sembró ${pct(p.changePct, 0)} % más arroz que un año antes (${fuente}): más cosecha suele frenar el precio.`,
    );
  }

  const endDate = fechaLarga(weekIndexOf(lastPoint.date));
  if (c.trend === "STABLE") {
    out.push(
      `Esperamos que el precio se mantenga estable (cambio de ${pct(c.changePct)} %) hasta la semana del ${endDate}.`,
    );
  } else {
    const verbo = c.trend === "UP" ? "suba" : "baje";
    out.push(`Esperamos que ${verbo} alrededor de ${pct(c.changePct)} % hacia la semana del ${endDate}.`);
    if (c.expectedDate && c.expectedDate !== lastPoint.date) {
      out.push(
        `El cambio de más de ${pct(c.threshold, 0)} % se empezaría a notar desde la semana del ${fechaLarga(weekIndexOf(c.expectedDate))}.`,
      );
    }
  }

  const peakPct = ((c.peak.price - c.currentPrice) / c.currentPrice) * 100;
  if (c.trend !== "UP" && peakPct >= c.threshold && out.length < 5) {
    out.push(
      `El punto más alto sería cerca de ${pesos(c.peak.price)} la semana del ${fechaLarga(weekIndexOf(c.peak.date))}.`,
    );
  }

  if (c.confidence < 0.5 && out.length < 5) {
    out.push(
      c.weeks < SEASONAL_MIN_WEEKS
        ? "Tómelo con cuidado: todavía tenemos poco historial de este precio."
        : "Tómelo con cuidado: este precio ha cambiado mucho y es difícil de anticipar.",
    );
  }

  return out.slice(0, 5);
}
