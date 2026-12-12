# Contrato de la API de Arrox (v1)

Fuente de verdad de tipos: `packages/shared/src/schemas.ts` (entrada, zod) y `packages/shared/src/types.ts` (salida, DTO).
Si este documento y el código difieren, gana `@arrox/shared`.

## Convenciones

- Servidor API: Express en `http://localhost:4000`, todas las rutas bajo **`/api/v1`**.
- La web (Next.js, puerto 3000) **reenvía** `/api/:path*` → `${API_INTERNAL_URL}/api/:path*` (rewrites de Next). El navegador siempre llama rutas relativas `/api/v1/...` ⇒ las cookies son de primera parte, sin CORS en producción.
- Sesión: cookie `arrox_session` (token opaco aleatorio de 32 bytes; en BD solo su SHA-256), `HttpOnly`, `SameSite=Lax`, `Secure` en producción, `Path=/`, duración `SESSION_DAYS`.
- Protección CSRF: toda petición que no sea GET/HEAD debe traer el header **`X-Requested-With: arrox`** (excepto `/api/v1/webhooks/*`). Sin él ⇒ 403 `CSRF`.
- Cuerpo JSON. Dinero en COP enteros. Fechas de día `YYYY-MM-DD`; marcas de tiempo ISO 8601.
- Errores: status HTTP + `{ "error": { "code", "message", "details?" } }`. Códigos:
  `VALIDATION_ERROR` 400 (details = issues de zod) · `UNAUTHENTICATED` 401 · `SUBSCRIPTION_REQUIRED` 402 · `FORBIDDEN` / `CSRF` 403 · `NOT_FOUND` 404 · `CONFLICT` 409 · `RATE_LIMITED` 429 · `INTERNAL` 500.
- Paginación (query): `page`, `pageSize`, `q` ⇒ respuesta `Paginated<T>`.
- Niveles de acceso: **público**, **auth** (sesión válida), **suscriptor** (auth + `subscription.hasAccess`; si no ⇒ 402), **admin** (role ADMIN; si no ⇒ 403). El admin siempre pasa el filtro de suscriptor.

## Salud
| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| GET | `/health` | público | `{ ok: true, db: "up" }` |

## Auth
| Método | Ruta | Acceso | Entrada | Respuesta |
|---|---|---|---|---|
| POST | `/auth/register` | público | `registerSchema` | 201 `MeDTO` + cookie. Crea usuario TENDERO y suscripción **TRIALING** con `trialEndsAt = ahora + 7 días`. Email repetido ⇒ 409. |
| POST | `/auth/login` | público | `loginSchema` | 200 `MeDTO` + cookie. Credenciales malas ⇒ 401 (mensaje genérico). Rate limit 10/15 min por IP+email. |
| POST | `/auth/logout` | auth | — | 204, borra sesión y cookie |
| GET | `/auth/me` | auth | — | `MeDTO` |
| POST | `/auth/forgot-password` | público | `forgotPasswordSchema` | 204 siempre (no revela si existe). Envía link `${WEB_URL}/restablecer?token=...` (válido 1 h). |
| POST | `/auth/reset-password` | público | `resetPasswordSchema` | 204; invalida todas las sesiones del usuario |
| PATCH | `/me` | auth | `updateProfileSchema` | `UserDTO` |

## Público (landing)
| GET | `/public/teaser` | público | — | `TeaserDTO` (solo producto de referencia `isReference=true`, tendencia sin cifras) |
|---|---|---|---|---|
| GET | `/public/plan` | público | — | `{ code, name, priceCop, trialDays }` |

## Mercado (tendero)
| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| GET | `/market/products` | auth | `ProductDTO[]` activos, por `sortOrder` |
| GET | `/market/summary` | suscriptor | `MarketSummaryDTO` (precio actual de cada producto activo + última predicción PUBLISHED) |
| GET | `/market/history?productId=&from=&to=` | suscriptor | `PricePointDTO[]` ordenado por fecha (por defecto últimos 365 días) |
| GET | `/forecasts` | suscriptor | `ForecastDTO[]` solo PUBLISHED y ARCHIVED, más recientes primero (máx 20) |
| GET | `/forecasts/:id` | suscriptor | `ForecastDTO` (solo PUBLISHED/ARCHIVED) |

## Siembra (tendero)
| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| GET | `/planting/summary` | suscriptor | `PlantingSummaryDTO`: último semestre medido por el DANE (`latest`), intención de siembra de un semestre aún no medido (`intention`), semestres pasados con un cambio parecido (≥ 10 % en el mismo sentido) y cuánto cambió el precio del producto de referencia en los 6 meses siguientes (`similarCases`), cambio del precio desde que se publicó el último dato (`priceSinceLatestPct`) y los últimos 10 semestres (`history`) |

Los cambios de siembra se miden siempre contra el dato **oficial** del mismo semestre del año anterior.

## Notificaciones (dentro de la página)
| GET | `/notifications` | auth | `NotificationDTO[]` (últimas 50) |
|---|---|---|---|
| POST | `/notifications/:id/read` | auth | 204 |
| POST | `/notifications/read-all` | auth | 204 |

## Alarmas de precio
| GET | `/alerts` | auth | `PriceAlertDTO[]`: cada producto activo con la alarma del usuario (o `null`) y su último precio |
|---|---|---|---|
| PUT | `/alerts/:productId` | auth | Body `priceAlertSchema` (`active`, `thresholdPct` 1–50, `onDrop`). Devuelve la lista actualizada |

Una alarma suena (notificación `PRICE_ALERT` y mensaje en la cola de WhatsApp) en dos casos, solo para usuarios con acceso:
- Al cargar precios: si el precio nuevo es el último del producto, tiene menos de 45 días (el dato mensual del DANE sale días después del cierre del mes) y se movió al menos `thresholdPct` frente al anterior. `lastPriceDate` evita repetirla al corregir el mismo precio.
- Al publicar una predicción: si su `changePct` para el producto supera el umbral. `lastForecastId` evita repetirla.

Las bajadas solo avisan si `onDrop` es `true`. Cada tendero nuevo arranca con una alarma del 3 % sobre el producto de referencia.

## Facturación (Wompi)
| Método | Ruta | Acceso | Entrada | Respuesta |
|---|---|---|---|---|
| GET | `/billing/subscription` | auth | — | `SubscriptionDTO` |
| GET | `/billing/wompi/config` | auth | — | `WompiConfigDTO` (tokens de aceptación vigentes obtenidos de `GET {wompi}/v1/merchants/{publicKey}`) |
| POST | `/billing/payment-source` | auth | `createPaymentSourceSchema` | `SubscriptionDTO`. Crea payment source en Wompi (`POST /v1/payment_sources` con llave privada), lo guarda como método por defecto y **cobra el primer mes** (`POST /v1/transactions` con `payment_source_id`, `recurrent: true`, firma de integridad). Si la prueba sigue vigente, NO cobra: el primer cobro ocurre al terminar la prueba. |
| DELETE | `/billing/payment-source` | auth | — | `SubscriptionDTO` (quita el cobro automático) |
| POST | `/billing/checkout` | auth | — | `CheckoutDTO`: link de Web Checkout de Wompi para pagar **un mes** con PSE / Nequi / Bancolombia / tarjeta (`https://checkout.wompi.co/p/?public-key&currency=COP&amount-in-cents&reference&signature:integrity&redirect-url=${WEB_URL}/panel/suscripcion/resultado`). Crea `Payment` PENDING. |
| GET | `/billing/payments/:reference` | auth | — | `PaymentDTO` (para la página de resultado; si sigue PENDING la API consulta `GET /v1/transactions/{id}` o por referencia) |
| GET | `/billing/payments` | auth | — | `PaymentDTO[]` del usuario |
| POST | `/billing/cancel` | auth | — | `SubscriptionDTO` (`cancelAtPeriodEnd = true`; conserva acceso hasta `currentPeriodEnd`) |
| POST | `/billing/resume` | auth | — | `SubscriptionDTO` |
| POST | `/webhooks/wompi` | público (firma) | evento Wompi | 200 siempre que la firma sea válida (aunque ya se haya procesado). Firma: `SHA256(valores de signature.properties concatenados + timestamp + WOMPI_EVENTS_SECRET) === signature.checksum`. Idempotente por checksum (`WebhookEvent`). `transaction.updated` APPROVED ⇒ aplica el pago una sola vez (`Payment.appliedAt`): suscripción ACTIVE, periodo +30 días desde `max(ahora, currentPeriodEnd)`; DECLINED/ERROR ⇒ marca el pago y notifica. |

**Modo `WOMPI_MODE=mock`** (por defecto en desarrollo): no llama a Wompi. `wompi/config` devuelve tokens falsos; `payment-source` acepta cualquier token y crea una fuente "VISA •••• 4242"; `checkout` devuelve `checkoutUrl = ${WEB_URL}/panel/suscripcion/resultado?id=mock&reference=...` y marca el pago APPROVED inmediatamente. Así todo el flujo se prueba sin llaves.

## Admin
| Método | Ruta | Entrada | Respuesta |
|---|---|---|---|
| GET | `/admin/stats` | — | `AdminStatsDTO` |
| GET | `/admin/products` | — | `ProductDTO[]` (incluye inactivos) |
| POST | `/admin/products` | `productSchema` | `ProductDTO` |
| PATCH | `/admin/products/:id` | `productSchema.partial()` | `ProductDTO` |
| GET | `/admin/prices?productId=&from=&to=` | — | `PriceEntryDTO[]` |
| GET | `/admin/prices/grid?weeks=12` | — | `{ dates: string[], products: ProductDTO[], cells: Record<productId, Record<date, PriceEntryDTO>> }` para la tabla de carga |
| POST | `/admin/prices/bulk` | `bulkPricesSchema` | `{ created, updated, alertsSent }` (upsert por producto+fecha, auditado; `alertsSent` = tenderos avisados por alarmas) |
| DELETE | `/admin/prices/:id` | — | 204 |
| GET | `/admin/planting` | — | `PlantingReportDTO[]`: mediciones del DANE e intenciones de siembra, del semestre más reciente al más antiguo |
| POST | `/admin/planting/intention` | `plantingIntentionSchema` (`year`, `semester` 1–2, `plantedHa`, `publishedAt`, `source`, `notes?`) | 201. Crea o reemplaza la intención de ese semestre (auditado) |
| DELETE | `/admin/planting/:id` | — | 204. Solo intenciones; los datos del DANE responden 400 |
| POST | `/admin/forecasts/generate` | `generateForecastSchema` | `ForecastDTO` DRAFT (usa `@arrox/prediction`; paddy como indicador adelantado y área sembrada, cada uno solo si mejora el examen; productos con < 8 semanas se omiten y se informan en `summary`) |
| GET | `/admin/forecasts?status=` | — | `ForecastDTO[]` |
| GET | `/admin/forecasts/:id` | — | `ForecastDTO` (+ `diagnostics` por ítem en `explanation`) |
| PATCH | `/admin/forecasts/:id` | `editForecastSchema` | `ForecastDTO` (solo DRAFT; recalcula `changePct`/`trend` si cambia `predictedPrice`) |
| POST | `/admin/forecasts/:id/approve` | — | `ForecastDTO` APPROVED (solo desde DRAFT) |
| POST | `/admin/forecasts/:id/publish` | — | `ForecastDTO` PUBLISHED (solo desde APPROVED). Archiva la publicada anterior, crea `Notification` FORECAST_PUBLISHED para todos los usuarios con acceso y encola `OutboundMessage` WHATSAPP (SKIPPED mientras `WHATSAPP_ENABLED=false` o sin opt-in). |
| POST | `/admin/forecasts/:id/reject` | `rejectForecastSchema` | `ForecastDTO` REJECTED (desde DRAFT o APPROVED) |
| GET | `/admin/users` | `paginationSchema` | `Paginated<AdminUserDTO>` |
| POST | `/admin/users/:id/subscription` | `adminUpdateSubscriptionSchema` | `AdminUserDTO` (para pagos manuales por Nequi/transferencia, cortesías, etc.; auditado) |
| GET | `/admin/payments` | `paginationSchema` + `status?` | `Paginated<PaymentDTO>` |
| GET | `/admin/audit` | `paginationSchema` | `Paginated<AuditLogDTO>` |

Todas las acciones admin que modifican datos escriben en `AuditLog`.

## Tareas programadas (jobs)
`npm run jobs:run` (o cron interno con `node-cron` en el proceso de la API cuando `JOBS_ENABLED=true`), cada hora:
1. **Fin de prueba**: TRIALING con `trialEndsAt` vencido ⇒ si tiene fuente de pago, cobra; si no, EXPIRED + notificación.
2. **Renovación**: ACTIVE con `currentPeriodEnd` vencido ⇒ si `cancelAtPeriodEnd` ⇒ CANCELED; si tiene fuente de pago ⇒ cobra (referencia única por periodo para no cobrar doble); si no ⇒ PAST_DUE.
3. **Reintentos**: PAST_DUE ⇒ reintenta a las 24 h y 48 h; pasado `graceDays` (3) ⇒ EXPIRED.
4. **Conciliación**: pagos PENDING de más de 15 min ⇒ consulta su estado en Wompi.
5. **Cola de salida**: procesa `OutboundMessage` QUEUED (WhatsApp cuando se active).
