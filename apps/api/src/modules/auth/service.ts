import bcrypt from "bcryptjs";
import { prisma, type User } from "@arrox/database";
import { PLAN, type MeDTO, type RegisterInput, type UpdateProfileInput, type UserDTO } from "@arrox/shared";
import { env } from "../../config/env";
import { addDays } from "../../lib/dates";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { badRequest, conflict, HttpError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { toSubscriptionDTO, toUserDTO } from "../../lib/mappers";
import { passwordResetEmail, sendEmailSafe } from "../../services/email";
import { ensurePlan } from "../billing/service";

export const BCRYPT_COST = 12;
const RESET_TOKEN_TTL_MS = 60 * 60_000;
/** Hash de relleno para que un correo inexistente tarde lo mismo que uno real (evita enumerar usuarios). */
const DUMMY_HASH = bcrypt.hashSync("arrox-dummy-password-1", BCRYPT_COST);

export async function buildMe(user: User): Promise<MeDTO> {
  const [sub, unread] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId: user.id }, include: { paymentSource: true } }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { user: toUserDTO(user), subscription: sub ? toSubscriptionDTO(sub) : null, unreadNotifications: unread };
}

export async function registerUser(input: RegisterInput): Promise<User> {
  const exists = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (exists) throw conflict("Ya existe una cuenta con ese correo");
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  await ensurePlan();
  const now = new Date();
  return prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      name: input.name,
      businessName: input.businessName,
      phone: input.phone,
      city: input.city,
      role: "TENDERO",
      acceptedTermsAt: now,
      lastLoginAt: now,
      subscription: {
        create: {
          planCode: PLAN.code,
          status: "TRIALING",
          priceCop: PLAN.priceCop,
          trialEndsAt: addDays(now, PLAN.trialDays),
        },
      },
      notifications: {
        create: {
          type: "SYSTEM",
          title: "¡Bienvenido a Arrox!",
          body: `Tienes ${PLAN.trialDays} días gratis para ver el precio del arroz y nuestras predicciones.`,
          link: "/panel",
        },
      },
    },
  });
}

/** Devuelve el usuario si las credenciales son correctas; si no, 401 con mensaje genérico. */
export async function verifyCredentials(email: string, password: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || user.disabledAt) {
    throw new HttpError(401, "UNAUTHENTICATED", "Correo o contraseña incorrectos");
  }
  return prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
}

/** Crea el token de recuperación y envía el correo. No revela si el correo existe. */
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.disabledAt) return;
  const token = randomToken(32);
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  });
  const link = `${env.WEB_URL}/restablecer?token=${encodeURIComponent(token)}`;
  const sent = await sendEmailSafe(passwordResetEmail(user.email, user.name, link));
  if (!sent) logger.warn({ userId: user.id }, "no se envió el correo de recuperación");
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256Hex(token) } });
  if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    throw badRequest("El enlace no es válido o ya venció. Pide uno nuevo.");
  }
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  await prisma.$transaction(async (tx) => {
    // Marca el token como usado de forma atómica (evita doble uso en paralelo).
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) throw badRequest("El enlace no es válido o ya venció. Pide uno nuevo.");
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: record.userId } });
    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
  });
}

export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<UserDTO> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.whatsappOptIn !== undefined ? { whatsappOptIn: input.whatsappOptIn } : {}),
    },
  });
  return toUserDTO(user);
}
