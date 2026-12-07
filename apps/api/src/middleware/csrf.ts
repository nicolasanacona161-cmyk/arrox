import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../lib/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.path.startsWith("/webhooks/")) return next();
  if (req.get("x-requested-with") !== "arrox") {
    return next(new HttpError(403, "CSRF", "Petición rechazada por seguridad (falta X-Requested-With)"));
  }
  next();
}
