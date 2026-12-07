/** Formatos de fecha en español de Colombia. Las fechas YYYY-MM-DD se tratan como días (UTC) para no correrse un día. */

function parseDay(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00Z`);
  return new Date(value);
}

const dayMonth = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", timeZone: "UTC" });
const dayMonthShort = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Bogota",
});

/** "14 de marzo" */
export function fmtDayMonth(value: string | null | undefined): string {
  if (!value) return "—";
  return dayMonth.format(parseDay(value));
}
/** "14 mar" */
export function fmtShort(value: string | null | undefined): string {
  if (!value) return "—";
  return dayMonthShort.format(parseDay(value)).replace(".", "");
}
/** "14 de marzo de 2026" */
export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  return fullDate.format(parseDay(value));
}
/** Marca de tiempo ISO en hora de Bogotá. */
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return dateTime.format(new Date(value));
}

/** "hace 3 horas" */
export function fmtRelative(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "ahora mismo";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? "hora" : "horas"}`;
  const d = Math.round(h / 24);
  if (d < 30) return `hace ${d} ${d === 1 ? "día" : "días"}`;
  return fmtDate(value);
}

/** Fecha de hoy en Bogotá, YYYY-MM-DD. */
export function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos fechas YYYY-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
}

/** "1.234.567" para entradas de pesos (sin el símbolo). */
export function fmtThousands(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  return new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(Math.round(n));
}

/** Convierte "$ 1.234.567" o "1234567" a número entero (null si vacío o inválido). */
export function parseCop(text: string): number | null {
  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number.parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

export function pluralDias(n: number) {
  return `${n} ${n === 1 ? "día" : "días"}`;
}
