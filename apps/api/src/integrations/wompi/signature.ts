/**
 * Firmas de Wompi.
 *  - Integridad (Web Checkout y transacciones): SHA256(reference + amount_in_cents + currency + integritySecret).
 *  - Eventos (webhook): SHA256(valores de signature.properties tomados de `data`, en orden + timestamp + eventsSecret).
 */
import { safeEqual, sha256Hex } from "../../lib/crypto";

export function integritySignature(
  reference: string,
  amountInCents: number,
  currency: string,
  integritySecret: string,
): string {
  return sha256Hex(`${reference}${amountInCents}${currency}${integritySecret}`);
}

export interface WompiEvent {
  event: string;
  data: Record<string, unknown>;
  environment?: string;
  signature: { properties: string[]; checksum: string };
  timestamp: number;
  sent_at?: string;
}

/** Lee "transaction.amount_in_cents" dentro de `data`. */
function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const key of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function computeEventChecksum(event: WompiEvent, eventsSecret: string): string {
  const values = event.signature.properties.map((p) => {
    const v = getPath(event.data, p);
    return v === undefined || v === null ? "" : String(v);
  });
  return sha256Hex(`${values.join("")}${event.timestamp}${eventsSecret}`);
}

/** Verifica el checksum del evento en tiempo constante. */
export function verifyEventChecksum(event: WompiEvent, eventsSecret: string): boolean {
  if (!eventsSecret) return false;
  const expected = computeEventChecksum(event, eventsSecret);
  return safeEqual(expected, String(event.signature.checksum).toLowerCase());
}
