import { pino } from "pino";
import { env } from "../config/env";

/**
 * Logger JSON (pino). Se redactan cookies, cabeceras de autorización, contraseñas y tokens:
 * nunca deben quedar en los logs.
 */
export const logger = pino({
  level: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : env.isProduction ? "info" : "debug"),
  base: { service: "arrox-api" },
  redact: {
    paths: [
      "req.headers.cookie",
      "req.headers.authorization",
      "headers.cookie",
      "headers.authorization",
      "*.password",
      "*.passwordHash",
      "*.token",
      "*.acceptanceToken",
      "*.personalDataAuthToken",
      "*.accessToken",
      "password",
      "token",
    ],
    censor: "[oculto]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
