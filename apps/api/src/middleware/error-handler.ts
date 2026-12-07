import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@arrox/database";
import { HttpError } from "../lib/errors";
import { logger } from "../lib/logger";

/** 404 para rutas inexistentes. */
export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Ruta no encontrada" } });
}

function send(res: Response, status: number, code: string, message: string, details?: unknown): void {
  res.status(status).json({ error: { code, message, ...(details !== undefined ? { details } : {}) } });
}

/**
 * Manejador final de errores. Responde siempre con { error: { code, message, details? } }
 * y nunca envía stack ni mensajes internos al cliente (solo se registran en el log).
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    logger.error({ err }, "error después de enviar cabeceras");
    return;
  }
  if (err instanceof HttpError) {
    if (err.status >= 500) logger.error({ err, path: req.path }, err.message);
    return send(res, err.status, err.code, err.message, err.details);
  }
  if (err instanceof ZodError) {
    return send(res, 400, "VALIDATION_ERROR", "Revisa los datos enviados", err.issues);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return send(res, 409, "CONFLICT", "Ya existe un registro con esos datos");
    if (err.code === "P2025") return send(res, 404, "NOT_FOUND", "No encontrado");
    if (err.code === "P2003") return send(res, 400, "VALIDATION_ERROR", "Referencia a un registro que no existe");
  }
  // Errores de body-parser (JSON mal formado, cuerpo muy grande).
  const type = (err as { type?: string } | null)?.type;
  if (type === "entity.parse.failed") return send(res, 400, "VALIDATION_ERROR", "El cuerpo no es un JSON válido");
  if (type === "entity.too.large") {
    return send(res, 413, "VALIDATION_ERROR", "El cuerpo de la petición es demasiado grande");
  }

  logger.error({ err, method: req.method, path: req.path }, "error no controlado");
  send(res, 500, "INTERNAL", "Ocurrió un error inesperado. Intenta de nuevo.");
}
