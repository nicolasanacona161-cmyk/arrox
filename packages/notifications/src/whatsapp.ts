import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./types";

/**
 * Adaptador de WhatsApp Business Platform (Cloud API de Meta).
 * Queda PREPARADO pero APAGADO: mientras `WHATSAPP_ENABLED !== "true"` no envía nada y
 * devuelve `SKIPPED`. Ver README.md para lo que falta para activarlo.
 */

export const WHATSAPP_GRAPH_VERSION = "v21.0";

export interface WhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string;
  accessToken: string;
  /** Plantilla aprobada para "nueva predicción publicada". */
  forecastTemplate: string;
  /** Idioma de la plantilla tal como se aprobó en Meta. */
  templateLanguage: string;
  graphVersion?: string;
}

export function whatsappConfigFromEnv(env: NodeJS.ProcessEnv = process.env): WhatsAppConfig {
  return {
    enabled: env.WHATSAPP_ENABLED === "true",
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    accessToken: env.WHATSAPP_ACCESS_TOKEN ?? "",
    forecastTemplate: env.WHATSAPP_TEMPLATE_FORECAST || "arrox_nueva_prediccion",
    templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE || "es_CO",
  };
}

/** "300 123 4567" / "+57 3001234567" → "573001234567" (formato E.164 sin "+"). */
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

  /** true solo si el canal está encendido y tiene credenciales. */
  get enabled(): boolean {
    return this.config.enabled && Boolean(this.config.phoneNumberId && this.config.accessToken);
  }

  /** Motivo por el que no se enviaría (o null si se puede enviar). */
  skipReason(): string | null {
    if (!this.config.enabled) return "WhatsApp deshabilitado (WHATSAPP_ENABLED != true)";
    if (!this.config.phoneNumberId || !this.config.accessToken) {
      return "Faltan WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_ACCESS_TOKEN";
    }
    return null;
  }

  /** Cuerpo de la petición a la Cloud API (exportado para pruebas). */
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
          params.length > 0
            ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]
            : [],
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
