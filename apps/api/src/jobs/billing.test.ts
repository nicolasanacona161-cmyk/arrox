import "../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@arrox/database";
import { cleanupUsers, registerTendero, startTestServer } from "../test/helpers";
import { runRenewalJob, runRetryJob, runTrialEndJob } from "./billing";

let server: Awaited<ReturnType<typeof startTestServer>>;
const userIds: string[] = [];

before(async () => {
  server = await startTestServer();
});

after(async () => {
  await cleanupUsers(userIds);
  await server.close();
  await prisma.$disconnect();
});

const PAST = () => new Date(Date.now() - 60_000);

describe("jobs de facturación", () => {
  test("fin de prueba sin método de pago ⇒ EXPIRED + notificación (402 después)", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    await prisma.subscription.update({ where: { userId }, data: { trialEndsAt: PAST() } });

    const result = await runTrialEndJob();
    assert.ok((result.expired ?? 0) >= 1);
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { userId } });
    assert.equal(sub.status, "EXPIRED");
    const notif = await prisma.notification.findFirst({ where: { userId, title: "Tu prueba gratis terminó" } });
    assert.ok(notif);
    assert.equal((await client.get("/market/summary")).status, 402);

    // Idempotente: correrlo otra vez no crea otra notificación.
    await runTrialEndJob();
    assert.equal(await prisma.notification.count({ where: { userId, title: "Tu prueba gratis terminó" } }), 1);
  });

  test("fin de prueba con método de pago ⇒ cobra una sola vez y queda ACTIVE", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    await client.post("/billing/payment-source", {
      type: "CARD",
      token: "tok_test_12345",
      acceptanceToken: "mock_acceptance_token",
      personalDataAuthToken: "mock_personal_data_auth_token",
    });
    await prisma.subscription.update({ where: { userId }, data: { trialEndsAt: PAST() } });

    await runTrialEndJob();
    await runTrialEndJob();
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { userId } });
    assert.equal(sub.status, "ACTIVE");
    assert.equal(await prisma.payment.count({ where: { userId } }), 1, "no cobra doble el mismo periodo");
  });

  test("renovación: cancelAtPeriodEnd ⇒ CANCELED; sin método ⇒ PAST_DUE; gracia vencida ⇒ EXPIRED", async () => {
    const a = await registerTendero(server.baseUrl);
    const b = await registerTendero(server.baseUrl);
    userIds.push(a.userId, b.userId);
    const periodEnd = new Date(Date.now() - 4 * 86_400_000);
    await prisma.subscription.update({
      where: { userId: a.userId },
      data: { status: "ACTIVE", currentPeriodEnd: periodEnd, cancelAtPeriodEnd: true },
    });
    await prisma.subscription.update({
      where: { userId: b.userId },
      data: { status: "ACTIVE", currentPeriodEnd: periodEnd },
    });

    await runRenewalJob();
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { userId: a.userId } })).status, "CANCELED");
    assert.equal((await prisma.subscription.findUniqueOrThrow({ where: { userId: b.userId } })).status, "PAST_DUE");

    await runRetryJob();
    assert.equal(
      (await prisma.subscription.findUniqueOrThrow({ where: { userId: b.userId } })).status,
      "EXPIRED",
      "pasados 3 días de gracia",
    );
  });
});
