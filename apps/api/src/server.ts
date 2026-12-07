/**
 * Arranque de la API de Arrox con cierre limpio (SIGINT/SIGTERM).
 */
import { prisma } from "@arrox/database";
import { env } from "./config/env";
import { createApp } from "./app";
import { logger } from "./lib/logger";
import { startScheduler, stopScheduler } from "./jobs/scheduler";

const app = createApp();
const server = app.listen(env.API_PORT, () => {
  logger.info(
    { port: env.API_PORT, env: env.NODE_ENV, wompi: env.WOMPI_MODE, jobs: env.JOBS_ENABLED },
    `API de Arrox escuchando en http://localhost:${env.API_PORT}/api/v1`,
  );
  startScheduler();
});
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  logger.info({ signal }, "cerrando la API…");
  const force = setTimeout(() => {
    logger.error("cierre forzado tras 10 s");
    process.exit(1);
  }, 10_000);
  force.unref();
  try {
    await stopScheduler();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
    process.exit(0);
  } catch (err) {
    logger.error({ err }, "error al cerrar");
    process.exit(1);
  }
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => logger.error({ err }, "promesa rechazada sin manejar"));
