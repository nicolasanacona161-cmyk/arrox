import { Router } from "express";
import { z } from "zod";
import { prisma, Prisma } from "@arrox/database";
import {
  adminUpdateSubscriptionSchema,
  bulkPricesSchema,
  editForecastSchema,
  FORECAST_STATUSES,
  generateForecastSchema,
  isoDate,
  paginationSchema,
  PAYMENT_STATUSES,
  plantingIntentionSchema,
  productSchema,
  rejectForecastSchema,
} from "@arrox/shared";
import { requireAdmin } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { audit } from "../../lib/audit";
import { parseIsoDate } from "../../lib/dates";
import { badRequest, notFound } from "../../lib/errors";
import { param, parseWith } from "../../lib/http";
import {
  forecastInclude,
  toAuditLogDTO,
  toForecastDTO,
  toPaymentDTO,
  toPriceEntryDTO,
  toProductDTO,
} from "../../lib/mappers";
import {
  approveForecast,
  editForecast,
  generateForecast,
  getAdminForecast,
  publishForecast,
  rejectForecast,
} from "./forecast.service";
import { adminStats, adminUpdateSubscription, bulkUpsertPrices, listUsers, priceGrid } from "./service";
import { listPlanting, periodLabel, saveIntention } from "../planting/service";

const pricesQuery = z.object({
  productId: z.string().min(1).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});
const gridQuery = z.object({ weeks: z.coerce.number().int().min(1).max(104).default(12) });
const forecastListQuery = z.object({ status: z.enum(FORECAST_STATUSES).optional() });
const paymentsQuery = paginationSchema.extend({ status: z.enum(PAYMENT_STATUSES).optional() });

export function adminRouter(): Router {
  const r = Router();
  r.use(requireAdmin);

  r.get("/stats", async (_req, res) => {
    res.json(await adminStats());
  });

  r.get("/products", async (_req, res) => {
    const products = await prisma.product.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
    res.json(products.map(toProductDTO));
  });

  r.post("/products", validateBody(productSchema), async (req, res) => {
    const input = req.body as z.output<typeof productSchema>;
    const product = await prisma.$transaction(async (tx) => {
      if (input.isReference)
        await tx.product.updateMany({ where: { isReference: true }, data: { isReference: false } });
      return tx.product.create({ data: { ...input, brand: input.brand ?? null } });
    });
    await audit(req, "PRODUCT_CREATE", "Product", product.id, { ...input });
    res.status(201).json(toProductDTO(product));
  });

  r.patch("/products/:id", async (req, res) => {
    const id = param(req, "id");
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const input = parseWith(productSchema.partial(), raw);
    const before = await prisma.product.findUnique({ where: { id } });
    if (!before) throw notFound("Producto no encontrado");
    const data = Object.fromEntries(Object.entries(input).filter(([k]) => k in raw)) as Prisma.ProductUpdateInput;
    const product = await prisma.$transaction(async (tx) => {
      if (data.isReference === true) {
        await tx.product.updateMany({ where: { isReference: true, NOT: { id } }, data: { isReference: false } });
      }
      return tx.product.update({ where: { id }, data });
    });
    await audit(req, "PRODUCT_UPDATE", "Product", id, { changes: data });
    res.json(toProductDTO(product));
  });

  r.get("/prices", async (req, res) => {
    const q = parseWith(pricesQuery, req.query);
    const entries = await prisma.priceEntry.findMany({
      where: {
        ...(q.productId ? { productId: q.productId } : {}),
        ...(q.from || q.to
          ? { date: { ...(q.from ? { gte: parseIsoDate(q.from) } : {}), ...(q.to ? { lte: parseIsoDate(q.to) } : {}) } }
          : {}),
      },
      orderBy: [{ date: "desc" }, { productId: "asc" }],
      take: 5000,
    });
    res.json(entries.map(toPriceEntryDTO));
  });

  r.get("/prices/grid", async (req, res) => {
    const q = parseWith(gridQuery, req.query);
    res.json(await priceGrid(q.weeks));
  });

  r.post("/prices/bulk", validateBody(bulkPricesSchema), async (req, res) => {
    res.json(await bulkUpsertPrices(req, req.body));
  });

  r.delete("/prices/:id", async (req, res) => {
    const id = param(req, "id");
    const entry = await prisma.priceEntry.findUnique({ where: { id } });
    if (!entry) throw notFound("Precio no encontrado");
    await prisma.priceEntry.delete({ where: { id } });
    await audit(req, "PRICE_DELETE", "PriceEntry", id, { ...toPriceEntryDTO(entry) });
    res.status(204).end();
  });

  // Siembra: los datos del DANE se cargan con `npm run db:import-enam`; aquí solo las intenciones de siembra.
  r.get("/planting", async (_req, res) => {
    res.json(await listPlanting());
  });

  r.post("/planting/intention", validateBody(plantingIntentionSchema), async (req, res) => {
    const saved = await saveIntention(req.body, req.auth?.user.id ?? null);
    await audit(req, "PLANTING_INTENTION_SAVE", "PlantingReport", saved.id, {
      period: periodLabel(saved.year, saved.semester),
      plantedHa: saved.plantedHa,
      source: saved.source,
    });
    res.status(201).json({ ok: true });
  });

  r.delete("/planting/:id", async (req, res) => {
    const id = param(req, "id");
    const row = await prisma.plantingReport.findUnique({ where: { id } });
    if (!row) throw notFound("Dato de siembra no encontrado");
    if (row.kind !== "INTENTION") throw badRequest("Los datos del DANE no se borran desde aquí");
    await prisma.plantingReport.delete({ where: { id } });
    await audit(req, "PLANTING_INTENTION_DELETE", "PlantingReport", id, {
      period: periodLabel(row.year, row.semester),
      plantedHa: row.plantedHa,
    });
    res.status(204).end();
  });

  r.post("/forecasts/generate", validateBody(generateForecastSchema), async (req, res) => {
    res.status(201).json(await generateForecast(req, req.body));
  });

  r.get("/forecasts", async (req, res) => {
    const q = parseWith(forecastListQuery, req.query);
    const list = await prisma.forecast.findMany({
      where: q.status ? { status: q.status } : {},
      orderBy: { createdAt: "desc" },
      take: 100,
      include: forecastInclude,
    });
    res.json(list.map((f) => toForecastDTO(f, { admin: true })));
  });

  r.get("/forecasts/:id", async (req, res) => {
    res.json(await getAdminForecast(param(req, "id")));
  });

  r.patch("/forecasts/:id", validateBody(editForecastSchema), async (req, res) => {
    res.json(await editForecast(req, param(req, "id"), req.body));
  });

  r.post("/forecasts/:id/approve", async (req, res) => {
    res.json(await approveForecast(req, param(req, "id")));
  });

  r.post("/forecasts/:id/publish", async (req, res) => {
    res.json(await publishForecast(req, param(req, "id")));
  });

  r.post("/forecasts/:id/reject", validateBody(rejectForecastSchema), async (req, res) => {
    res.json(await rejectForecast(req, param(req, "id"), req.body.reason));
  });

  r.get("/users", async (req, res) => {
    const q = parseWith(paginationSchema, req.query);
    res.json(await listUsers(q.page, q.pageSize, q.q));
  });

  r.post("/users/:id/subscription", validateBody(adminUpdateSubscriptionSchema), async (req, res) => {
    res.json(await adminUpdateSubscription(req, param(req, "id"), req.body));
  });

  r.get("/payments", async (req, res) => {
    const q = parseWith(paymentsQuery, req.query);
    const where: Prisma.PaymentWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { reference: { contains: q.q, mode: "insensitive" } },
              { user: { email: { contains: q.q, mode: "insensitive" } } },
              { user: { businessName: { contains: q.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        include: { user: { select: { id: true, email: true, businessName: true } } },
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ items: items.map((p) => toPaymentDTO(p, p.user)), page: q.page, pageSize: q.pageSize, total });
  });

  r.get("/audit", async (req, res) => {
    const q = parseWith(paginationSchema, req.query);
    const where: Prisma.AuditLogWhereInput = q.q
      ? {
          OR: [
            { action: { contains: q.q, mode: "insensitive" } },
            { entity: { contains: q.q, mode: "insensitive" } },
            { entityId: q.q },
          ],
        }
      : {};
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    res.json({ items: items.map(toAuditLogDTO), page: q.page, pageSize: q.pageSize, total });
  });

  return r;
}
