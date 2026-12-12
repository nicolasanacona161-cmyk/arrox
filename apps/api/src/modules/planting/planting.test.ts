import "../../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma, type PlantingReport } from "@arrox/database";
import { cleanupUsers, loginTestAdmin, registerTendero, startTestServer, type TestClient } from "../../test/helpers";
import { changeVsLastYear } from "./service";

let server: Awaited<ReturnType<typeof startTestServer>>;
let admin: TestClient;
const userIds: string[] = [];
const YEAR = 2099;

before(async () => {
  server = await startTestServer();
  const a = await loginTestAdmin(server.baseUrl);
  admin = a.client;
  userIds.push(a.userId);
});

after(async () => {
  await prisma.plantingReport.deleteMany({ where: { year: YEAR } });
  await cleanupUsers(userIds);
  await server.close();
  await prisma.$disconnect();
});

describe("siembra", () => {
  test("el cambio se mide contra el dato oficial del mismo semestre del año anterior", () => {
    const row = (id: string, year: number, semester: number, kind: "OFFICIAL" | "INTENTION", plantedHa: number) =>
      ({ id, year, semester, kind, plantedHa }) as PlantingReport;
    const change = changeVsLastYear([
      row("a", 2024, 1, "OFFICIAL", 400_000),
      row("b", 2024, 2, "OFFICIAL", 150_000),
      row("c", 2025, 1, "OFFICIAL", 300_000),
      row("d", 2025, 2, "INTENTION", 165_000),
      row("e", 2026, 1, "INTENTION", 330_000),
    ]);
    assert.equal(change.get("a"), null);
    assert.equal(change.get("c"), -25);
    assert.ok(Math.abs(change.get("d")! - 10) < 1e-9);
    assert.ok(Math.abs(change.get("e")! - 10) < 1e-9, "la intención se compara con el oficial, no con otra intención");
  });

  test("el admin carga, ve y borra una intención de siembra; el tendero la ve en su resumen", async () => {
    const bad = await admin.post("/admin/planting/intention", {
      year: YEAR,
      semester: 2,
      plantedHa: 5,
      publishedAt: "2026-12-01",
      source: "Fedearroz",
    });
    assert.equal(bad.status, 400);

    const saved = await admin.post("/admin/planting/intention", {
      year: YEAR,
      semester: 2,
      plantedHa: 300_000,
      publishedAt: "2026-12-01",
      source: "Fedearroz",
      notes: "Prueba",
    });
    assert.equal(saved.status, 201);
    // Guardar de nuevo el mismo semestre reemplaza la intención.
    await admin.post("/admin/planting/intention", {
      year: YEAR,
      semester: 2,
      plantedHa: 310_000,
      publishedAt: "2026-12-02",
      source: "Fedearroz",
    });

    const list = await admin.get("/admin/planting");
    assert.equal(list.status, 200);
    const mine = list.body.filter((r: { year: number }) => r.year === YEAR);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].kind, "INTENTION");
    assert.equal(mine[0].plantedHa, 310_000);
    assert.equal(mine[0].period, `${YEAR}-II`);

    const official = list.body.find((r: { kind: string }) => r.kind === "OFFICIAL");
    if (official) {
      const del = await admin.delete(`/admin/planting/${official.id}`);
      assert.equal(del.status, 400, "los datos del DANE no se borran desde el admin");
    }

    const t = await registerTendero(server.baseUrl);
    userIds.push(t.userId);
    const summary = await t.client.get("/planting/summary");
    assert.equal(summary.status, 200);
    assert.equal(summary.body.intention?.period, `${YEAR}-II`);
    assert.ok(Array.isArray(summary.body.history));
    assert.ok(Array.isArray(summary.body.similarCases));

    const del = await admin.delete(`/admin/planting/${mine[0].id}`);
    assert.equal(del.status, 204);
    const after = await admin.get("/admin/planting");
    assert.equal(after.body.filter((r: { year: number }) => r.year === YEAR).length, 0);
  });

  test("el tendero no puede cargar intenciones", async () => {
    const t = await registerTendero(server.baseUrl);
    userIds.push(t.userId);
    const res = await t.client.post("/admin/planting/intention", {
      year: YEAR,
      semester: 1,
      plantedHa: 300_000,
      publishedAt: "2026-12-01",
      source: "Fedearroz",
    });
    assert.equal(res.status, 403);
  });
});
