import { Router } from "express";
import { prisma } from "@arrox/database";
import { requireSubscriber } from "../../middleware/auth";
import { notFound } from "../../lib/errors";
import { param } from "../../lib/http";
import { forecastInclude, toForecastDTO } from "../../lib/mappers";

const VISIBLE = ["PUBLISHED", "ARCHIVED"] as const;

/** Predicciones visibles para suscriptores (solo PUBLISHED y ARCHIVED). */
export function forecastsRouter(): Router {
  const r = Router();
  r.use(requireSubscriber);

  r.get("/", async (_req, res) => {
    const list = await prisma.forecast.findMany({
      where: { status: { in: [...VISIBLE] } },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 20,
      include: forecastInclude,
    });
    res.json(list.map((f) => toForecastDTO(f)));
  });

  r.get("/:id", async (req, res) => {
    const f = await prisma.forecast.findFirst({
      where: { id: param(req, "id"), status: { in: [...VISIBLE] } },
      include: forecastInclude,
    });
    if (!f) throw notFound("Predicción no encontrada");
    res.json(toForecastDTO(f));
  });

  return r;
}
