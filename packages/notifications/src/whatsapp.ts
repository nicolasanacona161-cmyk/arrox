import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

/** Apagado mientras WHATSAPP_ENABLED !== "true": no envía y devuelve SKIPPED. */

export const WHATSAPP_GRAPH_VERSION = "v21.0";

export interface WhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string;
  accessToken: string;
  forecastTemplate: string;
  priceAlertTemplate: string;
  templateLanguage: string;
  graphVersion?: string;
}

export function whatsappConfigFromEnv(env: NodeJS.ProcessEnv = process.env): WhatsAppConfig {
  return {
    enabled: env.WHATSAPP_ENABLED === "true",
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    accessToken: env.WHATSAPP_ACCESS_TOKEN ?? "",
    forecastTemplate: env.WHATSAPP_TEMPLATE_FORECAST || "arrox_nueva_prediccion",
    priceAlertTemplate: env.WHATSAPP_TEMPLATE_PRICE_ALERT || "arrox_alarma_precio",
    templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE || "es_CO",
  };
}

export function normalizeColombianPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (/^3\d{9}$/.test(digits)) return `57${digits}`;
  if (/^573\d{9}$/.test(digits)) return digits;
  return null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class WhatsAppCloudChannel implements NotificationChannel {
  readonly name = "WHATSAPP" as const;

  constructor(
    private readonly config: WhatsAppConfig,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {}

  get enabled(): boolean {
    return this.config.enabled && Boolean(this.config.phoneNumberId && this.config.accessToken);
  }

  skipReason(): string | null {
    if (!this.config.enabled) return "WhatsApp deshabilitado (WHATSAPP_ENABLED != true)";
    if (!this.config.phoneNumberId || !this.config.accessToken) {
      return "Faltan WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_ACCESS_TOKEN";
    }
    return null;
  }

  buildPayload(msg: NotificationMessage, to: string) {
    const template = msg.template ?? { name: this.config.forecastTemplate, bodyParams: [] };
    const params = template.bodyParams ?? [];
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: {
        name: template.name,
        language: { code: template.language ?? this.config.templateLanguage },
        components:
          params.length > 0 ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] : [],
      },
    };
  }

  async send(msg: NotificationMessage): Promise<DeliveryResult> {
    const reason = this.skipReason();
    if (reason) return { status: "SKIPPED", error: reason };

    const to = msg.to ? normalizeColombianPhone(msg.to) : null;
    if (!to) return { status: "SKIPPED", error: "Número de celular inválido o ausente" };

    const version = this.config.graphVersion ?? WHATSAPP_GRAPH_VERSION;
    const url = `https://graph.facebook.com/${version}/${encodeURIComponent(this.config.phoneNumberId)}/messages`;
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(this.buildPayload(msg, to)),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        messages?: { id?: string }[];
        error?: { message?: string; code?: number };
      };
      if (!res.ok) {
        return {
          status: "FAILED",
          error: `HTTP ${res.status}: ${json.error?.message ?? "error desconocido"}`.slice(0, 500),
        };
      }
      return { status: "SENT", providerId: json.messages?.[0]?.id };
    } catch (err) {
      return { status: "FAILED", error: err instanceof Error ? err.message : String(err) };
    }
  }
}
