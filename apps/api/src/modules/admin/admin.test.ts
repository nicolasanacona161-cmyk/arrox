import "../../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@arrox/database";
import { cleanupUsers, loginTestAdmin, registerTendero, startTestServer, type TestClient } from "../../test/helpers";
import { addIsoDays, mondayOf, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";

let server: Awaited<ReturnType<typeof startTestServer>>;
let admin: TestClient;
const userIds: string[] = [];
const productIds: string[] = [];
const forecastIds: string[] = [];
let previouslyPublished: string[] = [];
const startedAt = new Date();

before(async () => {
  server = await startTestServer();
  const a = await loginTestAdmin(server.baseUrl);
  admin = a.client;
  userIds.push(a.userId);
  previouslyPublished = (await prisma.forecast.findMany({ where: { status: "PUBLISHED" }, select: { id: true } })).map((f) => f.id);
});

after(async () => {
  // Deja la BD de desarrollo como estaba: borra lo creado y restaura la predicción publicada.
  await prisma.notification.deleteMany({ where: { link: { in: forecastIds.map((id) => `/panel/predicciones/${id}`) } } });
  await prisma.outboundMessage.deleteMany({ where: { createdAt: { gte: startedAt }, channel: "WHATSAPP" } });
  await prisma.forecast.deleteMany({ where: { id: { in: forecastIds } } });
  if (previouslyPublished.length > 0) {
    await prisma.forecast.updateMany({ where: { id: { in: previouslyPublished } }, data: { status: "PUBLISHED" } });
  }
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await cleanupUsers(userIds);
  await server.close();
  await prisma.$disconnect();
});

describe("admin", () => {
  test("crea producto y carga precios en bloque (upsert + auditoría)", async () => {
    const slug = `prueba-${Date.now()}`;
    const created = await admin.post("/admin/products", {
      slug,
      name: "Arroz de prueba",
      category: "CORRIENTE",
      unit: "BULTO_50KG",
      active: false,
      sortOrder: 999,
    });
    assert.equal(created.status, 201);
    const productId: string = created.body.id;
    productIds.push(productId);
    assert.equal(created.body.unitKg, 50);

    const monday = mondayOf(parseIsoDate(todayIsoDate()));
    const dates = [0, 1, 2].map((w) => toIsoDate(new Date(monday.getTime() - w * 7 * 86_400_000)));
    const first = await admin.post("/admin/prices/bulk", {
      entries: dates.map((date, i) => ({ productId, date, priceCop: 150_000 + i * 1000, source: "Prueba" })),
    });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { created: 3, updated: 0 });

    const second = await admin.post("/admin/prices/bulk", {
      entries: [
        { productId, date: dates[0], priceCop: 155_000 },
        { productId, date: addIsoDays(dates[2]!, -7), priceCop: 149_000 },
      ],
    });
    assert.deepEqual(second.body, { created: 1, updated: 1 });

    const list = await admin.get(`/admin/prices?productId=${productId}`);
    assert.equal(list.body.length, 4);
    assert.equal(list.body.find((e: { date: string }) => e.date === dates[0]).priceCop, 155_000);

    const future = await admin.post("/admin/prices/bulk", {
      entries: [{ productId, date: addIsoDays(todayIsoDate(), 30), priceCop: 1 }],
    });
    assert.equal(future.status, 400);

    const unknown = await admin.post("/admin/prices/bulk", {
      entries: [{ productId: "no-existe", date: dates[0], priceCop: 1 }],
    });
    assert.equal(unknown.status, 400);

    const audit = await prisma.auditLog.findMany({ where: { action: "PRICE_BULK_UPSERT", createdAt: { gte: startedAt } } });
    assert.ok(audit.length >= 2, "la carga queda auditada");

    const grid = await admin.get("/admin/prices/grid?weeks=4");
    assert.equal(grid.status, 200);
    assert.ok(grid.body.dates.includes(dates[0]));

    const patched = await admin.patch(`/admin/products/${productId}`, { name: "Arroz de prueba 2" });
    assert.equal(patched.body.name, "Arroz de prueba 2");
    assert.equal(patched.body.sortOrder, 999, "PATCH parcial no pisa otros campos con defaults");
    assert.equal(patched.body.active, false);
  });

  test("generar → editar → aprobar → publicar; el tendero ve notificación y forecast", async () => {
    const tendero = await registerTendero(server.baseUrl);
    userIds.push(tendero.userId);

    const gen = await admin.post("/admin/forecasts/generate", { horizonWeeks: 8 });
    assert.equal(gen.status, 201, JSON.stringify(gen.body));
    const forecast = gen.body;
    forecastIds.push(forecast.id);
    assert.equal(forecast.status, "DRAFT");
    assert.equal(forecast.horizonWeeks, 8);
    assert.ok(forecast.items.length >= 1);
    assert.ok(forecast.headline.length >= 5);
    assert.match(forecast.headline, /subiría|bajaría|estable/);
    const item = forecast.items[0];
    assert.ok(item.explanation.some((l: string) => l.startsWith("[diagnóstico]")), "el admin ve diagnósticos");

    // Antes de publicar, el tendero no la ve.
    assert.equal((await tendero.client.get(`/forecasts/${forecast.id}`)).status, 404);

    // Editar: cambia el precio ⇒ recalcula changePct y trend.
    const newPrice = Math.round(item.currentPrice * 1.1);
    const edit = await admin.patch(`/admin/forecasts/${forecast.id}`, {
      headline: "El bulto de arroz subiría 10 % (ajuste del analista)",
      items: [{ id: item.id, predictedPrice: newPrice, adminNote: "Ajuste por cosecha" }],
    });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const edited = edit.body.items.find((i: { id: string }) => i.id === item.id);
    assert.equal(edited.predictedPrice, newPrice);
    assert.equal(edited.trend, "UP");
    assert.ok(Math.abs(edited.changePct - 10) < 0.1);
    assert.equal(edited.adminNote, "Ajuste por cosecha");
    const dbItem = await prisma.forecastItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(dbItem.modelPrice, item.predictedPrice, "modelPrice conserva el valor del motor");

    // No se puede publicar sin aprobar.
    assert.equal((await admin.post(`/admin/forecasts/${forecast.id}/publish`)).status, 409);

    const approve = await admin.post(`/admin/forecasts/${forecast.id}/approve`);
    assert.equal(approve.status, 200);
    assert.equal(approve.body.status, "APPROVED");
    assert.equal(approve.body.approvedBy.name, "Admin de Prueba");

    // Ya no se puede editar.
    assert.equal((await admin.patch(`/admin/forecasts/${forecast.id}`, { headline: "Otro titular" })).status, 409);

    const publish = await admin.post(`/admin/forecasts/${forecast.id}/publish`);
    assert.equal(publish.status, 200);
    assert.equal(publish.body.status, "PUBLISHED");
    assert.ok(publish.body.publishedAt);

    // Las publicadas anteriores quedan archivadas.
    const stillPublished = await prisma.forecast.findMany({ where: { status: "PUBLISHED" } });
    assert.deepEqual(stillPublished.map((f) => f.id), [forecast.id]);

    // El tendero ve la notificación…
    const notifs = await tendero.client.get("/notifications");
    const n = notifs.body.find((x: { type: string; link: string }) => x.type === "FORECAST_PUBLISHED" && x.link === `/panel/predicciones/${forecast.id}`);
    assert.ok(n, "notificación FORECAST_PUBLISHED");
    assert.equal(n.readAt, null);
    assert.equal((await tendero.client.post(`/notifications/${n.id}/read`)).status, 204);
    assert.equal((await tendero.client.post(`/notifications/read-all`)).status, 204);
    assert.equal((await tendero.client.get("/auth/me")).body.unreadNotifications, 0);

    // …y el forecast en /market/summary (sin diagnósticos internos).
    const summary = await tendero.client.get("/market/summary");
    assert.equal(summary.status, 200);
    assert.equal(summary.body.forecast.id, forecast.id);
    assert.equal(summary.body.forecast.headline, "El bulto de arroz subiría 10 % (ajuste del analista)");
    assert.ok(summary.body.prices.length >= 1);
    assert.ok(
      summary.body.forecast.items.every((i: { explanation: string[] }) => i.explanation.every((l) => !l.startsWith("[diagnóstico]"))),
    );
    assert.equal((await tendero.client.get(`/forecasts/${forecast.id}`)).status, 200);

    // WhatsApp queda encolado como SKIPPED (canal apagado).
    const outbound = await prisma.outboundMessage.findMany({ where: { userId: tendero.userId } });
    assert.equal(outbound.length, 1);
    assert.equal(outbound[0]!.status, "SKIPPED");

    // Auditoría del flujo completo.
    const actions = (
      await prisma.auditLog.findMany({ where: { entity: "Forecast", entityId: forecast.id }, select: { action: true } })
    ).map((a) => a.action);
    for (const a of ["FORECAST_GENERATE", "FORECAST_EDIT", "FORECAST_APPROVE", "FORECAST_PUBLISH"]) {
      assert.ok(actions.includes(a), `auditoría ${a}`);
    }
  });

  test("rechazar una predicción en borrador", async () => {
    const gen = await admin.post("/admin/forecasts/generate", { horizonWeeks: 4 });
    assert.equal(gen.status, 201);
    forecastIds.push(gen.body.id);
    const rej = await admin.post(`/admin/forecasts/${gen.body.id}/reject`, { reason: "Datos incompletos" });
    assert.equal(rej.status, 200);
    assert.equal(rej.body.status, "REJECTED");
    assert.equal(rej.body.rejectedReason, "Datos incompletos");
    assert.equal((await admin.post(`/admin/forecasts/${gen.body.id}/approve`)).status, 409);
  });

  test("usuarios, cambio manual de suscripción, pagos, auditoría y stats", async () => {
    const t = await registerTendero(server.baseUrl);
    userIds.push(t.userId);
    const users = await admin.get(`/admin/users?q=${encodeURIComponent(t.email)}`);
    assert.equal(users.status, 200);
    assert.equal(users.body.total, 1);
    assert.equal(users.body.items[0].subscription.status, "TRIALING");

    const act = await admin.post(`/admin/users/${t.userId}/subscription`, {
      action: "ACTIVATE_MANUAL",
      days: 30,
      note: "Pagó por Nequi",
    });
    assert.equal(act.status, 200);
    assert.equal(act.body.subscription.status, "ACTIVE");
    assert.equal(act.body.subscription.daysLeft, 30);

    const audit = await admin.get("/admin/audit?q=SUBSCRIPTION_ACTIVATE_MANUAL");
    assert.ok(audit.body.items.some((a: { entityId: string }) => a.entityId === act.body.subscription.id));

    assert.equal((await admin.get("/admin/payments?status=APPROVED")).status, 200);
    const stats = await admin.get("/admin/stats");
    assert.equal(stats.status, 200);
    assert.ok(stats.body.users.total >= 2);
    assert.equal(typeof stats.body.subscriptions.ACTIVE, "number");
  });
});
