export const APP_NAME = "Arrox";

/** Único plan: mensual con prueba gratis. */
export const PLAN = {
  code: "MENSUAL",
  name: "Plan Tendero",
  priceCop: 12_000,
  trialDays: 7,
  periodDays: 30,
  /** Días de gracia después de un cobro fallido antes de cortar el acceso. */
  graceDays: 3,
} as const;

export const KG = {
  BULTO_50KG: 50,
  ARROBA: 12.5,
  LIBRA: 0.5,
  KILO: 1,
  TONELADA: 1000,
  /** Carga de paddy verde (125 kg). */
  CARGA: 125,
} as const;

export type UnitCode = keyof typeof KG;

export const UNIT_LABEL: Record<UnitCode, string> = {
  BULTO_50KG: "Bulto 50 kg",
  ARROBA: "Arroba (12,5 kg)",
  LIBRA: "Libra (500 g)",
  KILO: "Kilo",
  TONELADA: "Tonelada",
  CARGA: "Carga (125 kg)",
};

export const PRODUCT_CATEGORIES = ["CORRIENTE", "EXCELSO", "PREMIUM", "MARCA", "PADDY"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  CORRIENTE: "Blanco corriente",
  EXCELSO: "Blanco excelso",
  PREMIUM: "Premium",
  MARCA: "Por marca",
  PADDY: "Paddy verde (productor)",
};

export const SUBSCRIPTION_STATUSES = ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const ACCESS_STATUSES: readonly SubscriptionStatus[] = ["TRIALING", "ACTIVE", "PAST_DUE"];

export const FORECAST_STATUSES = ["DRAFT", "APPROVED", "PUBLISHED", "REJECTED", "ARCHIVED"] as const;
export type ForecastStatus = (typeof FORECAST_STATUSES)[number];

export const PAYMENT_STATUSES = ["PENDING", "APPROVED", "DECLINED", "VOIDED", "ERROR"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ROLES = ["TENDERO", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const TRENDS = ["UP", "DOWN", "STABLE"] as const;
export type Trend = (typeof TRENDS)[number];

/** Cambio mínimo (en %) para considerar que el precio "sube" o "baja". */
export const TREND_THRESHOLD_PCT = 2;

export const DISCLAIMER =
  "Las predicciones son estimaciones basadas en datos históricos y análisis de mercado. No son una garantía del precio futuro.";

/** Umbrales que el tendero puede escoger para sus alarmas de precio (en %). */
export const ALERT_THRESHOLDS = [2, 3, 5, 10] as const;
export const DEFAULT_ALERT_THRESHOLD = 3;
/** Un precio con fecha más vieja que esto no dispara alarmas. El DANE publica el dato mensual días después del cierre del mes. */
export const ALERT_MAX_PRICE_AGE_DAYS = 45;
