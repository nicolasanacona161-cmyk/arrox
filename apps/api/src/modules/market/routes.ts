import { Router } from "express";
import { z } from "zod";
import { prisma } from "@arrox/database";
import { isoDate } from "@arrox/shared";
import { requireAuth, requireSubscriber } from "../../middleware/auth";
import { notFound } from "../../lib/errors";
import { parseWith } from "../../lib/http";
import { toProductDTO } from "../../lib/mappers";
import { marketSummary, priceHistory } from "./service";

const historyQuery = z.object({
  productId: z.string().min(1, "productId es obligatorio"),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

export function marketRouter(): Router {
  const r = Router();

  r.get("/products", requireAuth, async (_req, res) => {
    const products = await prisma.product.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    res.json(products.map(toProductDTO));
  });

  r.get("/summary", requireSubscriber, async (_req, res) => {
    res.json(await marketSummary());
  });

  r.get("/history", requireSubscriber, async (req, res) => {
    const q = parseWith(historyQuery, req.query);
    const product = await prisma.product.findUnique({ where: { id: q.productId }, select: { id: true, active: true } });
    if (!product || !product.active) throw notFound("Producto no encontrado");
    res.json(await priceHistory(q.productId, q.from, q.to));
  });

  return r;
}
