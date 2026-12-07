/**
 * Cron interno (node-cron) dentro del proceso de la API. Se activa con JOBS_ENABLED=true.
 * Usar UNA sola instancia con JOBS_ENABLED=true (o un cron externo con `npm run jobs:run`).
 */
import cron, { type ScheduledTask } from "node-cron";
import { env } from "../config/env";
import { logger } from "../lib/logger";
import { runAllJobs } from "./index";

let task: ScheduledTask | null = null;

export function startScheduler(): void {
  if (!env.JOBS_ENABLED || task) return;
  task = cron.schedule(
    env.JOBS_CRON,
    async () => {
      await runAllJobs();
    },
    { name: "arrox-billing", timezone: "America/Bogota", noOverlap: true },
  );
  logger.info({ cron: env.JOBS_CRON }, "jobs programados activados");
}

export async function stopScheduler(): Promise<void> {
  if (!task) return;
  await task.stop();
  await task.destroy();
  task = null;
}
