import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger";

/** Log de cada petición (sin query string, cookies ni cuerpo: ahí pueden ir tokens). */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    logger[level](
      {
        method: req.method,
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        ms: Math.round(ms),
        userId: req.auth?.user.id,
      },
      "http",
    );
  });
  next();
}
