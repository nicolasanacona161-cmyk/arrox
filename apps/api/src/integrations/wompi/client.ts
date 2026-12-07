/**
 * Cliente de Wompi (Colombia). Documentación: https://docs.wompi.co
 *  - mock: no llama a Wompi (desarrollo y pruebas). Todo se aprueba al instante.
 *  - sandbox: https://sandbox.wompi.co/v1 con llaves pub_test_/prv_test_.
 *  - production: https://production.wompi.co/v1 con llaves pub_prod_/prv_prod_.
 * Nunca se registran llaves, tokens de tarjeta ni tokens de aceptación en los logs.
 */
import { randomInt } from "node:crypto";
import { env } from "../../config/env";
import { HttpError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { randomCode } from "../../lib/crypto";
import { integritySignature } from "./signature";

export type WompiMode = "mock" | "sandbox" | "production";
export type WompiTxStatus = "PENDING" | "APPROVED" | "DECLINED" | "VOIDED" | "ERROR";

export const WOMPI_BASE_URL: Record<Exclude<WompiMode, "mock">, string> = {
  sandbox: "https://sandbox.wompi.co/v1",
  production: "https://production.wompi.co/v1",
};
export const WOMPI_CHECKOUT_URL = "https://checkout.wompi.co/p/";
export const CURRENCY = "COP";

export interface AcceptanceTokens {
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string;
  personalDataAuthPermalink: string;
}

export interface CreatedPaymentSource {
  id: number;
  status: string;
  label: string;
}

export interface WompiTransaction {
  id: string;
  status: WompiTxStatus;
  reference: string;
  amountInCents: number;
  currency: string;
  paymentMethodType: string | null;
  statusMessage: string | null;
  raw: Record<string, unknown>;
}

export interface WompiGateway {
  readonly mode: WompiMode;
  readonly publicKey: string;
  readonly apiBaseUrl: string;
  getAcceptanceTokens(): Promise<AcceptanceTokens>;
  createPaymentSource(input: {
    type: "CARD" | "NEQUI";
    token: string;
    customerEmail: string;
    acceptanceToken: string;
    personalDataAuthToken: string;
  }): Promise<CreatedPaymentSource>;
  createTransaction(input: {
    reference: string;
    amountInCents: number;
    customerEmail: string;
    paymentSourceId: number;
  }): Promise<WompiTransaction>;
  getTransaction(id: string): Promise<WompiTransaction | null>;
  findTransactionByReference(reference: string): Promise<WompiTransaction | null>;
  checkoutUrl(input: { reference: string; amountInCents: number; redirectUrl: string; customerEmail?: string }): string;
}

const TX_STATUSES: WompiTxStatus[] = ["PENDING", "APPROVED", "DECLINED", "VOIDED", "ERROR"];

/** Normaliza el objeto `transaction` de Wompi (respuesta de la API o `data.transaction` del webhook). */
export function parseTransaction(raw: Record<string, unknown>): WompiTransaction {
  const status = String(raw.status ?? "PENDING").toUpperCase() as WompiTxStatus;
  return {
    id: String(raw.id ?? ""),
    status: TX_STATUSES.includes(status) ? status : "ERROR",
    reference: String(raw.reference ?? ""),
    amountInCents: Number(raw.amount_in_cents ?? 0),
    currency: String(raw.currency ?? CURRENCY),
    paymentMethodType: raw.payment_method_type ? String(raw.payment_method_type) : null,
    statusMessage: raw.status_message ? String(raw.status_message).slice(0, 500) : null,
    raw,
  };
}

function providerError(message = "No pudimos comunicarnos con Wompi. Intenta de nuevo en unos minutos."): HttpError {
  return new HttpError(502, "PAYMENT_PROVIDER_ERROR", message);
}

/** Etiqueta legible de la fuente de pago ("VISA •••• 4242", "Nequi •••• 1234"). */
export function paymentSourceLabel(type: "CARD" | "NEQUI", publicData: Record<string, unknown> | undefined): string {
  if (type === "NEQUI") {
    const phone = String(publicData?.phone_number ?? "");
    return phone ? `Nequi •••• ${phone.slice(-4)}` : "Nequi";
  }
  const brand = String(publicData?.brand ?? publicData?.card_brand ?? "Tarjeta").toUpperCase();
  const last4 = String(publicData?.last_four ?? "");
  return last4 ? `${brand} •••• ${last4}` : brand === "TARJETA" ? "Tarjeta" : brand;
}

// ───────────────────────── Cliente real (sandbox / producción) ─────────────────────────

class HttpWompiGateway implements WompiGateway {
  readonly apiBaseUrl: string;
  private acceptanceCache: { value: AcceptanceTokens; expires: number } | null = null;

  constructor(
    readonly mode: Exclude<WompiMode, "mock">,
    readonly publicKey: string,
    private readonly privateKey: string,
    private readonly integritySecret: string,
  ) {
    this.apiBaseUrl = WOMPI_BASE_URL[mode];
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    opts: { body?: unknown; auth?: "private" | "public" | "none" } = {},
  ): Promise<{ status: number; json: T }> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.auth === "private") headers.Authorization = `Bearer ${this.privateKey}`;
    if (opts.auth === "public") headers.Authorization = `Bearer ${this.publicKey}`;
    let res: Response;
    try {
      res = await fetch(`${this.apiBaseUrl}${path}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      logger.error({ err, path: path.split("?")[0] }, "wompi: error de red");
      throw providerError();
    }
    const json = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, json };
  }

  async getAcceptanceTokens(): Promise<AcceptanceTokens> {
    if (this.acceptanceCache && this.acceptanceCache.expires > Date.now()) return this.acceptanceCache.value;
    const { status, json } = await this.request<{
      data?: {
        presigned_acceptance?: { acceptance_token?: string; permalink?: string };
        presigned_personal_data_auth?: { acceptance_token?: string; permalink?: string };
      };
    }>("GET", `/merchants/${encodeURIComponent(this.publicKey)}`);
    const a = json.data?.presigned_acceptance;
    const p = json.data?.presigned_personal_data_auth;
    if (status !== 200 || !a?.acceptance_token || !p?.acceptance_token) {
      logger.error({ status }, "wompi: respuesta inesperada de /merchants");
      throw providerError();
    }
    const value: AcceptanceTokens = {
      acceptanceToken: a.acceptance_token,
      acceptancePermalink: a.permalink ?? "",
      personalDataAuthToken: p.acceptance_token,
      personalDataAuthPermalink: p.permalink ?? "",
    };
    // Los tokens de aceptación vencen; se cachean solo 5 minutos.
    this.acceptanceCache = { value, expires: Date.now() + 5 * 60_000 };
    return value;
  }

  async createPaymentSource(input: {
    type: "CARD" | "NEQUI";
    token: string;
    customerEmail: string;
    acceptanceToken: string;
    personalDataAuthToken: string;
  }): Promise<CreatedPaymentSource> {
    const { status, json } = await this.request<{
      data?: { id?: number; status?: string; public_data?: Record<string, unknown> };
      error?: { type?: string; messages?: unknown };
    }>("POST", "/payment_sources", {
      auth: "private",
      body: {
        type: input.type,
        token: input.token,
        customer_email: input.customerEmail,
        acceptance_token: input.acceptanceToken,
        accept_personal_auth: input.personalDataAuthToken,
      },
    });
    if (status >= 400 || typeof json.data?.id !== "number") {
      logger.warn({ status, errorType: json.error?.type }, "wompi: no se pudo crear la fuente de pago");
      if (status === 422 || status === 400) {
        throw new HttpError(400, "VALIDATION_ERROR", "Wompi rechazó el medio de pago. Revisa los datos e intenta de nuevo.");
      }
      throw providerError();
    }
    return {
      id: json.data.id,
      status: json.data.status ?? "AVAILABLE",
      label: paymentSourceLabel(input.type, json.data.public_data),
    };
  }

  async createTransaction(input: {
    reference: string;
    amountInCents: number;
    customerEmail: string;
    paymentSourceId: number;
  }): Promise<WompiTransaction> {
    const { status, json } = await this.request<{
      data?: Record<string, unknown>;
      error?: { type?: string; messages?: unknown };
    }>("POST", "/transactions", {
      auth: "private",
      body: {
        amount_in_cents: input.amountInCents,
        currency: CURRENCY,
        signature: integritySignature(input.reference, input.amountInCents, CURRENCY, this.integritySecret),
        customer_email: input.customerEmail,
        payment_method: { installments: 1 },
        reference: input.reference,
        payment_source_id: input.paymentSourceId,
        recurrent: true,
      },
    });
    if (status >= 400 || !json.data) {
      logger.warn({ status, errorType: json.error?.type, reference: input.reference }, "wompi: transacción rechazada");
      return {
        id: "",
        status: "ERROR",
        reference: input.reference,
        amountInCents: input.amountInCents,
        currency: CURRENCY,
        paymentMethodType: null,
        statusMessage: `Wompi respondió ${status}${json.error?.type ? ` (${json.error.type})` : ""}`,
        raw: (json as Record<string, unknown>) ?? {},
      };
    }
    return parseTransaction(json.data);
  }

  async getTransaction(id: string): Promise<WompiTransaction | null> {
    const { status, json } = await this.request<{ data?: Record<string, unknown> }>(
      "GET",
      `/transactions/${encodeURIComponent(id)}`,
      { auth: "public" },
    );
    if (status === 404) return null;
    if (status >= 400 || !json.data) throw providerError();
    return parseTransaction(json.data);
  }

  async findTransactionByReference(reference: string): Promise<WompiTransaction | null> {
    const { status, json } = await this.request<{ data?: Record<string, unknown>[] }>(
      "GET",
      `/transactions?reference=${encodeURIComponent(reference)}`,
      { auth: "private" },
    );
    if (status >= 400) throw providerError();
    const list = (json.data ?? []).map(parseTransaction);
    // Si hay varios intentos, gana el aprobado; si no, el más reciente.
    return list.find((t) => t.status === "APPROVED") ?? list[0] ?? null;
  }

  checkoutUrl(input: { reference: string; amountInCents: number; redirectUrl: string; customerEmail?: string }): string {
    const signature = integritySignature(input.reference, input.amountInCents, CURRENCY, this.integritySecret);
    const params: [string, string][] = [
      ["public-key", this.publicKey],
      ["currency", CURRENCY],
      ["amount-in-cents", String(input.amountInCents)],
      ["reference", input.reference],
      ["signature:integrity", signature],
      ["redirect-url", input.redirectUrl],
    ];
    if (input.customerEmail) params.push(["customer-data:email", input.customerEmail]);
    // Las llaves con ":" se dejan literales (así las espera el Web Checkout).
    return `${WOMPI_CHECKOUT_URL}?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
  }
}

// ───────────────────────── Modo mock ─────────────────────────

class MockWompiGateway implements WompiGateway {
  readonly mode = "mock" as const;
  readonly publicKey = "pub_test_mock";
  readonly apiBaseUrl = WOMPI_BASE_URL.sandbox;

  async getAcceptanceTokens(): Promise<AcceptanceTokens> {
    return {
      acceptanceToken: "mock_acceptance_token",
      acceptancePermalink: `${env.WEB_URL}/terminos`,
      personalDataAuthToken: "mock_personal_data_auth_token",
      personalDataAuthPermalink: `${env.WEB_URL}/privacidad`,
    };
  }

  async createPaymentSource(input: { type: "CARD" | "NEQUI" }): Promise<CreatedPaymentSource> {
    return {
      id: randomInt(100_000_000, 2_000_000_000),
      status: "AVAILABLE",
      label: input.type === "NEQUI" ? "Nequi •••• 4242" : "VISA •••• 4242",
    };
  }

  async createTransaction(input: { reference: string; amountInCents: number }): Promise<WompiTransaction> {
    const id = `mock-${randomCode(12)}`;
    return {
      id,
      status: "APPROVED",
      reference: input.reference,
      amountInCents: input.amountInCents,
      currency: CURRENCY,
      paymentMethodType: "CARD",
      statusMessage: "Aprobada (simulada)",
      raw: { id, mock: true },
    };
  }

  async getTransaction(): Promise<WompiTransaction | null> {
    return null;
  }

  async findTransactionByReference(): Promise<WompiTransaction | null> {
    return null;
  }

  checkoutUrl(input: { reference: string }): string {
    return `${env.WEB_URL}/panel/suscripcion/resultado?id=mock&reference=${encodeURIComponent(input.reference)}`;
  }
}

let gateway: WompiGateway | null = null;

export function getWompi(): WompiGateway {
  if (!gateway) {
    gateway =
      env.WOMPI_MODE === "mock"
        ? new MockWompiGateway()
        : new HttpWompiGateway(
            env.WOMPI_MODE,
            env.WOMPI_PUBLIC_KEY ?? "",
            env.WOMPI_PRIVATE_KEY ?? "",
            env.WOMPI_INTEGRITY_SECRET ?? "",
          );
  }
  return gateway;
}

/** Solo para pruebas: reemplaza el gateway (por ejemplo, un doble que rechaza cobros). */
export function setWompiForTests(g: WompiGateway | null): void {
  gateway = g;
}
