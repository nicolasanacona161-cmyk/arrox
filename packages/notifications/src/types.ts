export type ChannelName = "IN_APP" | "WHATSAPP" | "EMAIL";

export type NotificationKind = "FORECAST_PUBLISHED" | "PRICE_UPDATE" | "PRICE_ALERT" | "BILLING" | "SYSTEM";

export interface TemplateRef {
  name: string;
  language?: string;
  bodyParams?: string[];
}

export interface NotificationMessage {
  userId: string;
  type: NotificationKind;
  title: string;
  body: string;
  link?: string | null;
  to?: string | null;
  template?: TemplateRef;
}

export type DeliveryStatus = "SENT" | "SKIPPED" | "FAILED";

export interface DeliveryResult {
  status: DeliveryStatus;
  providerId?: string;
  error?: string;
}

export interface NotificationChannel {
  readonly name: ChannelName;
  send(msg: NotificationMessage): Promise<DeliveryResult>;
}
