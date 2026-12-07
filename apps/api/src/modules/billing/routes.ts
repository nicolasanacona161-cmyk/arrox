import { Router } from "express";
import { prisma } from "@arrox/database";
import { createPaymentSourceSchema, PLAN, type WompiConfigDTO } from "@arrox/shared";
import { requireAuth } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { getAuth, param } from "../../lib/http";
import { toPaymentDTO } from "../../lib/mappers";
import { getWompi } from "../../integrations/wompi/client";
import {
  addPaymentSource,
  cancelSubscription,
  createCheckout,
  getOrCreateSubscription,
  getPaymentForUser,
  getSubscriptionDTO,
  removePaymentSource,
  resumeSubscription,
} from "./service";

export function billingRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.get("/subscription", async (req, res) => {
    const { user } = getAuth(req);
    await getOrCreateSubscription(user.id);
    res.json(await getSubscriptionDTO(user.id));
  });

  r.get("/wompi/config", async (_req, res) => {
    const wompi = getWompi();
    const tokens = await wompi.getAcceptanceTokens();
    const dto: WompiConfigDTO = {
      mode: wompi.mode,
      publicKey: wompi.publicKey,
      apiBaseUrl: wompi.apiBaseUrl,
      ...tokens,
      priceCop: PLAN.priceCop,
    };
    res.json(dto);
  });

  r.post("/payment-source", validateBody(createPaymentSourceSchema), async (req, res) => {
    res.json(await addPaymentSource(getAuth(req).user, req.body));
  });

  r.delete("/payment-source", async (req, res) => {
    res.json(await removePaymentSource(getAuth(req).user.id));
  });

  r.post("/checkout", async (req, res) => {
    res.json(await createCheckout(getAuth(req).user));
  });

  r.get("/payments", async (req, res) => {
    const payments = await prisma.payment.findMany({
      where: { userId: getAuth(req).user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json(payments.map((p) => toPaymentDTO(p)));
  });

  r.get("/payments/:reference", async (req, res) => {
    res.json(await getPaymentForUser(getAuth(req).user.id, param(req, "reference")));
  });

  r.post("/cancel", async (req, res) => {
    res.json(await cancelSubscription(getAuth(req).user.id));
  });

  r.post("/resume", async (req, res) => {
    res.json(await resumeSubscription(getAuth(req).user.id));
  });

  return r;
}
