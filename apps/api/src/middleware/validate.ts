import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { badRequest } from "../lib/errors";

/** Valida y reemplaza req.body con el resultado del esquema zod (400 VALIDATION_ERROR si falla). */
export function validateBody<S extends z.ZodType>(schema: S) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) return next(badRequest("Revisa los datos enviados", result.error.issues));
    req.body = result.data;
    next();
  };
}
