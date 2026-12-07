/**
 * Cliente Prisma compartido (API y jobs). Usa el driver adapter de `pg` (Prisma 7).
 * Uso:  import { prisma } from "@arrox/database";
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

const globalForPrisma = globalThis as unknown as { __arroxPrisma?: PrismaClient };

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL no está definida. Copia .env.example a .env");
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export const prisma: PrismaClient = globalForPrisma.__arroxPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.__arroxPrisma = prisma;
