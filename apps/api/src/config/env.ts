/**
 * Variables de entorno validadas con zod. En producción falla al arrancar si falta algo crítico.
 * Nunca se imprime el valor de un secreto: solo el nombre de la variable con problema.
 */
import { z } from "zod";

const bool = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  DATABASE_URL: z.string().min(1, "DATABASE_URL es obligatoria"),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  WEB_URL: z.string().url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(1).default("dev-secret-no-usar-en-produccion"),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** "false" | "true" | número de saltos | lista de IPs/subredes (ver Express "trust proxy"). */
  TRUST_PROXY: optionalString,
  JOBS_ENABLED: bool,
  JOBS_CRON: z.string().default("5 * * * *"),

  WOMPI_MODE: z.enum(["mock", "sandbox", "production"]).default("mock"),
  WOMPI_PUBLIC_KEY: optionalString,
  WOMPI_PRIVATE_KEY: optionalString,
  WOMPI_INTEGRITY_SECRET: optionalString,
  WOMPI_EVENTS_SECRET: optionalString,

  EMAIL_PROVIDER: z.enum(["console", "ses"]).default("console"),
  EMAIL_FROM: z.string().default("Arrox <no-responder@arrox.co>"),
  AWS_REGION: z.string().default("us-east-1"),

  WHATSAPP_ENABLED: bool,
});

export type Env = z.infer<typeof schema> & {
  isProduction: boolean;
  trustProxy: boolean | number | string;
};

function parseTrustProxy(value: string | undefined, isProduction: boolean): boolean | number | string {
  if (value === undefined) return isProduction ? 1 : "loopback";
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const vars = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Configuración inválida: ${vars}`);
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === "production";

  const problems: string[] = [];
  if (env.WOMPI_MODE !== "mock") {
    for (const key of ["WOMPI_PUBLIC_KEY", "WOMPI_PRIVATE_KEY", "WOMPI_INTEGRITY_SECRET", "WOMPI_EVENTS_SECRET"] as const) {
      if (!env[key]) problems.push(`${key} es obligatoria con WOMPI_MODE=${env.WOMPI_MODE}`);
    }
    const prefix = env.WOMPI_MODE === "production" ? "prod" : "test";
    if (env.WOMPI_PUBLIC_KEY && !env.WOMPI_PUBLIC_KEY.startsWith(`pub_${prefix}_`)) {
      problems.push(`WOMPI_PUBLIC_KEY debe empezar por pub_${prefix}_ con WOMPI_MODE=${env.WOMPI_MODE}`);
    }
    if (env.WOMPI_PRIVATE_KEY && !env.WOMPI_PRIVATE_KEY.startsWith(`prv_${prefix}_`)) {
      problems.push(`WOMPI_PRIVATE_KEY debe empezar por prv_${prefix}_ con WOMPI_MODE=${env.WOMPI_MODE}`);
    }
  }
  if (isProduction) {
    if (!source.SESSION_SECRET || env.SESSION_SECRET.length < 32 || /cambia-esto|dev-secret/.test(env.SESSION_SECRET)) {
      problems.push("SESSION_SECRET debe tener al menos 32 caracteres aleatorios en producción");
    }
    if (env.WOMPI_MODE === "mock") problems.push("WOMPI_MODE=mock no está permitido en producción");
    if (env.EMAIL_PROVIDER === "console") problems.push("EMAIL_PROVIDER=console no está permitido en producción (usa ses)");
    if (!env.WEB_URL.startsWith("https://")) problems.push("WEB_URL debe ser https:// en producción");
  }
  if (problems.length > 0) {
    throw new Error(`Configuración inválida:\n - ${problems.join("\n - ")}`);
  }

  return { ...env, isProduction, trustProxy: parseTrustProxy(env.TRUST_PROXY, isProduction) };
}

export const env: Env = loadEnv();
