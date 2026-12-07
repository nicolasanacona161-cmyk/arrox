import type { CookieOptions, NextFunction, Request, Response } from "express";
import { prisma, type Session, type User } from "@arrox/database";
import { env } from "../config/env";
import { DAY_MS } from "../lib/dates";
import { randomToken, sha256Hex } from "../lib/crypto";

export const SESSION_COOKIE = "arrox_session";

export interface AuthContext {
  user: User;
  session: Session;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: "/",
    signed: true,
    maxAge: env.SESSION_DAYS * DAY_MS,
  };
}

/** Crea una sesión en BD (solo el SHA-256 del token) y pone la cookie. */
export async function startSession(req: Request, res: Response, userId: string): Promise<void> {
  const token = randomToken(32);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256Hex(token),
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
      ip: req.ip ?? null,
      expiresAt: new Date(Date.now() + env.SESSION_DAYS * DAY_MS),
    },
  });
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
}

export function clearSessionCookie(res: Response): void {
  const { maxAge: _maxAge, ...opts } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, opts);
}

function readToken(req: Request): string | null {
  const signed = (req.signedCookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
  if (typeof signed === "string" && signed.length > 0) return signed;
  return null;
}

/** Carga la sesión (si existe y es válida) en req.auth. Nunca falla: los guards deciden. */
export async function loadSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = readToken(req);
  if (!token) return next();
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { user: true },
  });
  const expired = session ? session.expiresAt.getTime() <= Date.now() : false;
  if (!session || expired || session.user.disabledAt) {
    if (session && expired) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    }
    clearSessionCookie(res);
    return next();
  }
  const { user, ...rest } = session;
  req.auth = { user, session: rest };
  next();
}
