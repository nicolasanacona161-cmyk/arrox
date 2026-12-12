import type { Subscription } from "@arrox/database";
import { ACCESS_STATUSES, type SubscriptionStatus } from "@arrox/shared";
import { daysBetweenCeil } from "../../lib/dates";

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
