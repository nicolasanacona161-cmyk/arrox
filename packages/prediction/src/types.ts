/**
 * Contrato del motor de predicción. La API llama a `forecastProduct` por cada producto
 * y guarda el resultado como ForecastItem (estado DRAFT) para que el admin lo revise.
 */
import type { Trend } from "@arrox/shared";

export interface Observation {
  /** YYYY-MM-DD */
  date: string;
  priceCop: number;
}

export interface ForecastOptions {
  /** Semanas hacia adelante (2..26). */
  horizonWeeks: number;
  /** Umbral (%) para decir que "sube" o "baja". Por defecto TREND_THRESHOLD_PCT. */
  thresholdPct?: number;
  /**
   * Serie del paddy verde (indicador adelantado). Si viene, el motor estima el rezago
   * paddy→consumidor y ajusta/explica la predicción con esa señal.
   */
  leadingIndicator?: Observation[];
  /** Fecha de corte (YYYY-MM-DD). Por defecto la última observación. */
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
  /** Primera semana en que el cambio acumulado supera el umbral (null si no lo supera). */
  expectedDate: string | null;
  /** 0..1, derivada del error del backtest. */
  confidence: number;
  lowerBound: number;
  upperBound: number;
  series: ForecastPoint[];
  /** Ej: "ensemble(holt-damped, seasonal-naive, paddy-lead)" */
  method: string;
  /** Frases en español, claras para un tendero. */
  explanation: string[];
  /** Métricas del backtest para el admin. */
  diagnostics: {
    observations: number;
    weeksOfHistory: number;
    backtestMape: number | null;
    paddyLagWeeks: number | null;
  };
}

/** Error lanzado cuando no hay historial suficiente (mínimo 8 semanas). */
export class InsufficientDataError extends Error {
  constructor(public readonly weeks: number) {
    super(`Historial insuficiente: ${weeks} semanas (mínimo 8)`);
    this.name = "InsufficientDataError";
  }
}

export type ForecastProduct = (series: Observation[], options: ForecastOptions) => ProductForecast;
