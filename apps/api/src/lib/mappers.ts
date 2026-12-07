/**
 * Mappers de modelos Prisma → DTO de @arrox/shared (lo único que sale por la API).
 * Nunca exponen passwordHash, ids internos de Wompi sensibles ni datos de otros usuarios.
 */
import type {
  AuditLog,
  Forecast,
  ForecastItem,
  Notification,
  Payment,
  PaymentSource,
  PriceEntry,
  Product,
  Subscription,
  User,
} from "@arrox/database";
import {
  KG,
  type AuditLogDTO,
  type ForecastDTO,
  type ForecastItemDTO,
  type ForecastPointDTO,
  type NotificationDTO,
  type PaymentDTO,
  type PaymentMethodDTO,
  type PriceEntryDTO,
  type ProductDTO,
  type SubscriptionDTO,
  type UserDTO,
} from "@arrox/shared";
import { subscriptionDaysLeft, subscriptionHasAccess } from "../modules/billing/access";
import { toIsoDate } from "./dates";

export function toUserDTO(u: User): UserDTO {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    businessName: u.businessName,
    phone: u.phone,
    city: u.city,
    role: u.role,
    whatsappOptIn: u.whatsappOptIn,
    createdAt: u.createdAt.toISOString(),
  };
}

export function toPaymentMethodDTO(ps: PaymentSource): PaymentMethodDTO {
  return {
    id: ps.id,
    type: ps.type,
    label: ps.label,
    status: ps.status === "AVAILABLE" ? "AVAILABLE" : "INACTIVE",
  };
}

export function toSubscriptionDTO(
  sub: Subscription & { paymentSource?: PaymentSource | null },
  now = new Date(),
): SubscriptionDTO {
  return {
    id: sub.id,
    status: sub.status,
    planCode: sub.planCode,
    priceCop: sub.priceCop,
    trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
    currentPeriodStart: sub.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    hasAccess: subscriptionHasAccess(sub, now),
    daysLeft: subscriptionDaysLeft(sub, now),
    paymentMethod: sub.paymentSource ? toPaymentMethodDTO(sub.paymentSource) : null,
  };
}

export function toProductDTO(p: Product): ProductDTO {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    brand: p.brand,
    unit: p.unit,
    unitKg: KG[p.unit],
    active: p.active,
    isReference: p.isReference,
    sortOrder: p.sortOrder,
  };
}

export function toPriceEntryDTO(e: PriceEntry): PriceEntryDTO {
  return {
    id: e.id,
    productId: e.productId,
    date: toIsoDate(e.date),
    priceCop: e.priceCop,
    source: e.source,
    notes: e.notes,
    createdAt: e.createdAt.toISOString(),
  };
}

/** Prefijo de las líneas de diagnóstico guardadas en `explanation` (solo visibles para el admin). */
export const DIAGNOSTIC_PREFIX = "[diagnóstico] ";

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

function asSeries(value: unknown): ForecastPointDTO[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((p): p is ForecastPointDTO => typeof p === "object" && p !== null && "date" in p && "price" in p)
    .map((p) => ({ date: String(p.date), price: Number(p.price), lower: Number(p.lower), upper: Number(p.upper) }));
}

export type ForecastItemWithProduct = ForecastItem & { product: Product };
export type ForecastFull = Forecast & {
  items: ForecastItemWithProduct[];
  createdBy?: Pick<User, "id" | "name"> | null;
  approvedBy?: Pick<User, "id" | "name"> | null;
};

export function toForecastItemDTO(item: ForecastItemWithProduct, opts: { admin?: boolean } = {}): ForecastItemDTO {
  const explanation = asStringArray(item.explanation).filter((l) => opts.admin || !l.startsWith(DIAGNOSTIC_PREFIX));
  return {
    id: item.id,
    product: toProductDTO(item.product),
    currentPrice: item.currentPrice,
    predictedPrice: item.predictedPrice,
    modelPrice: item.modelPrice,
    peakPrice: item.peakPrice,
    peakDate: item.peakDate ? toIsoDate(item.peakDate) : null,
    changePct: Math.round(item.changePct * 100) / 100,
    trend: item.trend,
    expectedDate: item.expectedDate ? toIsoDate(item.expectedDate) : null,
    confidence: item.confidence,
    lowerBound: item.lowerBound,
    upperBound: item.upperBound,
    series: asSeries(item.series),
    method: item.method,
    explanation,
    adminNote: item.adminNote,
  };
}

export function toForecastDTO(f: ForecastFull, opts: { admin?: boolean } = {}): ForecastDTO {
  const items = [...f.items].sort(
    (a, b) => a.product.sortOrder - b.product.sortOrder || a.product.name.localeCompare(b.product.name),
  );
  return {
    id: f.id,
    status: f.status,
    headline: f.headline,
    summary: f.summary,
    horizonWeeks: f.horizonWeeks,
    createdAt: f.createdAt.toISOString(),
    approvedAt: f.approvedAt?.toISOString() ?? null,
    publishedAt: f.publishedAt?.toISOString() ?? null,
    rejectedReason: opts.admin ? f.rejectedReason : null,
    createdBy: f.createdBy ? { id: f.createdBy.id, name: f.createdBy.name } : null,
    approvedBy: f.approvedBy ? { id: f.approvedBy.id, name: f.approvedBy.name } : null,
    items: items.map((i) => toForecastItemDTO(i, opts)),
  };
}

/** `include` de Prisma para construir un ForecastDTO completo. */
export const forecastInclude = {
  items: { include: { product: true } },
  createdBy: { select: { id: true, name: true } },
  approvedBy: { select: { id: true, name: true } },
} as const;

export function toNotificationDTO(n: Notification): NotificationDTO {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  };
}

export function toPaymentDTO(
  p: Payment,
  user?: Pick<User, "id" | "email" | "businessName"> | null,
): PaymentDTO {
  return {
    id: p.id,
    reference: p.reference,
    amountCop: Math.round(p.amountInCents / 100),
    status: p.status,
    method: p.method,
    wompiTransactionId: p.wompiTransactionId,
    createdAt: p.createdAt.toISOString(),
    ...(user ? { user: { id: user.id, email: user.email, businessName: user.businessName } } : {}),
  };
}

export function toAuditLogDTO(a: AuditLog & { actor?: Pick<User, "id" | "name"> | null }): AuditLogDTO {
  return {
    id: a.id,
    action: a.action,
    entity: a.entity,
    entityId: a.entityId,
    data: a.data,
    createdAt: a.createdAt.toISOString(),
    actor: a.actor ? { id: a.actor.id, name: a.actor.name } : null,
  };
}
