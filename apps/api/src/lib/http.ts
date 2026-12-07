import type { Request } from "express";
import type { z } from "zod";
import { badRequest, unauthenticated } from "./errors";
import type { AuthContext } from "../middleware/session";

/** Valida datos (query, params) con un esquema zod; lanza 400 VALIDATION_ERROR con los issues. */
export function parseWith<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest("Datos inválidos", result.error.issues);
  return result.data;
}

/** Contexto de sesión obligatorio (usar después de requireAuth). */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

/** Parámetro de ruta como string (Express 5 tipa params como string | string[]). */
export function param(req: Request, name: string): string {
  const v = req.params[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}
