/** Error HTTP con el formato del contrato: { error: { code, message, details? } }. */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "SUBSCRIPTION_REQUIRED"
  | "FORBIDDEN"
  | "CSRF"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "PAYMENT_PROVIDER_ERROR"
  | "INTERNAL";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, "VALIDATION_ERROR", message, details);
export const unauthenticated = (message = "Debes iniciar sesión") => new HttpError(401, "UNAUTHENTICATED", message);
export const subscriptionRequired = (message = "Necesitas una suscripción activa para ver esta información") =>
  new HttpError(402, "SUBSCRIPTION_REQUIRED", message);
export const forbidden = (message = "No tienes permiso para esta acción") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (message = "No encontrado") => new HttpError(404, "NOT_FOUND", message);
export const conflict = (message: string, details?: unknown) => new HttpError(409, "CONFLICT", message, details);
