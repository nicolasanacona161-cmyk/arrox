import type { Subscription } from "@arrox/database";
import { ACCESS_STATUSES, type SubscriptionStatus } from "@arrox/shared";
import { daysBetweenCeil } from "../../lib/dates";

/**
 * ¿La suscripción da acceso a precios y predicciones?
 *  - TRIALING: mientras la prueba esté vigente (o si ya hay fuente de pago y el cobro está en curso).
 *  - ACTIVE: sí, salvo que haya cancelado y el periodo pagado ya terminó.
 *  - PAST_DUE: sí (periodo de gracia, el job lo pasa a EXPIRED).
 *  - CANCELED / EXPIRED: no.
 */
export function subscriptionHasAccess(sub: Subscription, now = new Date()): boolean {
  if (!ACCESS_STATUSES.includes(sub.status as SubscriptionStatus)) return false;
  if (sub.status === "TRIALING") {
    return (sub.trialEndsAt !== null && sub.trialEndsAt > now) || sub.paymentSourceId !== null;
  }
  if (sub.status === "ACTIVE" && sub.cancelAtPeriodEnd && sub.currentPeriodEnd && sub.currentPeriodEnd <= now) {
    return false;
  }
  return true;
}

export function subscriptionDaysLeft(sub: Subscription, now = new Date()): number {
  if (sub.status === "TRIALING" && sub.trialEndsAt) return daysBetweenCeil(now, sub.trialEndsAt);
  if ((sub.status === "ACTIVE" || sub.status === "PAST_DUE") && sub.currentPeriodEnd) {
    return daysBetweenCeil(now, sub.currentPeriodEnd);
  }
  return 0;
}
