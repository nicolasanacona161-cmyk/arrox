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
  date: string;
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
  date: string;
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
  changePct: number;
  trend: Trend;
  /** Primera fecha en que se espera que el cambio supere el umbral (cuándo sube/baja). */
  expectedDate: string | null;
  confidence: number;
  lowerBound: number;
  upperBound: number;
  series: ForecastPointDTO[];
  method: string;
  explanation: string[];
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

export interface MarketSummaryDTO {
  asOf: string | null;
  prices: CurrentPriceDTO[];
  forecast: ForecastDTO | null;
}

export interface TeaserDTO {
  asOf: string | null;
  /** Solo el producto de referencia (bulto blanco corriente) con variación, sin predicción. */
  reference: CurrentPriceDTO | null;
  forecastTrend: Trend | null;
  lastPublishedAt: string | null;
}

export interface NotificationDTO {
  id: string;
  type: "FORECAST_PUBLISHED" | "PRICE_UPDATE" | "PRICE_ALERT" | "BILLING" | "SYSTEM";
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
  method: string | null;
  wompiTransactionId: string | null;
  createdAt: string;
  user?: { id: string; email: string; businessName: string };
}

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
  mrrCop: number;
  revenueLast30dCop: number;
  lastPriceDate: string | null;
  lastPublishedForecastAt: string | null;
  pendingForecasts: number;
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

export interface PriceAlertDTO {
  product: ProductDTO;
  /** null cuando el tendero aún no ha configurado este producto. */
  alert: { active: boolean; thresholdPct: number; onDrop: boolean } | null;
  latestPrice: number | null;
}

export interface PlantingReportDTO {
  id: string;
  /** "2026-I" */
  period: string;
  year: number;
  semester: 1 | 2;
  kind: "OFFICIAL" | "INTENTION";
  plantedHa: number;
  /** Cambio % frente al área oficial del mismo semestre del año anterior. */
  changePct: number | null;
  productionT: number | null;
  publishedAt: string;
  source: string;
  notes: string | null;
}

export interface PlantingCaseDTO {
  period: string;
  changePct: number;
  /** Cambio % del precio en los 6 meses siguientes a la publicación del dato. */
  priceChangePct: number;
}

export interface PlantingSummaryDTO {
  /** Último dato oficial del DANE. */
  latest: PlantingReportDTO | null;
  /** Intención de siembra de un semestre que el DANE aún no ha medido. */
  intention: PlantingReportDTO | null;
  /** Producto con que se miden los casos (el de referencia). */
  product: { name: string; unitLabel: string } | null;
  /** Cambio % del precio desde que se publicó el último dato oficial hasta el último precio. */
  priceSinceLatestPct: number | null;
  /** Semestres pasados con un cambio de siembra parecido (≥ 10 % en el mismo sentido) y lo que hizo el precio. */
  similarCases: PlantingCaseDTO[];
  /** Últimos semestres oficiales, del más antiguo al más reciente. */
  history: PlantingReportDTO[];
}
