import { Router } from "express";
import { prisma } from "@arrox/database";
import { PLAN, type TeaserDTO } from "@arrox/shared";
import { currentPrice } from "../market/service";

/** Rutas públicas para la landing: sin cifras de predicción. */
export function publicRouter(): Router {
  const r = Router();

  r.get("/teaser", async (_req, res) => {
    const reference =
      (await prisma.product.findFirst({ where: { isReference: true, active: true } })) ??
      (await prisma.product.findFirst({ where: { active: true }, orderBy: { sortOrder: "asc" } }));
    const forecast = await prisma.forecast.findFirst({
      where: { status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      select: { publishedAt: true, items: { select: { productId: true, trend: true } } },
    });
    const ref = reference ? await currentPrice(reference) : null;
    const dto: TeaserDTO = {
      asOf: ref?.latest?.date ?? null,
      reference: ref,
      forecastTrend: forecast?.items.find((i) => i.productId === reference?.id)?.trend ?? null,
      lastPublishedAt: forecast?.publishedAt?.toISOString() ?? null,
    };
    res.set("Cache-Control", "public, max-age=60");
    res.json(dto);
  });

  r.get("/plan", (_req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    res.json({ code: PLAN.code, name: PLAN.name, priceCop: PLAN.priceCop, trialDays: PLAN.trialDays });
  });

  return r;
}
