import { Router } from "express";
import { requireSubscriber } from "../../middleware/auth";
import { plantingSummary } from "./service";

export function plantingRouter(): Router {
  const r = Router();
  r.get("/summary", requireSubscriber, async (_req, res) => {
    res.json(await plantingSummary());
  });
  return r;
}
