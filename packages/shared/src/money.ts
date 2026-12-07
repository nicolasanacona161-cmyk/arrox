import { KG, type UnitCode } from "./constants";

const copFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

/** 12000 -> "$ 12.000" */
export function formatCop(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return copFormatter.format(Math.round(value));
}

/** 3.456 -> "+3,5 %" */
export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits).replace(".", ",")} %`;
}

/** Precio por kilo a partir del precio de la presentación. */
export function pricePerKg(priceCop: number, unit: UnitCode): number {
  return priceCop / KG[unit];
}

/** Convierte un precio de una presentación a otra (ej. bulto -> arroba). */
export function convertUnitPrice(priceCop: number, from: UnitCode, to: UnitCode): number {
  return Math.round((priceCop / KG[from]) * KG[to]);
}

export function pctChange(from: number, to: number): number {
  if (!from) return 0;
  return ((to - from) / from) * 100;
}
