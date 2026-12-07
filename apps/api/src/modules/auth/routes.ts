import { Router } from "express";
import { prisma } from "@arrox/database";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from "@arrox/shared";
import { requireAuth } from "../../middleware/auth";
import { forgotPasswordLimiters, loginLimiter, registerLimiter, resetPasswordLimiter } from "../../middleware/rate-limit";
import { clearSessionCookie, startSession } from "../../middleware/session";
import { validateBody } from "../../middleware/validate";
import { getAuth } from "../../lib/http";
import { logger } from "../../lib/logger";
import { buildMe, registerUser, requestPasswordReset, resetPassword, updateProfile, verifyCredentials } from "./service";

/** Rutas /auth/* */
export function authRouter(): Router {
  const r = Router();

  r.post("/register", registerLimiter(), validateBody(registerSchema), async (req, res) => {
    const user = await registerUser(req.body);
    await startSession(req, res, user.id);
    res.status(201).json(await buildMe(user));
  });

  r.post("/login", validateBody(loginSchema), loginLimiter(), async (req, res) => {
    const user = await verifyCredentials(req.body.email, req.body.password);
    await startSession(req, res, user.id);
    res.json(await buildMe(user));
  });

  r.post("/logout", requireAuth, async (req, res) => {
    const { session } = getAuth(req);
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    clearSessionCookie(res);
    res.status(204).end();
  });

  r.get("/me", requireAuth, async (req, res) => {
    res.json(await buildMe(getAuth(req).user));
  });

  r.post("/forgot-password", validateBody(forgotPasswordSchema), ...forgotPasswordLimiters(), async (req, res) => {
    // Se responde 204 de inmediato y el trabajo sigue en segundo plano: el tiempo de respuesta
    // no revela si el correo existe.
    requestPasswordReset(req.body.email).catch((err) => logger.error({ err }, "error en forgot-password"));
    res.status(204).end();
  });

  r.post("/reset-password", resetPasswordLimiter(), validateBody(resetPasswordSchema), async (req, res) => {
    await resetPassword(req.body.token, req.body.password);
    clearSessionCookie(res);
    res.status(204).end();
  });

  return r;
}

/** Ruta PATCH /me */
export function meRouter(): Router {
  const r = Router();
  r.patch("/", requireAuth, validateBody(updateProfileSchema), async (req, res) => {
    res.json(await updateProfile(getAuth(req).user.id, req.body));
  });
  return r;
}
