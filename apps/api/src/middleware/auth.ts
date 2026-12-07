import type { NextFunction, Request, Response } from "express";
import { prisma } from "@arrox/database";
import { forbidden, subscriptionRequired, unauthenticated } from "../lib/errors";
import { subscriptionHasAccess } from "../modules/billing/access";

/** Exige sesión válida (401 UNAUTHENTICATED). */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(unauthenticated());
  next();
}

/** Exige rol ADMIN (401 sin sesión, 403 FORBIDDEN si no es admin). */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) return next(unauthenticated());
  if (req.auth.user.role !== "ADMIN") return next(forbidden("Solo el administrador puede hacer esto"));
  next();
}

/** Exige suscripción con acceso (402 SUBSCRIPTION_REQUIRED). El admin siempre pasa. */
export async function requireSubscriber(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.auth) return next(unauthenticated());
  if (req.auth.user.role === "ADMIN") return next();
  const sub = await prisma.subscription.findUnique({ where: { userId: req.auth.user.id } });
  if (!sub || !subscriptionHasAccess(sub)) {
    return next(
      subscriptionRequired("Tu prueba o suscripción terminó. Activa tu plan para ver precios y predicciones."),
    );
  }
  next();
}
