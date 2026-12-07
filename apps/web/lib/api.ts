/**
 * Cliente tipado de la API de Arrox.
 * - Siempre rutas relativas a /api/v1 (Next las reenvía a la API: cookies de primera parte).
 * - credentials: "include" para enviar la cookie arrox_session.
 * - En métodos que no son GET/HEAD agrega `X-Requested-With: arrox` (protección CSRF).
 */
import type {
  AdminStatsDTO,
  AdminUpdateSubscriptionInput,
  AdminUserDTO,
  AuditLogDTO,
  BulkPricesInput,
  CheckoutDTO,
  CreatePaymentSourceInput,
  EditForecastInput,
  ForecastDTO,
  ForecastStatus,
  GenerateForecastInput,
  LoginInput,
  MarketSummaryDTO,
  MeDTO,
  NotificationDTO,
  Paginated,
  PaymentDTO,
  PaymentStatus,
  PriceEntryDTO,
  PricePointDTO,
  ProductDTO,
  ProductInput,
  RegisterInput,
  SubscriptionDTO,
  TeaserDTO,
  UpdateProfileInput,
  UserDTO,
  WompiConfigDTO,
} from "@arrox/shared";
import type { ApiError as ApiErrorBody } from "@arrox/shared";

export const API_BASE = "/api/v1";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isUnauthenticated() {
    return this.status === 401;
  }
  get isPaymentRequired() {
    return this.status === 402;
  }
  get isForbidden() {
    return this.status === 403;
  }

  /** Errores de validación de zod: { path: [campo], message }[] => { campo: mensaje }. */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (!Array.isArray(this.details)) return out;
    for (const issue of this.details as Array<{ path?: unknown[]; message?: string }>) {
      const key = Array.isArray(issue.path) && issue.path.length ? String(issue.path[0]) : "_";
      if (!out[key] && issue.message) out[key] = issue.message;
    }
    return out;
  }
}

const FRIENDLY: Record<string, string> = {
  UNAUTHENTICATED: "Tu sesión terminó. Vuelve a ingresar.",
  SUBSCRIPTION_REQUIRED: "Necesitas una suscripción activa para ver esto.",
  FORBIDDEN: "No tienes permiso para hacer esto.",
  CSRF: "La solicitud fue bloqueada por seguridad. Recarga la página.",
  NOT_FOUND: "No encontramos lo que buscabas.",
  CONFLICT: "Ya existe un registro con esos datos.",
  RATE_LIMITED: "Demasiados intentos. Espera unos minutos y vuelve a probar.",
  INTERNAL: "Algo falló de nuestro lado. Intenta de nuevo en un momento.",
  NETWORK: "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.",
};

type QueryParams = Record<string, string | number | boolean | null | undefined>;

function withQuery(path: string, query?: QueryParams) {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: QueryParams;
  signal?: AbortSignal;
}

function codeForStatus(status: number): string {
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 402) return "SUBSCRIPTION_REQUIRED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "INTERNAL";
  return "ERROR";
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-Requested-With"] = "arrox";
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(withQuery(`${API_BASE}${path}`, opts.query), {
      method,
      headers,
      credentials: "include",
      cache: "no-store",
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", FRIENDLY.NETWORK!);
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let json: unknown = undefined;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
  }

  if (!res.ok) {
    const body = json as Partial<ApiErrorBody> | undefined;
    // Si el reenvío no alcanza la API (5xx sin cuerpo JSON) lo tratamos como falta de conexión.
    if (!body?.error && res.status >= 500) {
      throw new ApiError(res.status, "NETWORK", FRIENDLY.NETWORK!);
    }
    const code = body?.error?.code ?? codeForStatus(res.status);
    const message = body?.error?.message || FRIENDLY[code] || "Ocurrió un error inesperado.";
    // Un 403 por rol suele significar que la sesión cambió en otra pestaña: que el layout revise quién es.
    if (code === "FORBIDDEN" && typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_CHECK_EVENT));
    throw new ApiError(res.status, code, message, body?.error?.details);
  }

  return json as T;
}

/** Evento de ventana que pide volver a consultar GET /auth/me. */
export const SESSION_CHECK_EVENT = "arrox:session-check";

/** Mensaje en español listo para mostrar. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "VALIDATION_ERROR") return "Revisa los datos marcados.";
    return err.message || FRIENDLY[err.code] || "Ocurrió un error inesperado.";
  }
  if (err instanceof Error) return err.message;
  return "Ocurrió un error inesperado.";
}

/** Redirección a /ingresar conservando a dónde iba el usuario. */
export function redirectToLogin() {
  if (typeof window === "undefined") return;
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/ingresar?next=${encodeURIComponent(next)}`);
}

/** Solo acepta rutas internas (evita redirecciones abiertas). */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

const post = <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body });
const patch = <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body });
const del = <T>(path: string) => request<T>(path, { method: "DELETE" });
const enc = encodeURIComponent;

export interface PriceGridDTO {
  dates: string[];
  products: ProductDTO[];
  cells: Record<string, Record<string, PriceEntryDTO>>;
}

export interface PlanDTO {
  code: string;
  name: string;
  priceCop: number;
  trialDays: number;
}

export const api = {
  // Auth
  register: (input: RegisterInput) => post<MeDTO>("/auth/register", input),
  login: (input: LoginInput) => post<MeDTO>("/auth/login", input),
  logout: () => post<void>("/auth/logout"),
  me: () => request<MeDTO>("/auth/me"),
  forgotPassword: (email: string) => post<void>("/auth/forgot-password", { email }),
  resetPassword: (token: string, password: string) => post<void>("/auth/reset-password", { token, password }),
  updateProfile: (input: UpdateProfileInput) => patch<UserDTO>("/me", input),

  // Público
  teaser: () => request<TeaserDTO>("/public/teaser"),
  plan: () => request<PlanDTO>("/public/plan"),

  // Mercado
  products: () => request<ProductDTO[]>("/market/products"),
  summary: () => request<MarketSummaryDTO>("/market/summary"),
  history: (productId: string, from?: string, to?: string) =>
    request<PricePointDTO[]>("/market/history", { query: { productId, from, to } }),
  forecasts: () => request<ForecastDTO[]>("/forecasts"),
  forecast: (id: string) => request<ForecastDTO>(`/forecasts/${enc(id)}`),

  // Notificaciones
  notifications: () => request<NotificationDTO[]>("/notifications"),
  readNotification: (id: string) => post<void>(`/notifications/${enc(id)}/read`),
  readAllNotifications: () => post<void>("/notifications/read-all"),

  // Facturación
  subscription: () => request<SubscriptionDTO>("/billing/subscription"),
  wompiConfig: () => request<WompiConfigDTO>("/billing/wompi/config"),
  createPaymentSource: (input: CreatePaymentSourceInput) => post<SubscriptionDTO>("/billing/payment-source", input),
  removePaymentSource: () => del<SubscriptionDTO>("/billing/payment-source"),
  checkout: () => post<CheckoutDTO>("/billing/checkout"),
  payment: (reference: string) => request<PaymentDTO>(`/billing/payments/${enc(reference)}`),
  payments: () => request<PaymentDTO[]>("/billing/payments"),
  cancel: () => post<SubscriptionDTO>("/billing/cancel"),
  resume: () => post<SubscriptionDTO>("/billing/resume"),

  // Admin
  admin: {
    stats: () => request<AdminStatsDTO>("/admin/stats"),
    products: () => request<ProductDTO[]>("/admin/products"),
    createProduct: (input: ProductInput) => post<ProductDTO>("/admin/products", input),
    updateProduct: (id: string, input: Partial<ProductInput>) => patch<ProductDTO>(`/admin/products/${enc(id)}`, input),
    prices: (productId: string, from?: string, to?: string) =>
      request<PriceEntryDTO[]>("/admin/prices", { query: { productId, from, to } }),
    priceGrid: (weeks = 12) => request<PriceGridDTO>("/admin/prices/grid", { query: { weeks } }),
    bulkPrices: (input: BulkPricesInput) => post<{ created: number; updated: number }>("/admin/prices/bulk", input),
    deletePrice: (id: string) => del<void>(`/admin/prices/${enc(id)}`),
    generateForecast: (input: GenerateForecastInput) => post<ForecastDTO>("/admin/forecasts/generate", input),
    forecasts: (status?: ForecastStatus) => request<ForecastDTO[]>("/admin/forecasts", { query: { status } }),
    forecast: (id: string) => request<ForecastDTO>(`/admin/forecasts/${enc(id)}`),
    editForecast: (id: string, input: EditForecastInput) => patch<ForecastDTO>(`/admin/forecasts/${enc(id)}`, input),
    approveForecast: (id: string) => post<ForecastDTO>(`/admin/forecasts/${enc(id)}/approve`),
    publishForecast: (id: string) => post<ForecastDTO>(`/admin/forecasts/${enc(id)}/publish`),
    rejectForecast: (id: string, reason: string) => post<ForecastDTO>(`/admin/forecasts/${enc(id)}/reject`, { reason }),
    users: (q: { page?: number; pageSize?: number; q?: string }) =>
      request<Paginated<AdminUserDTO>>("/admin/users", { query: q }),
    updateUserSubscription: (id: string, input: AdminUpdateSubscriptionInput) =>
      post<AdminUserDTO>(`/admin/users/${enc(id)}/subscription`, input),
    payments: (q: { page?: number; pageSize?: number; q?: string; status?: PaymentStatus }) =>
      request<Paginated<PaymentDTO>>("/admin/payments", { query: q }),
    audit: (q: { page?: number; pageSize?: number; q?: string }) =>
      request<Paginated<AuditLogDTO>>("/admin/audit", { query: q }),
  },
};

/**
 * Wompi, al volver del Web Checkout, solo agrega `?id=<transacción>` a la redirect-url.
 * Guardamos la referencia antes de salir para poder consultarla en /panel/suscripcion/resultado.
 */
const CHECKOUT_REF_KEY = "arrox:checkout-ref";
export function rememberCheckoutRef(reference: string) {
  try {
    sessionStorage.setItem(CHECKOUT_REF_KEY, reference);
  } catch {
    /* almacenamiento no disponible */
  }
}
export function lastCheckoutRef(): string | null {
  try {
    return sessionStorage.getItem(CHECKOUT_REF_KEY);
  } catch {
    return null;
  }
}

/** Solo redirigimos a Wompi o a nuestro propio sitio (modo mock). */
function safeCheckoutUrl(url: string) {
  try {
    const u = new URL(url, window.location.origin);
    if (u.origin === window.location.origin) return u.toString();
    if (u.protocol === "https:" && (u.hostname === "wompi.co" || u.hostname.endsWith(".wompi.co"))) return u.toString();
  } catch {
    /* url inválida */
  }
  return null;
}

/** Crea el link de Web Checkout (pagar un mes con PSE/Nequi) y redirige a Wompi. */
export async function startCheckout() {
  const { checkoutUrl, reference } = await api.checkout();
  const url = safeCheckoutUrl(checkoutUrl);
  if (!url) throw new Error("El enlace de pago no es válido. Escríbenos para ayudarte.");
  rememberCheckoutRef(reference);
  window.location.assign(url);
}
