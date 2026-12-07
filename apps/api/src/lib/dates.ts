/**
 * Utilidades de fechas. Las fechas de día (`@db.Date`) se manejan como medianoche UTC y se
 * exponen como "YYYY-MM-DD". "Hoy" se calcula en hora de Colombia (America/Bogota, UTC-5).
 */
export const DAY_MS = 86_400_000;
const TZ = "America/Bogota";

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDate(s: string): Date {
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`Fecha inválida: ${s}`);
  return d;
}

/** Fecha de hoy en Colombia como "YYYY-MM-DD". */
export function todayIsoDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

export function addIsoDays(s: string, days: number): string {
  return toIsoDate(addDays(parseIsoDate(s), days));
}

/** Lunes de la semana de una fecha de día (UTC). */
export function mondayOf(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() - day + 1);
  return x;
}

export function maxDate(...dates: (Date | null | undefined)[]): Date {
  let best = 0;
  for (const d of dates) if (d && d.getTime() > best) best = d.getTime();
  return new Date(best);
}

/** "2027-01-12" → "12 de enero" (o "12 de enero de 2027" con year=true). */
export function formatDayEs(iso: string, year = false): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    ...(year ? { year: "numeric" } : {}),
  }).format(parseIsoDate(iso));
}

/** "YYYYMMDD" de una fecha (UTC), usado en referencias de pago. */
export function compactDate(d: Date): string {
  return toIsoDate(d).replaceAll("-", "");
}

export function daysBetweenCeil(from: Date, to: Date): number {
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}
