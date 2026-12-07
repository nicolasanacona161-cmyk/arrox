/**
 * Utilidades de prueba: levanta createApp() en un puerto efímero y ofrece un cliente HTTP con cookies.
 */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@arrox/database";
import { createApp } from "../app";

export const TEST_EMAIL_DOMAIN = "arrox-test.local";

export async function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApp();
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export interface ApiResponse<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Cliente con "cookie jar" mínimo y cabecera CSRF por defecto. */
export class TestClient {
  private cookie: string | null = null;
  constructor(private readonly baseUrl: string) {}

  async request<T = any>(
    method: string,
    path: string,
    opts: { body?: unknown; csrf?: boolean; headers?: Record<string, string>; raw?: string } = {},
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.csrf !== false) headers["X-Requested-With"] = "arrox";
    if (opts.body !== undefined || opts.raw !== undefined) headers["Content-Type"] = "application/json";
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(";")[0] ?? "";
      if (pair.startsWith("arrox_session=")) {
        this.cookie = pair === "arrox_session=" || /expires=Thu, 01 Jan 1970/i.test(c) ? null : pair;
      }
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status, body: body as T, headers: res.headers };
  }

  get<T = any>(path: string) {
    return this.request<T>("GET", path);
  }
  post<T = any>(path: string, body?: unknown, opts: { csrf?: boolean } = {}) {
    return this.request<T>("POST", path, { body, ...opts });
  }
  patch<T = any>(path: string, body?: unknown) {
    return this.request<T>("PATCH", path, { body });
  }
  delete<T = any>(path: string) {
    return this.request<T>("DELETE", path);
  }
  get hasSession(): boolean {
    return this.cookie !== null;
  }
}

export function randomEmail(prefix = "t"): string {
  return `${prefix}-${randomBytes(6).toString("hex")}@${TEST_EMAIL_DOMAIN}`;
}

export const TEST_PASSWORD = "Prueba12345";

export function registerBody(email: string) {
  return {
    name: "Tendero de Prueba",
    businessName: "Tienda Test",
    email,
    phone: "3001112233",
    city: "Neiva",
    password: TEST_PASSWORD,
    acceptTerms: true,
  };
}

/** Registra un tendero nuevo por la API y devuelve el cliente con sesión. */
export async function registerTendero(baseUrl: string): Promise<{ client: TestClient; email: string; userId: string }> {
  const client = new TestClient(baseUrl);
  const email = randomEmail("tendero");
  const res = await client.post("/auth/register", registerBody(email));
  if (res.status !== 201) throw new Error(`registro falló: ${res.status} ${JSON.stringify(res.body)}`);
  return { client, email, userId: res.body.user.id };
}

/** Crea un admin de prueba directamente en BD e inicia sesión. */
export async function loginTestAdmin(baseUrl: string): Promise<{ client: TestClient; userId: string }> {
  const email = randomEmail("admin");
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(TEST_PASSWORD, 4),
      name: "Admin de Prueba",
      businessName: "Arrox",
      phone: "3000000001",
      city: "Bogotá",
      role: "ADMIN",
    },
  });
  const client = new TestClient(baseUrl);
  const res = await client.post("/auth/login", { email, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`login admin falló: ${res.status}`);
  return { client, userId: user.id };
}

/** Borra los usuarios de prueba (en cascada: sesiones, suscripción, pagos, notificaciones…). */
export async function cleanupUsers(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.payment.deleteMany({ where: { userId: { in: ids } } });
  await prisma.subscription.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}
