/**
 * Lógica de suscripciones y pagos (Wompi). La usan las rutas de billing, el webhook y los jobs.
 * Reglas clave:
 *  - Un pago APPROVED se aplica UNA sola vez (Payment.appliedAt, dentro de una transacción de BD).
 *  - Las renovaciones usan referencias únicas por periodo (ARX-<sub>-<yyyymmdd>-<n>) y nunca se cobra
 *    si ya hay un pago PENDING o APPROVED para ese mismo periodo.
 */
import { prisma, Prisma, type Payment, type PaymentSource, type Subscription, type User } from "@arrox/database";
import { PLAN, type CreatePaymentSourceInput, type CheckoutDTO, type SubscriptionDTO, type PaymentDTO } from "@arrox/shared";
import { env } from "../../config/env";
import { addDays, compactDate, DAY_MS, maxDate } from "../../lib/dates";
import { conflict, notFound } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { randomCode } from "../../lib/crypto";
import { toPaymentDTO, toSubscriptionDTO } from "../../lib/mappers";
import { CURRENCY, getWompi, type WompiTransaction } from "../../integrations/wompi/client";
import { notifyInApp } from "../../services/notify";
import { subscriptionHasAccess } from "./access";

type Db = Prisma.TransactionClient | typeof prisma;

/** Reintentos de cobro: el inicial + a las 24 h + a las 48 h. */
export const MAX_CHARGE_ATTEMPTS = 3;
export const RETRY_DELAY_MS = DAY_MS;

export async function ensurePlan(db: Db = prisma): Promise<void> {
  await db.plan.upsert({
    where: { code: PLAN.code },
    update: {},
    create: {
      code: PLAN.code,
      name: PLAN.name,
      priceCop: PLAN.priceCop,
      trialDays: PLAN.trialDays,
      periodDays: PLAN.periodDays,
    },
  });
}

/** Suscripción del usuario; si no tiene (p. ej. el admin) se crea EXPIRED, sin prueba. */
export async function getOrCreateSubscription(userId: string): Promise<Subscription> {
  const existing = await prisma.subscription.findUnique({ where: { userId } });
  if (existing) return existing;
  await ensurePlan();
  return prisma.subscription.upsert({
    where: { userId },
    update: {},
    create: { userId, planCode: PLAN.code, status: "EXPIRED", priceCop: PLAN.priceCop },
  });
}

export async function getSubscriptionDTO(userId: string): Promise<SubscriptionDTO | null> {
  const sub = await prisma.subscription.findUnique({ where: { userId }, include: { paymentSource: true } });
  return sub ? toSubscriptionDTO(sub) : null;
}

async function subscriptionDTOById(id: string): Promise<SubscriptionDTO> {
  const sub = await prisma.subscription.findUniqueOrThrow({ where: { id }, include: { paymentSource: true } });
  return toSubscriptionDTO(sub);
}

// ───────────────────────── Aplicación de pagos ─────────────────────────

/**
 * Aplica un pago aprobado a la suscripción una sola vez.
 * Nuevo periodo: desde max(ahora, fin del periodo actual, fin de la prueba vigente) + periodDays.
 * (Se respeta lo que quede de prueba para no "comerse" días ya regalados.)
 */
export async function applyApprovedPayment(paymentId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.payment.updateMany({
      where: { id: paymentId, status: "APPROVED", appliedAt: null },
      data: { appliedAt: now },
    });
    if (claimed.count === 0) return false;

    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const sub = payment.subscriptionId
      ? await tx.subscription.findUnique({ where: { id: payment.subscriptionId } })
      : await tx.subscription.findUnique({ where: { userId: payment.userId } });
    if (!sub) {
      logger.error({ paymentId }, "pago aprobado sin suscripción asociada");
      return true;
    }
    const start = maxDate(
      now,
      sub.status === "ACTIVE" || sub.status === "PAST_DUE" ? sub.currentPeriodEnd : null,
      sub.status === "TRIALING" ? sub.trialEndsAt : null,
    );
    const end = addDays(start, payment.periodDays);
    await tx.subscription.update({
      where: { id: sub.id },
      data: {
        status: "ACTIVE",
        currentPeriodStart: start,
        currentPeriodEnd: end,
        failedAttempts: 0,
        nextRetryAt: null,
        canceledAt: null,
      },
    });
    if (!payment.subscriptionId) {
      await tx.payment.update({ where: { id: payment.id }, data: { subscriptionId: sub.id } });
    }
    await notifyInApp(
      {
        userId: payment.userId,
        type: "BILLING",
        title: "Pago aprobado",
        body: `Recibimos tu pago de ${formatCop(payment.amountInCents / 100)}. Tu plan está activo hasta el ${end.toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}.`,
        link: "/panel/suscripcion",
      },
      tx,
    );
    return true;
  });
}

function formatCop(value: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);
}

function isCheckoutReference(reference: string): boolean {
  return reference.startsWith("ARX-CHK-");
}

/** Cobro fallido: avisa al usuario y, si era un cobro recurrente, programa reintento / PAST_DUE. */
async function handlePaymentFailure(payment: Payment): Promise<void> {
  await notifyInApp({
    userId: payment.userId,
    type: "BILLING",
    title: "Tu pago no fue aprobado",
    body: "No pudimos cobrar tu plan. Revisa tu medio de pago o paga con PSE, Nequi o tarjeta desde Mi suscripción.",
    link: "/panel/suscripcion",
  });
  if (isCheckoutReference(payment.reference) || !payment.subscriptionId) return;
  const sub = await prisma.subscription.findUnique({ where: { id: payment.subscriptionId } });
  if (!sub || !["TRIALING", "ACTIVE", "PAST_DUE"].includes(sub.status)) return;
  const attempts = sub.failedAttempts + 1;
  await prisma.subscription.update({
    where: { id: sub.id },
    data: {
      status: "PAST_DUE",
      failedAttempts: attempts,
      nextRetryAt: attempts < MAX_CHARGE_ATTEMPTS ? new Date(Date.now() + RETRY_DELAY_MS) : null,
    },
  });
}

/**
 * Actualiza un pago con el estado que reporta Wompi (webhook, consulta o respuesta del cobro).
 * Idempotente: aplicar dos veces el mismo APPROVED no extiende dos veces el periodo.
 */
export async function applyTransactionUpdate(tx: WompiTransaction): Promise<Payment | null> {
  const payment = await prisma.payment.findUnique({ where: { reference: tx.reference } });
  if (!payment) {
    logger.warn({ reference: tx.reference }, "wompi: transacción con referencia desconocida");
    return null;
  }

  let status = tx.status;
  let statusMessage = tx.statusMessage;
  if (status === "APPROVED" && (tx.amountInCents !== payment.amountInCents || tx.currency !== payment.currency)) {
    // Nunca aplicar un pago por un monto distinto al esperado.
    logger.error(
      { reference: tx.reference, expected: payment.amountInCents, got: tx.amountInCents },
      "wompi: monto o moneda no coinciden",
    );
    status = "ERROR";
    statusMessage = "El monto pagado no coincide con el del plan";
  }

  // Un pago ya aprobado no retrocede (eventos fuera de orden).
  if (payment.status === "APPROVED" && status !== "APPROVED" && status !== "VOIDED") {
    return payment;
  }

  const previous = payment.status;
  const updated = await prisma.payment.update({
    where: { id: payment.id },
    data: {
      status,
      statusMessage,
      wompiTransactionId: tx.id || payment.wompiTransactionId,
      method: tx.paymentMethodType ?? payment.method,
      raw: tx.raw as Prisma.InputJsonValue,
    },
  });

  if (status === "APPROVED") {
    await applyApprovedPayment(updated.id);
  } else if ((status === "DECLINED" || status === "ERROR" || status === "VOIDED") && previous === "PENDING") {
    await handlePaymentFailure(updated);
  }
  return prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
}

// ───────────────────────── Cobros recurrentes ─────────────────────────

function renewalPrefix(sub: Subscription, periodKey: Date): string {
  return `ARX-${sub.id.slice(-8).toUpperCase()}-${compactDate(periodKey)}-`;
}

/**
 * Cobra un periodo con la fuente de pago guardada.
 * `periodKey` identifica el periodo (fecha en que empieza): si ya hay un pago PENDING o APPROVED
 * con ese prefijo, no se cobra de nuevo.
 */
export async function chargeSubscription(
  subscriptionId: string,
  periodKey: Date,
): Promise<Payment | null> {
  const sub = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    include: { user: true, paymentSource: true },
  });
  if (!sub || !sub.paymentSource || sub.paymentSource.status !== "AVAILABLE") return null;

  const prefix = renewalPrefix(sub, periodKey);
  const previous = await prisma.payment.findMany({
    where: { subscriptionId: sub.id, reference: { startsWith: prefix } },
    select: { status: true },
  });
  if (previous.some((p) => p.status === "PENDING" || p.status === "APPROVED")) return null;

  const reference = `${prefix}${previous.length + 1}`;
  const amountInCents = sub.priceCop * 100;
  let payment: Payment;
  try {
    payment = await prisma.payment.create({
      data: {
        userId: sub.userId,
        subscriptionId: sub.id,
        reference,
        amountInCents,
        currency: CURRENCY,
        method: sub.paymentSource.type,
        periodDays: PLAN.periodDays,
      },
    });
  } catch (err) {
    // Otra ejecución creó la misma referencia al mismo tiempo: no cobrar doble.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return null;
    throw err;
  }

  let tx: WompiTransaction;
  try {
    tx = await getWompi().createTransaction({
      reference,
      amountInCents,
      customerEmail: sub.user.email,
      paymentSourceId: sub.paymentSource.wompiPaymentSourceId,
    });
  } catch (err) {
    // Error de red: el pago queda PENDING y la conciliación lo consulta por referencia.
    logger.error({ err, reference }, "no se pudo crear la transacción recurrente");
    return payment;
  }
  if (!tx.id) {
    // Wompi rechazó la petición sin crear transacción.
    return applyTransactionUpdate({ ...tx, reference });
  }
  await prisma.payment.update({ where: { id: payment.id }, data: { wompiTransactionId: tx.id } });
  return applyTransactionUpdate(tx);
}

// ───────────────────────── Acciones del usuario ─────────────────────────

export async function addPaymentSource(user: User, input: CreatePaymentSourceInput): Promise<SubscriptionDTO> {
  const sub = await getOrCreateSubscription(user.id);
  const created = await getWompi().createPaymentSource({
    type: input.type,
    token: input.token,
    customerEmail: user.email,
    acceptanceToken: input.acceptanceToken,
    personalDataAuthToken: input.personalDataAuthToken,
  });

  const now = new Date();
  const source: PaymentSource = await prisma.$transaction(async (tx) => {
    await tx.paymentSource.updateMany({ where: { userId: user.id, status: "AVAILABLE" }, data: { status: "INACTIVE" } });
    const ps = await tx.paymentSource.create({
      data: {
        userId: user.id,
        type: input.type,
        wompiPaymentSourceId: created.id,
        label: created.label,
        status: created.status === "AVAILABLE" ? "AVAILABLE" : "INACTIVE",
      },
    });
    await tx.subscription.update({
      where: { id: sub.id },
      data: { paymentSourceId: ps.id, cancelAtPeriodEnd: false },
    });
    return ps;
  });

  // ¿Hay que cobrar ya? Solo si hoy no tiene acceso pagado/prueba vigente.
  const trialValid = sub.status === "TRIALING" && sub.trialEndsAt !== null && sub.trialEndsAt > now;
  const periodValid = sub.status === "ACTIVE" && sub.currentPeriodEnd !== null && sub.currentPeriodEnd > now;
  if (!trialValid && !periodValid && source.status === "AVAILABLE") {
    const periodKey = sub.status === "PAST_DUE" ? (sub.currentPeriodEnd ?? sub.trialEndsAt ?? now) : now;
    await chargeSubscription(sub.id, periodKey);
  }
  return subscriptionDTOById(sub.id);
}

export async function removePaymentSource(userId: string): Promise<SubscriptionDTO> {
  const sub = await getOrCreateSubscription(userId);
  await prisma.$transaction([
    prisma.subscription.update({ where: { id: sub.id }, data: { paymentSourceId: null } }),
    prisma.paymentSource.updateMany({ where: { userId, status: "AVAILABLE" }, data: { status: "INACTIVE" } }),
  ]);
  return subscriptionDTOById(sub.id);
}

export async function createCheckout(user: User): Promise<CheckoutDTO> {
  const sub = await getOrCreateSubscription(user.id);
  const reference = `ARX-CHK-${randomCode(12)}`;
  const amountInCents = sub.priceCop * 100;
  await prisma.payment.create({
    data: {
      userId: user.id,
      subscriptionId: sub.id,
      reference,
      amountInCents,
      currency: CURRENCY,
      periodDays: PLAN.periodDays,
    },
  });
  const wompi = getWompi();
  const checkoutUrl = wompi.checkoutUrl({
    reference,
    amountInCents,
    redirectUrl: `${env.WEB_URL}/panel/suscripcion/resultado`,
    customerEmail: user.email,
  });
  if (wompi.mode === "mock") {
    // Modo mock: el pago se aprueba de inmediato para poder probar todo el flujo sin llaves.
    await applyTransactionUpdate({
      id: `mock-${randomCode(12)}`,
      status: "APPROVED",
      reference,
      amountInCents,
      currency: CURRENCY,
      paymentMethodType: "CARD",
      statusMessage: "Aprobada (simulada)",
      raw: { mock: true },
    });
  }
  return { checkoutUrl, reference };
}

/** Consulta el estado en Wompi de un pago PENDING y lo actualiza. */
export async function refreshPendingPayment(payment: Payment): Promise<Payment> {
  const wompi = getWompi();
  if (payment.status !== "PENDING" || wompi.mode === "mock") return payment;
  try {
    const tx = payment.wompiTransactionId
      ? await wompi.getTransaction(payment.wompiTransactionId)
      : await wompi.findTransactionByReference(payment.reference);
    if (!tx) return payment;
    return (await applyTransactionUpdate({ ...tx, reference: payment.reference })) ?? payment;
  } catch (err) {
    logger.warn({ err, reference: payment.reference }, "no se pudo consultar el pago en Wompi");
    return payment;
  }
}

/**
 * Busca un pago por nuestra referencia o por el id de transacción de Wompi
 * (Wompi redirige al resultado agregando solo `?id=<transacción>`).
 */
export async function getPaymentForUser(userId: string, referenceOrTxId: string): Promise<PaymentDTO> {
  let payment = await prisma.payment.findFirst({
    where: { OR: [{ reference: referenceOrTxId }, { wompiTransactionId: referenceOrTxId }] },
  });
  if (!payment) {
    const wompi = getWompi();
    if (wompi.mode !== "mock") {
      const tx = await wompi.getTransaction(referenceOrTxId).catch(() => null);
      if (tx?.reference) payment = await prisma.payment.findUnique({ where: { reference: tx.reference } });
    }
  }
  if (!payment || payment.userId !== userId) throw notFound("Pago no encontrado");
  return toPaymentDTO(await refreshPendingPayment(payment));
}

export async function cancelSubscription(userId: string): Promise<SubscriptionDTO> {
  const sub = await getOrCreateSubscription(userId);
  if (!["TRIALING", "ACTIVE", "PAST_DUE"].includes(sub.status)) {
    throw conflict("Tu suscripción no está activa");
  }
  await prisma.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: true } });
  return subscriptionDTOById(sub.id);
}

export async function resumeSubscription(userId: string): Promise<SubscriptionDTO> {
  const sub = await getOrCreateSubscription(userId);
  if (!subscriptionHasAccess({ ...sub, cancelAtPeriodEnd: false })) {
    throw conflict("Tu suscripción ya terminó. Activa el plan de nuevo con un pago.");
  }
  await prisma.subscription.update({ where: { id: sub.id }, data: { cancelAtPeriodEnd: false, canceledAt: null } });
  return subscriptionDTOById(sub.id);
}
