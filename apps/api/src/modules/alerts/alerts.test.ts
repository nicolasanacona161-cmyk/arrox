import "../../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@arrox/database";
import { cleanupUsers, loginTestAdmin, registerTendero, startTestServer, type TestClient } from "../../test/helpers";
import { addIsoDays, mondayOf, parseIsoDate, toIsoDate, todayIsoDate } from "../../lib/dates";
import { crossesThreshold, sendForecastAlerts } from "./service";

let server: Awaited<ReturnType<typeof startTestServer>>;
let admin: TestClient;
const userIds: string[] = [];
let productId = "";
let forecastId = "";

before(async () => {
  server = await startTestServer();
  const a = await loginTestAdmin(server.baseUrl);
  admin = a.client;
  userIds.push(a.userId);
  const created = await admin.post("/admin/products", {
    slug: `alarma-${Date.now()}`,
    name: "Arroz alarma prueba",
    category: "CORRIENTE",
    unit: "BULTO_50KG",
    active: true,
    sortOrder: 999,
  });
  productId = created.body.id;
});

after(async () => {
  if (forecastId) await prisma.forecast.delete({ where: { id: forecastId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await cleanupUsers(userIds);
  await server.close();
  await prisma.$disconnect();
});

describe("alarmas de precio", () => {
  test("umbral: las subidas siempre cuentan, las bajadas solo si se piden", () => {
    assert.equal(crossesThreshold(3, 3, false), true);
    assert.equal(crossesThreshold(2.9, 3, false), false);
    assert.equal(crossesThreshold(-5, 3, false), false);
    assert.equal(crossesThreshold(-5, 3, true), true);
    assert.equal(crossesThreshold(-2, 3, true), false);
  });

  test("el tendero configura su alarma y suena una sola vez al cargar el precio", async () => {
    const t = await registerTendero(server.baseUrl);
    userIds.push(t.userId);

    const initial = await t.client.get("/alerts");
    assert.equal(initial.status, 200);
    const reference = initial.body.find((r: { product: { isReference: boolean } }) => r.product.isReference);
    if (reference) assert.equal(reference.alert?.active, true, "arranca con alarma en el producto de referencia");

    const saved = await t.client.put(`/alerts/${productId}`, { active: true, thresholdPct: 3, onDrop: false });
    assert.equal(saved.status, 200);
    const row = saved.body.find((r: { product: { id: string } }) => r.product.id === productId);
    assert.deepEqual(row.alert, { active: true, thresholdPct: 3, onDrop: false });

    const invalid = await t.client.put(`/alerts/${productId}`, { active: true, thresholdPct: 0, onDrop: false });
    assert.equal(invalid.status, 400);

    const thisWeek = toIsoDate(mondayOf(parseIsoDate(todayIsoDate())));
    const lastWeek = addIsoDays(thisWeek, -7);
    const load = await admin.post("/admin/prices/bulk", {
      entries: [
        { productId, date: lastWeek, priceCop: 100_000 },
        { productId, date: thisWeek, priceCop: 104_000 },
      ],
    });
    assert.equal(load.status, 200);
    assert.equal(load.body.alertsSent, 1);

    const notes = await t.client.get("/notifications");
    const alert = notes.body.find((n: { type: string }) => n.type === "PRICE_ALERT");
    assert.ok(alert, "llega la alarma");
    assert.match(alert.title, /subió/);
    assert.match(alert.body, /\+4,0 %/);

    const again = await admin.post("/admin/prices/bulk", {
      entries: [{ productId, date: thisWeek, priceCop: 106_000 }],
    });
    assert.equal(again.body.alertsSent, 0, "corregir el mismo precio no repite la alarma");

    const forecast = await prisma.forecast.create({
      data: {
        status: "PUBLISHED",
        headline: "Prueba",
        horizonWeeks: 8,
        dataUntil: parseIsoDate(thisWeek),
        items: {
          create: {
            productId,
            currentPrice: 106_000,
            predictedPrice: 112_000,
            modelPrice: 112_000,
            peakPrice: 112_000,
            changePct: 5.7,
            trend: "UP",
            expectedDate: parseIsoDate(addIsoDays(thisWeek, 21)),
            confidence: 0.7,
            lowerBound: 108_000,
            upperBound: 116_000,
            series: [],
            method: "prueba",
            explanation: [],
          },
        },
      },
    });
    forecastId = forecast.id;
    assert.equal(await sendForecastAlerts(forecastId), 1);
    assert.equal(await sendForecastAlerts(forecastId), 0, "la misma predicción no avisa dos veces");
    const after = await t.client.get("/notifications");
    const early = after.body.find((n: { title: string }) => /se espera que suba el precio/.test(n.title));
    assert.ok(early, "llega la alarma anticipada");
    assert.match(early.body, /compra antes/);
  });
});
