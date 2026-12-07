import { logger } from "../lib/logger";
import { runReconcileJob, runRenewalJob, runRetryJob, runTrialEndJob, type JobResult } from "./billing";
import { runOutboundQueueJob } from "./outbound";

/** Corre todos los jobs en orden. Un job que falla no detiene a los demás. */
export async function runAllJobs(now = new Date()): Promise<Record<string, JobResult | { error: string }>> {
  const jobs: [string, () => Promise<JobResult>][] = [
    ["finDePrueba", () => runTrialEndJob(now)],
    ["renovacion", () => runRenewalJob(now)],
    ["reintentos", () => runRetryJob(now)],
    ["conciliacion", () => runReconcileJob(now)],
    ["colaDeSalida", () => runOutboundQueueJob()],
  ];
  const results: Record<string, JobResult | { error: string }> = {};
  for (const [name, fn] of jobs) {
    try {
      results[name] = await fn();
    } catch (err) {
      logger.error({ err, job: name }, "job falló");
      results[name] = { error: err instanceof Error ? err.message : String(err) };
    }
  }
  logger.info({ results }, "jobs ejecutados");
  return results;
}
