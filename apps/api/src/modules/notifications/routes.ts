import { Router } from "express";
import { prisma } from "@arrox/database";
import { requireAuth } from "../../middleware/auth";
import { notFound } from "../../lib/errors";
import { getAuth, param } from "../../lib/http";
import { toNotificationDTO } from "../../lib/mappers";

/** Notificaciones dentro de la página (campanita). */
export function notificationsRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.get("/", async (req, res) => {
    const list = await prisma.notification.findMany({
      where: { userId: getAuth(req).user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json(list.map(toNotificationDTO));
  });

  r.post("/read-all", async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: getAuth(req).user.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.status(204).end();
  });

  r.post("/:id/read", async (req, res) => {
    const userId = getAuth(req).user.id;
    const id = param(req, "id");
    const n = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true, readAt: true } });
    if (!n) throw notFound("Notificación no encontrada");
    if (!n.readAt) await prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    res.status(204).end();
  });

  return r;
}
