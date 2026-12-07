import { TEST_EVENTS_SECRET } from "../../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@arrox/database";
import { cleanupUsers, registerTendero, startTestServer, TestClient } from "../../test/helpers";
import { sha256Hex } from "../../lib/crypto";
import { integritySignature } from "../../integrations/wompi/signature";

let server: Awaited<ReturnType<typeof startTestServer>>;
const userIds: string[] = [];
const checksums: string[] = [];

before(async () => {
  server = await startTestServer();
});

after(async () => {
  await prisma.webhookEvent.deleteMany({ where: { checksum: { in: checksums } } });
  await cleanupUsers(userIds);
  await server.close();
  await prisma.$disconnect();
});

function wompiEvent(tx: { id: string; status: string; amount_in_cents: number; reference: string }, secret: string) {
  const timestamp = Math.floor(Date.now() / 1000);
  const properties = ["transaction.id", "transaction.status", "transaction.amount_in_cents"];
  const checksum = sha256Hex(`${tx.id}${tx.status}${tx.amount_in_cents}${timestamp}${secret}`);
  return {
    event: "transaction.updated",
    data: {
      transaction: {
        ...tx,
        currency: "COP",
        customer_email: "cliente@example.com",
        payment_method_type: "PSE",
        status_message: null,
      },
    },
    environment: "test",
    signature: { properties, checksum },
    timestamp,
    sent_at: new Date().toISOString(),
  };
}

describe("facturación (Wompi mock)", () => {
  test("firma de integridad = sha256(reference + amount + COP + secreto)", () => {
    assert.equal(
      integritySignature("ARX-CHK-ABC", 1_200_000, "COP", "secreto"),
      sha256Hex("ARX-CHK-ABC1200000COPsecreto"),
    );
  });

  test("wompi/config en mock devuelve tokens falsos", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const res = await client.get("/billing/wompi/config");
    assert.equal(res.status, 200);
    assert.equal(res.body.mode, "mock");
    assert.equal(res.body.priceCop, 12000);
    assert.ok(res.body.acceptanceToken);
    assert.ok(res.body.personalDataAuthToken);
  });

  test("checkout mock aprueba y deja ACTIVE con periodo de 30 días", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    // Prueba terminada: el periodo empieza ahora.
    await prisma.subscription.update({ where: { userId }, data: { status: "EXPIRED", trialEndsAt: new Date(Date.now() - 1000) } });

    const res = await client.post("/billing/checkout");
    assert.equal(res.status, 200);
    assert.match(res.body.reference, /^ARX-CHK-[A-Z0-9]{12}$/);
    assert.match(res.body.checkoutUrl, /\/panel\/suscripcion\/resultado\?id=mock&reference=ARX-CHK-/);

    const pay = await client.get(`/billing/payments/${res.body.reference}`);
    assert.equal(pay.status, 200);
    assert.equal(pay.body.status, "APPROVED");
    assert.equal(pay.body.amountCop, 12000);

    const sub = await client.get("/billing/subscription");
    assert.equal(sub.body.status, "ACTIVE");
    assert.equal(sub.body.hasAccess, true);
    const days = (new Date(sub.body.currentPeriodEnd).getTime() - new Date(sub.body.currentPeriodStart).getTime()) / 86_400_000;
    assert.equal(days, 30);
    assert.equal(sub.body.daysLeft, 30);

    const list = await client.get("/billing/payments");
    assert.equal(list.body.length, 1);

    // Otro usuario no puede ver ese pago.
    const other = await registerTendero(server.baseUrl);
    userIds.push(other.userId);
    assert.equal((await other.client.get(`/billing/payments/${res.body.reference}`)).status, 404);

    // Cancelar conserva el acceso hasta el fin del periodo; reanudar lo revierte.
    const cancel = await client.post("/billing/cancel");
    assert.equal(cancel.body.cancelAtPeriodEnd, true);
    assert.equal(cancel.body.hasAccess, true);
    const resume = await client.post("/billing/resume");
    assert.equal(resume.body.cancelAtPeriodEnd, false);
  });

  test("payment-source en prueba vigente no cobra; DELETE lo quita", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const res = await client.post("/billing/payment-source", {
      type: "CARD",
      token: "tok_test_12345",
      acceptanceToken: "mock_acceptance_token",
      personalDataAuthToken: "mock_personal_data_auth_token",
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, "TRIALING");
    assert.equal(res.body.paymentMethod.label, "VISA •••• 4242");
    assert.equal(await prisma.payment.count({ where: { userId } }), 0, "no cobra durante la prueba");

    const del = await client.delete("/billing/payment-source");
    assert.equal(del.body.paymentMethod, null);
  });

  test("payment-source con suscripción vencida cobra el primer mes (mock)", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    await prisma.subscription.update({ where: { userId }, data: { status: "EXPIRED" } });
    const res = await client.post("/billing/payment-source", {
      type: "NEQUI",
      token: "nequi_test_12345",
      acceptanceToken: "mock_acceptance_token",
      personalDataAuthToken: "mock_personal_data_auth_token",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ACTIVE");
    const payments = await prisma.payment.findMany({ where: { userId } });
    assert.equal(payments.length, 1);
    assert.match(payments[0]!.reference, /^ARX-[A-Z0-9]{8}-\d{8}-1$/);
    assert.ok(payments[0]!.appliedAt);
  });

  test("webhook: firma inválida ⇒ rechazado; válida ⇒ 200 e idempotente", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const sub = await prisma.subscription.update({
      where: { userId },
      data: { status: "EXPIRED", trialEndsAt: new Date(Date.now() - 1000) },
    });
    const reference = `ARX-CHK-WH${Date.now()}`;
    await prisma.payment.create({
      data: { userId, subscriptionId: sub.id, reference, amountInCents: 1_200_000, currency: "COP" },
    });
    const tx = { id: `12345-${Date.now()}`, status: "APPROVED", amount_in_cents: 1_200_000, reference };
    const anon = new TestClient(server.baseUrl);

    // Firma con otro secreto ⇒ 401 y no se registra.
    const forged = wompiEvent(tx, "secreto-equivocado");
    const bad = await anon.request("POST", "/webhooks/wompi", { body: forged, csrf: false });
    assert.equal(bad.status, 401);
    assert.equal(await prisma.webhookEvent.count({ where: { checksum: forged.signature.checksum } }), 0);
    assert.equal((await prisma.payment.findUniqueOrThrow({ where: { reference } })).status, "PENDING");

    // Monto alterado con la firma original ⇒ 401.
    const good = wompiEvent(tx, TEST_EVENTS_SECRET!);
    checksums.push(good.signature.checksum);
    const tampered = structuredClone(good);
    tampered.data.transaction.amount_in_cents = 100;
    assert.equal((await anon.request("POST", "/webhooks/wompi", { body: tampered, csrf: false })).status, 401);

    // Firma válida (sin cabecera CSRF: los webhooks están excluidos).
    const ok = await anon.request("POST", "/webhooks/wompi", { body: good, csrf: false });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const payment = await prisma.payment.findUniqueOrThrow({ where: { reference } });
    assert.equal(payment.status, "APPROVED");
    assert.equal(payment.wompiTransactionId, tx.id);
    assert.equal(payment.method, "PSE");
    assert.ok(payment.appliedAt);
    const after1 = await prisma.subscription.findUniqueOrThrow({ where: { userId } });
    assert.equal(after1.status, "ACTIVE");

    // Reenvío del mismo evento ⇒ 200, sin extender de nuevo.
    const again = await anon.request("POST", "/webhooks/wompi", { body: good, csrf: false });
    assert.equal(again.status, 200);
    assert.equal(again.body.duplicate, true);
    const after2 = await prisma.subscription.findUniqueOrThrow({ where: { userId } });
    assert.equal(after2.currentPeriodEnd?.getTime(), after1.currentPeriodEnd?.getTime());

    // Mismo pago con otro evento válido (otro timestamp) ⇒ tampoco se aplica dos veces.
    const later = wompiEvent(tx, TEST_EVENTS_SECRET!);
    later.timestamp += 5;
    later.signature.checksum = sha256Hex(`${tx.id}${tx.status}${tx.amount_in_cents}${later.timestamp}${TEST_EVENTS_SECRET}`);
    checksums.push(later.signature.checksum);
    assert.equal((await anon.request("POST", "/webhooks/wompi", { body: later, csrf: false })).status, 200);
    const after3 = await prisma.subscription.findUniqueOrThrow({ where: { userId } });
    assert.equal(after3.currentPeriodEnd?.getTime(), after1.currentPeriodEnd?.getTime());

    const notifs = await client.get("/notifications");
    assert.equal(notifs.body.filter((n: { title: string }) => n.title === "Pago aprobado").length, 1);
  });
});
