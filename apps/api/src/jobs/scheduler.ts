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
