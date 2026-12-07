import type { Request } from "express";
import type { z } from "zod";
import { badRequest, unauthenticated } from "./errors";
import type { AuthContext } from "../middleware/session";

export function parseWith<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest("Datos inválidos", result.error.issues);
  return result.data;
}

export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

export function param(req: Request, name: string): string {
  const v = req.params[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

export function clientIp(req: Request): string | null {
  return req.ip ?? null;
}
