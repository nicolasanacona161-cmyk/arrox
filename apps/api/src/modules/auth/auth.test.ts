import "../../test/setup";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@arrox/database";
import {
  cleanupUsers,
  loginTestAdmin,
  randomEmail,
  registerBody,
  registerTendero,
  startTestServer,
  TEST_PASSWORD,
  TestClient,
} from "../../test/helpers";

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

describe("auth y control de acceso", () => {
  test("health responde con la BD arriba", async () => {
    const res = await new TestClient(server.baseUrl).get("/health");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, db: "up" });
  });

  test("registro → me → prueba gratis de 7 días", async () => {
    const client = new TestClient(server.baseUrl);
    const email = randomEmail("reg");
    const reg = await client.post("/auth/register", registerBody(email));
    assert.equal(reg.status, 201);
    userIds.push(reg.body.user.id);
    assert.equal(reg.body.user.email, email);
    assert.equal(reg.body.user.role, "TENDERO");
    assert.equal(reg.body.user.passwordHash, undefined, "nunca se expone el hash");
    assert.ok(client.hasSession, "debe poner la cookie de sesión");

    const setCookie = reg.headers.getSetCookie().join(";");
    assert.match(setCookie, /arrox_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const me = await client.get("/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.subscription.status, "TRIALING");
    assert.equal(me.body.subscription.hasAccess, true);
    assert.equal(me.body.subscription.daysLeft, 7);
    const trialMs = new Date(me.body.subscription.trialEndsAt).getTime() - Date.now();
    assert.ok(trialMs > 6.9 * 86_400_000 && trialMs <= 7 * 86_400_000);
    assert.equal(me.body.unreadNotifications, 1, "notificación de bienvenida");

    // En BD solo queda el hash del token.
    const sessions = await prisma.session.findMany({ where: { userId: reg.body.user.id } });
    assert.equal(sessions.length, 1);
    assert.match(sessions[0]!.tokenHash, /^[a-f0-9]{64}$/);

    // Correo repetido ⇒ 409
    const dup = await new TestClient(server.baseUrl).post("/auth/register", registerBody(email));
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, "CONFLICT");

    // Logout borra la sesión
    const out = await client.post("/auth/logout");
    assert.equal(out.status, 204);
    assert.equal((await client.get("/auth/me")).status, 401);
  });

  test("datos inválidos ⇒ 400 VALIDATION_ERROR con details", async () => {
    const res = await new TestClient(server.baseUrl).post("/auth/register", { email: "no-es-correo" });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(res.body.error.details));
  });

  test("login con contraseña mala ⇒ 401 genérico; correcta ⇒ 200", async () => {
    const { userId, email } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const client = new TestClient(server.baseUrl);
    const bad = await client.post("/auth/login", { email, password: "Incorrecta999" });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.error.code, "UNAUTHENTICATED");
    const unknown = await client.post("/auth/login", { email: randomEmail("nadie"), password: "Incorrecta999" });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error.message, bad.body.error.message, "mismo mensaje: no revela si el correo existe");
    const ok = await client.post("/auth/login", { email, password: TEST_PASSWORD });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.email, email);
  });

  test("sin X-Requested-With ⇒ 403 CSRF", async () => {
    const res = await new TestClient(server.baseUrl).post(
      "/auth/login",
      { email: "a@b.co", password: "x" },
      { csrf: false },
    );
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "CSRF");
  });

  test("tendero sin suscripción con acceso ⇒ 402 en /market/summary", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    assert.equal((await client.get("/market/summary")).status, 200, "en prueba sí tiene acceso");
    await prisma.subscription.update({ where: { userId }, data: { status: "EXPIRED" } });
    const res = await client.get("/market/summary");
    assert.equal(res.status, 402);
    assert.equal(res.body.error.code, "SUBSCRIPTION_REQUIRED");
    assert.equal((await client.get("/forecasts")).status, 402);
    // Rutas solo-auth siguen funcionando
    assert.equal((await client.get("/market/products")).status, 200);
    assert.equal((await client.get("/billing/subscription")).body.hasAccess, false);
  });

  test("sin sesión ⇒ 401 en rutas protegidas", async () => {
    const anon = new TestClient(server.baseUrl);
    assert.equal((await anon.get("/auth/me")).status, 401);
    assert.equal((await anon.get("/market/summary")).status, 401);
    assert.equal((await anon.get("/admin/stats")).status, 401);
  });

  test("tendero no entra a /admin ⇒ 403", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    for (const [method, path] of [
      ["GET", "/admin/stats"],
      ["GET", "/admin/users"],
      ["POST", "/admin/prices/bulk"],
      ["POST", "/admin/forecasts/generate"],
    ] as const) {
      const res = await client.request(method, path, method === "POST" ? { body: {} } : {});
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.equal(res.body.error.code, "FORBIDDEN");
    }
  });

  test("PATCH /me actualiza el perfil (y el opt-in de WhatsApp)", async () => {
    const { client, userId } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const res = await client.patch("/me", { city: "Ibagué", whatsappOptIn: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.city, "Ibagué");
    assert.equal(res.body.whatsappOptIn, true);
  });

  test("forgot-password responde 204 siempre y reset-password invalida sesiones", async () => {
    const { client, userId, email } = await registerTendero(server.baseUrl);
    userIds.push(userId);
    const anon = new TestClient(server.baseUrl);
    assert.equal((await anon.post("/auth/forgot-password", { email: randomEmail("nadie") })).status, 204);
    assert.equal((await anon.post("/auth/forgot-password", { email })).status, 204);

    // Se crea un token conocido directamente (el real solo viaja por correo).
    const { randomToken, sha256Hex } = await import("../../lib/crypto");
    const token = randomToken();
    await prisma.passwordResetToken.create({
      data: { userId, tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    const reset = await anon.post("/auth/reset-password", { token, password: "NuevaClave123" });
    assert.equal(reset.status, 204);
    assert.equal((await client.get("/auth/me")).status, 401, "las sesiones anteriores se invalidan");
    const again = await anon.post("/auth/reset-password", { token, password: "OtraClave123" });
    assert.equal(again.status, 400, "el token es de un solo uso");
    assert.equal((await anon.post("/auth/login", { email, password: "NuevaClave123" })).status, 200);
  });

  test("admin pasa el filtro de suscriptor", async () => {
    const { client, userId } = await loginTestAdmin(server.baseUrl);
    userIds.push(userId);
    assert.equal((await client.get("/market/summary")).status, 200);
    assert.equal((await client.get("/admin/stats")).status, 200);
  });

  test("público: teaser y plan", async () => {
    const anon = new TestClient(server.baseUrl);
    const plan = await anon.get("/public/plan");
    assert.equal(plan.status, 200);
    assert.equal(plan.body.priceCop, 12000);
    assert.equal(plan.body.trialDays, 7);
    const teaser = await anon.get("/public/teaser");
    assert.equal(teaser.status, 200);
    assert.ok("forecastTrend" in teaser.body);
  });
});
