import express, { Router, type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { prisma } from "@arrox/database";
import { env } from "./config/env";
import { csrfGuard } from "./middleware/csrf";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { apiLimiter } from "./middleware/rate-limit";
import { requestLogger } from "./middleware/request-logger";
import { loadSession } from "./middleware/session";
import { adminRouter } from "./modules/admin/routes";
import { authRouter, meRouter } from "./modules/auth/routes";
import { billingRouter } from "./modules/billing/routes";
import { forecastsRouter } from "./modules/forecasts/routes";
import { marketRouter } from "./modules/market/routes";
import { alertsRouter } from "./modules/alerts/routes";
import { notificationsRouter } from "./modules/notifications/routes";
import { plantingRouter } from "./modules/planting/routes";
import { publicRouter } from "./modules/public/routes";
import { webhooksRouter } from "./modules/webhooks/routes";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxy);
  app.set("etag", false);

  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  // En producción la web reenvía /api/* (mismo dominio). CORS solo permite WEB_URL con credenciales.
  app.use(
    cors({
      origin: [env.WEB_URL],
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-Requested-With"],
      maxAge: 600,
    }),
  );
  app.use(requestLogger);

  const api = Router();

  // Webhooks antes del parser JSON global: usan su propio parser crudo y no llevan CSRF ni sesión.
  api.use("/webhooks", webhooksRouter());

  api.use(express.json({ limit: "100kb" }));
  api.use(cookieParser(env.SESSION_SECRET));
  api.use(apiLimiter());
  api.use(csrfGuard);
  api.use(loadSession);
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  api.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: "up" });
    } catch {
      res.status(503).json({ ok: false, db: "down" });
    }
  });

  api.use("/auth", authRouter());
  api.use("/me", meRouter());
  api.use("/public", publicRouter());
  api.use("/market", marketRouter());
  api.use("/forecasts", forecastsRouter());
  api.use("/notifications", notificationsRouter());
  api.use("/alerts", alertsRouter());
  api.use("/planting", plantingRouter());
  api.use("/billing", billingRouter());
  api.use("/admin", adminRouter());

  app.use("/api/v1", api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
