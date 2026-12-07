/**
 * Tipos de SALIDA (lo que la API devuelve). Fechas siempre como string ISO.
 * Dinero siempre en pesos colombianos enteros (COP), salvo `amountInCents` de Wompi.
 */
import type {
  ForecastStatus,
  PaymentStatus,
  ProductCategory,
  Role,
  SubscriptionStatus,
  Trend,
  UnitCode,
} from "./constants";

/** Envoltura de error estándar: { error: { code, message, details? } } con status HTTP 4xx/5xx. */
export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  businessName: string;
  phone: string;
  city: string;
  role: Role;
  whatsappOptIn: boolean;
  createdAt: string;
}

export interface SubscriptionDTO {
  id: string;
  status: SubscriptionStatus;
  planCode: string;
  priceCop: number;
  trialEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** true si el usuario puede ver precios y predicciones. */
  hasAccess: boolean;
  /** Días restantes de prueba o del periodo pagado (0 si no aplica). */
  daysLeft: number;
  paymentMethod: PaymentMethodDTO | null;
}

export interface PaymentMethodDTO {
  id: string;
  type: "CARD" | "NEQUI";
  label: string; // "VISA •••• 4242" o "Nequi •••• 1234"
  status: "AVAILABLE" | "INACTIVE";
}

/** Respuesta de GET /auth/me */
export interface MeDTO {
  user: UserDTO;
  subscription: SubscriptionDTO | null;
  unreadNotifications: number;
}

export interface ProductDTO {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory;
  brand: string | null;
  unit: UnitCode;
  unitKg: number;
  active: boolean;
  /** Producto principal (se muestra gratis en la página pública y como titular). */
  isReference: boolean;
  sortOrder: number;
}

export interface PricePointDTO {
  date: string; // YYYY-MM-DD
  priceCop: number;
}

export interface PriceEntryDTO extends PricePointDTO {
  id: string;
  productId: string;
  source: string | null;
  notes: string | null;
  createdAt: string;
}

/** Precio actual de un producto con variaciones y equivalencias. */
export interface CurrentPriceDTO {
  product: ProductDTO;
  latest: PricePointDTO | null;
  /** Variación % contra el precio de hace ~7 días y ~30 días (null si no hay dato). */
  change7dPct: number | null;
  change30dPct: number | null;
  /** Precio por kilo y equivalencias (bulto→arroba→libra). */
  perKg: number | null;
  perArroba: number | null;
  perLibra: number | null;
}

export interface ForecastPointDTO {
  date: string; // semana (lunes) YYYY-MM-DD
  price: number;
  lower: number;
  upper: number;
}

export interface ForecastItemDTO {
  id: string;
  product: ProductDTO;
  currentPrice: number;
  predictedPrice: number; // precio esperado al final del horizonte
  /** Valor original del motor (antes de ajustes del admin). La API sí ajusta `series` al editar. */
  modelPrice: number;
  peakPrice: number;
  peakDate: string | null;
  changePct: number; // (predicted - current) / current * 100
  trend: Trend;
  /** Primera fecha en que se espera que el cambio supere el umbral (cuándo sube/baja). */
  expectedDate: string | null;
  confidence: number; // 0..1
  lowerBound: number;
  upperBound: number;
  series: ForecastPointDTO[];
  method: string;
  explanation: string[]; // frases en español generadas por el motor
  adminNote: string | null;
}

export interface ForecastDTO {
  id: string;
  status: ForecastStatus;
  headline: string;
  summary: string;
  horizonWeeks: number;
  createdAt: string;
  approvedAt: string | null;
  publishedAt: string | null;
  rejectedReason: string | null;
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
  items: ForecastItemDTO[];
}

/** GET /market/summary: lo principal del panel del tendero. */
export interface MarketSummaryDTO {
  asOf: string | null; // fecha del último precio cargado
  prices: CurrentPriceDTO[];
  forecast: ForecastDTO | null; // última predicción PUBLICADA
}

/** GET /public/teaser: lo que se muestra sin suscripción. */
export interface TeaserDTO {
  asOf: string | null;
  /** Solo el producto de referencia (bulto blanco corriente) con variación, sin predicción. */
  reference: CurrentPriceDTO | null;
  forecastTrend: Trend | null; // sube/baja/estable, sin cifras ni fechas
  lastPublishedAt: string | null;
}

export interface NotificationDTO {
  id: string;
  type: "FORECAST_PUBLISHED" | "PRICE_UPDATE" | "BILLING" | "SYSTEM";
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface PaymentDTO {
  id: string;
  reference: string;
  amountCop: number;
  status: PaymentStatus;
  method: string | null; // CARD, NEQUI, PSE, ...
  wompiTransactionId: string | null;
  createdAt: string;
  user?: { id: string; email: string; businessName: string };
}

/** GET /billing/wompi/config */
export interface WompiConfigDTO {
  mode: "mock" | "sandbox" | "production";
  publicKey: string;
  /** URL base de la API pública de Wompi para tokenizar en el navegador. */
  apiBaseUrl: string;
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string;
  personalDataAuthPermalink: string;
  priceCop: number;
}

/** POST /billing/checkout: link al Web Checkout de Wompi para pagar un mes con PSE/Nequi/tarjeta. */
export interface CheckoutDTO {
  checkoutUrl: string;
  reference: string;
}

export interface AdminStatsDTO {
  users: { total: number; tenderos: number; newLast30d: number };
  subscriptions: Record<SubscriptionStatus, number>;
  mrrCop: number; // ACTIVE * precio
  revenueLast30dCop: number; // pagos APPROVED últimos 30 días
  lastPriceDate: string | null;
  lastPublishedForecastAt: string | null;
  pendingForecasts: number; // DRAFT + APPROVED
}

export interface AdminUserDTO extends UserDTO {
  subscription: SubscriptionDTO | null;
  lastLoginAt: string | null;
}

export interface AuditLogDTO {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  data: unknown;
  createdAt: string;
  actor: { id: string; name: string } | null;
}
