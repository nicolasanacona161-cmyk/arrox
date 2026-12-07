import type { Request, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

function emailOf(req: Request): string {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === "string" ? email.trim().toLowerCase().slice(0, 254) : "";
}

function handler(message: string) {
  return (_req: Request, res: Response) => {
    res.status(429).json({ error: { code: "RATE_LIMITED", message } });
  };
}

const common = { standardHeaders: "draft-8", legacyHeaders: false } as const;

/** Login: 10 intentos / 15 min por IP + correo. */
export function loginLimiter() {
  return rateLimit({
    ...common,
    windowMs: 15 * 60_000,
    limit: 10,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${emailOf(req)}`,
    handler: handler("Demasiados intentos. Espera unos minutos e intenta de nuevo."),
  });
}

/** Registro: 20 cuentas / hora por IP. */
export function registerLimiter() {
  return rateLimit({
    ...common,
    windowMs: 60 * 60_000,
    limit: 20,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
    handler: handler("Demasiados registros desde esta conexión. Intenta más tarde."),
  });
}

/** Recuperar contraseña: 5 / hora por IP + correo y 20 / hora por IP. */
export function forgotPasswordLimiters() {
  return [
    rateLimit({
      ...common,
      windowMs: 60 * 60_000,
      limit: 20,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
      handler: handler("Demasiadas solicitudes. Intenta más tarde."),
    }),
    rateLimit({
      ...common,
      windowMs: 60 * 60_000,
      limit: 5,
      keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${emailOf(req)}`,
      handler: handler("Demasiadas solicitudes para este correo. Intenta más tarde."),
    }),
  ];
}

/** Restablecer contraseña: 20 / hora por IP (evita fuerza bruta de tokens). */
export function resetPasswordLimiter() {
  return rateLimit({
    ...common,
    windowMs: 60 * 60_000,
    limit: 20,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
    handler: handler("Demasiados intentos. Intenta más tarde."),
  });
}

/** Límite general de la API: 600 peticiones / minuto por IP. */
export function apiLimiter() {
  return rateLimit({
    ...common,
    windowMs: 60_000,
    limit: 600,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
    handler: handler("Demasiadas peticiones. Espera un momento."),
  });
}
