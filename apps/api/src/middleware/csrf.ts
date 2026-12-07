import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Protección CSRF: toda petición que cambie datos debe traer `X-Requested-With: arrox`.
 * Un formulario de otro sitio no puede poner esa cabecera (y CORS bloquea fetch con cabeceras propias).
 * Los webhooks quedan excluidos: se validan con su firma.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.path.startsWith("/webhooks/")) return next();
  if (req.get("x-requested-with") !== "arrox") {
    return next(new HttpError(403, "CSRF", "Petición rechazada por seguridad (falta X-Requested-With)"));
  }
  next();
}
