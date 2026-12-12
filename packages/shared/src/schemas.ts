import { z } from "zod";
import { KG, PRODUCT_CATEGORIES } from "./constants";

const unitCodes = Object.keys(KG) as [keyof typeof KG, ...(keyof typeof KG)[]];

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");

const phoneCo = z
  .string()
  .trim()
  .regex(/^3\d{9}$/, "Celular colombiano de 10 dígitos que empiece por 3");

const password = z
  .string()
  .min(8, "Mínimo 8 caracteres")
  .max(128)
  .regex(/[A-Za-z]/, "Debe tener al menos una letra")
  .regex(/\d/, "Debe tener al menos un número");

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  businessName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  phone: phoneCo,
  city: z.string().trim().min(2).max(60),
  password,
  acceptTerms: z.literal(true, { message: "Debes aceptar los términos y la política de datos" }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const resetPasswordSchema = z.object({ token: z.string().min(20), password });

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  businessName: z.string().trim().min(2).max(120).optional(),
  phone: phoneCo.optional(),
  city: z.string().trim().min(2).max(60).optional(),
  /** Preparado para el futuro canal de WhatsApp. */
  whatsappOptIn: z.boolean().optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Tarjeta tokenizada en el navegador con la llave pública de Wompi (POST /v1/tokens/cards). */
export const cardPaymentSourceSchema = z.object({
  type: z.literal("CARD"),
  token: z.string().min(5),
  acceptanceToken: z.string().min(5),
  personalDataAuthToken: z.string().min(5),
});
/** Nequi tokenizado (POST /v1/tokens/nequi) para cobro recurrente. */
export const nequiPaymentSourceSchema = z.object({
  type: z.literal("NEQUI"),
  token: z.string().min(5),
  acceptanceToken: z.string().min(5),
  personalDataAuthToken: z.string().min(5),
});
export const createPaymentSourceSchema = z.discriminatedUnion("type", [
  cardPaymentSourceSchema,
  nequiPaymentSourceSchema,
]);
export type CreatePaymentSourceInput = z.infer<typeof createPaymentSourceSchema>;

export const productSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones")
    .max(60),
  name: z.string().trim().min(2).max(80),
  category: z.enum(PRODUCT_CATEGORIES),
  brand: z.string().trim().max(60).nullable().optional(),
  unit: z.enum(unitCodes),
  active: z.boolean().default(true),
  /** Al marcarlo, los demás productos dejan de ser referencia. */
  isReference: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type ProductInput = z.infer<typeof productSchema>;

export const priceEntrySchema = z.object({
  productId: z.string().min(1),
  date: isoDate,
  priceCop: z.number().int().positive().max(100_000_000),
  source: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});
export type PriceEntryInput = z.infer<typeof priceEntrySchema>;

/** Carga masiva: crea o actualiza (upsert por productId + date). */
export const bulkPricesSchema = z.object({
  entries: z.array(priceEntrySchema).min(1).max(2000),
});
export type BulkPricesInput = z.infer<typeof bulkPricesSchema>;

export const generateForecastSchema = z.object({
  horizonWeeks: z.number().int().min(2).max(26).default(12),
  /** Productos a incluir; vacío = todos los activos con historial suficiente. */
  productIds: z.array(z.string()).optional(),
});
export type GenerateForecastInput = z.infer<typeof generateForecastSchema>;

export const editForecastSchema = z.object({
  headline: z.string().trim().min(5).max(160).optional(),
  summary: z.string().trim().max(4000).optional(),
  items: z
    .array(
      z.object({
        id: z.string(),
        predictedPrice: z.number().int().positive().optional(),
        expectedDate: isoDate.nullable().optional(),
        adminNote: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .optional(),
});
export type EditForecastInput = z.infer<typeof editForecastSchema>;

export const rejectForecastSchema = z.object({ reason: z.string().trim().min(3).max(500) });

export const adminUpdateSubscriptionSchema = z.object({
  action: z.enum(["EXTEND_DAYS", "ACTIVATE_MANUAL", "CANCEL", "EXPIRE"]),
  days: z.number().int().min(1).max(365).optional(),
  note: z.string().trim().max(300).optional(),
});
export type AdminUpdateSubscriptionInput = z.infer<typeof adminUpdateSubscriptionSchema>;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
});

export const priceAlertSchema = z.object({
  active: z.boolean(),
  thresholdPct: z.number().int().min(1).max(50),
  onDrop: z.boolean(),
});
export type PriceAlertInput = z.infer<typeof priceAlertSchema>;

/** Intención o proyección de siembra de un semestre (Fedearroz, MinAgricultura…), cargada por el administrador. */
export const plantingIntentionSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  semester: z.union([z.literal(1), z.literal(2)]),
  plantedHa: z.number().int().min(1000, "Área muy baja: escriba hectáreas").max(2_000_000),
  publishedAt: isoDate,
  source: z.string().trim().min(3, "Diga de dónde sale el dato").max(160),
  notes: z.string().trim().max(500).optional(),
});
export type PlantingIntentionInput = z.infer<typeof plantingIntentionSchema>;
