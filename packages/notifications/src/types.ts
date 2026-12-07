/**
 * Tipos comunes de los canales de notificación de Arrox.
 * Hoy el único canal activo es IN_APP (dentro de la página). WhatsApp queda preparado pero apagado.
 */

export type ChannelName = "IN_APP" | "WHATSAPP" | "EMAIL";

export type NotificationKind = "FORECAST_PUBLISHED" | "PRICE_UPDATE" | "BILLING" | "SYSTEM";

/** Plantilla aprobada por Meta (WhatsApp) o equivalente en otro canal. */
export interface TemplateRef {
  /** Nombre de la plantilla aprobada (ej. "arrox_nueva_prediccion"). */
  name: string;
  /** Código de idioma de la plantilla (ej. "es_CO" o "es"). */
  language?: string;
  /** Parámetros {{1}}, {{2}}... del cuerpo, en orden. */
  bodyParams?: string[];
}

export interface NotificationMessage {
  userId: string;
  type: NotificationKind;
  title: string;
  body: string;
  /** Ruta relativa dentro de la web (ej. /panel/predicciones/abc). */
  link?: string | null;
  /** Destino externo (celular en WhatsApp, correo en EMAIL). No aplica a IN_APP. */
  to?: string | null;
  /** Plantilla para canales que la exigen (WhatsApp). */
  template?: TemplateRef;
}

export type DeliveryStatus = "SENT" | "SKIPPED" | "FAILED";

export interface DeliveryResult {
  status: DeliveryStatus;
  /** Id del mensaje en el proveedor (wamid de WhatsApp, id de la notificación, etc.). */
  providerId?: string;
  /** Motivo del fallo o de la omisión. Nunca incluye tokens. */
  error?: string;
}

export interface NotificationChannel {
  readonly name: ChannelName;
  send(msg: NotificationMessage): Promise<DeliveryResult>;
}
