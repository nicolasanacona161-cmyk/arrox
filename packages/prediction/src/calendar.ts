export const DAY_MS = 86_400_000;

export const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function parseIsoDate(isoDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) throw new RangeError(`Fecha inválida: ${isoDate}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Semana 0 = lunes 1970-01-05 (el 1970-01-01 fue jueves). */
export function weekIndexOfMs(ms: number): number {
  return Math.floor((Math.floor(ms / DAY_MS) - 4) / 7);
}

export function weekIndexOf(isoDate: string): number {
  return weekIndexOfMs(parseIsoDate(isoDate));
}

function mondayDate(week: number): Date {
  return new Date((week * 7 + 4) * DAY_MS);
}

export function isoOfWeek(week: number): string {
  return mondayDate(week).toISOString().slice(0, 10);
}

/** "12 de enero" */
export function fechaLarga(week: number): string {
  const d = mondayDate(week);
  return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}

/** Posición en meses (0..12) del jueves de la semana, que es el día que mejor la representa. */
export function monthPosition(week: number): number {
  const d = new Date((week * 7 + 7) * DAY_MS);
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCMonth() + (d.getUTCDate() - 1) / daysInMonth;
}

export function monthOfWeek(week: number): number {
  return Math.floor(monthPosition(week));
}
