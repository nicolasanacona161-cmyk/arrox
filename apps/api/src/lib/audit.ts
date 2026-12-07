import type { Request } from "express";
import { prisma, Prisma } from "@arrox/database";
import { logger } from "./logger";

type Db = Prisma.TransactionClient | typeof prisma;

/** Registra una acción en AuditLog. Nunca incluir contraseñas ni tokens en `data`. */
export async function audit(
  req: Request | null,
  action: string,
  entity: string,
  entityId: string | null,
  data?: Record<string, unknown>,
  db: Db = prisma,
): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        actorId: req?.auth?.user.id ?? null,
        action,
        entity,
        entityId,
        data: (data ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: req?.ip ?? null,
      },
    });
  } catch (err) {
    // La auditoría dentro de una transacción debe propagar el error; fuera de ella solo se registra.
    if (db !== prisma) throw err;
    logger.error({ err, action, entity }, "no se pudo escribir la auditoría");
  }
}
