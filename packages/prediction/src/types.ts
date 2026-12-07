import type { Trend } from "@arrox/shared";

export interface Observation {
  /** YYYY-MM-DD */
  date: string;
  priceCop: number;
}

export interface ForecastOptions {
  horizonWeeks: number;
  /** Umbral (%) para considerar que sube o baja; por defecto TREND_THRESHOLD_PCT. */
  thresholdPct?: number;
  /** Serie del paddy verde: se estima su rezago frente al producto y se usa para ajustar la predicción. */
  leadingIndicator?: Observation[];
  /** Fecha de corte (YYYY-MM-DD); por defecto la última observación. */
  asOf?: string;
}

export interface ForecastPoint {
  /** Lunes de la semana, YYYY-MM-DD */
  date: string;
  price: number;
  lower: number;
  upper: number;
}

export interface ProductForecast {
  currentPrice: number;
  /** Precio esperado al final del horizonte. */
  predictedPrice: number;
  peakPrice: number;
  peakDate: string | null;
  changePct: number;
  trend: Trend;
  /** Primera semana en que el cambio acumulado supera el umbral. */
  expectedDate: string | null;
  /** 0..1: tasa de acierto de dirección en el backtest (suavizada con Laplace). */
  confidence: number;
  lowerBound: number;
  upperBound: number;
  series: ForecastPoint[];
  method: string;
  /** Frases en español para el tendero. */
  explanation: string[];
  diagnostics: {
    observations: number;
    weeksOfHistory: number;
    backtestMape: number | null;
    /** Error del backtest de "el precio no cambia", para comparar. */
    naiveMape: number | null;
    /** Pruebas usadas para la confianza. */
    directionTests: number;
    paddyLagWeeks: number | null;
  };
}

export class InsufficientDataError extends Error {
  constructor(public readonly weeks: number) {
    super(`Historial insuficiente: ${weeks} semanas (mínimo 8)`);
    this.name = "InsufficientDataError";
  }
}

export type ForecastProduct = (series: Observation[], options: ForecastOptions) => ProductForecast;
