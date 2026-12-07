import type { z } from "zod";
import { ApiError } from "./api";

/** Valida con un esquema zod compartido y devuelve { campo: mensaje }. */
export function validate<S extends z.ZodType>(
  schema: S,
  values: unknown,
): { ok: true; data: z.infer<S> } | { ok: false; errors: Record<string, string> } {
  const r = schema.safeParse(values);
  if (r.success) return { ok: true, data: r.data };
  const errors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_";
    if (!errors[key]) errors[key] = traducir(issue.message);
  }
  return { ok: false, errors };
}

/** Traduce los mensajes genéricos de zod que no vienen en español desde @arrox/shared. */
function traducir(msg: string): string {
  if (/Too small|at least/i.test(msg)) {
    const n = msg.match(/(\d+)/)?.[1];
    return n ? `Debe tener al menos ${n} caracteres` : "Muy corto";
  }
  if (/Too big|at most/i.test(msg)) {
    const n = msg.match(/(\d+)/)?.[1];
    return n ? `Máximo ${n} caracteres` : "Muy largo";
  }
  if (/Invalid email/i.test(msg)) return "Correo inválido";
  if (/expected string|Required|received undefined/i.test(msg)) return "Este campo es obligatorio";
  if (/Invalid input/i.test(msg)) return "Valor inválido";
  return msg;
}

/** Errores de campo devueltos por la API (VALIDATION_ERROR). */
export function apiFieldErrors(err: unknown): Record<string, string> {
  if (err instanceof ApiError && err.code === "VALIDATION_ERROR") {
    const raw = err.fieldErrors();
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, traducir(v)]));
  }
  return {};
}
