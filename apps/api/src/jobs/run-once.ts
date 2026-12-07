/**
 * Ejecuta todos los jobs una vez y termina. Uso: `npm run jobs:run` (o un cron externo cada hora).
 */
import { prisma } from "@arrox/database";
import { runAllJobs } from "./index";

try {
  const results = await runAllJobs();
  console.log(JSON.stringify(results, null, 2));
  await prisma.$disconnect();
  process.exit(0);
} catch (err) {
  console.error("Error ejecutando los jobs:", err instanceof Error ? err.message : err);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
}
