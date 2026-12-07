import { Router } from "express";
import { priceAlertSchema } from "@arrox/shared";
import { requireAuth } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { getAuth, param } from "../../lib/http";
import { listAlerts, saveAlert } from "./service";

export function alertsRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.get("/", async (req, res) => {
    res.json(await listAlerts(getAuth(req).user.id));
  });

  r.put("/:productId", validateBody(priceAlertSchema), async (req, res) => {
    const userId = getAuth(req).user.id;
    await saveAlert(userId, param(req, "productId"), req.body);
    res.json(await listAlerts(userId));
  });

  return r;
}
