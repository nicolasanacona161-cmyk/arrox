# @arrox/notifications

Canales de notificación de Arrox.

| Canal | Estado | Implementación |
|---|---|---|
| `IN_APP` | **Activo** | `InAppChannel(persist)`: la API le pasa un callback que inserta en la tabla `Notification` con Prisma. |
| `WHATSAPP` | **Preparado, apagado** | `WhatsAppCloudChannel`: `POST https://graph.facebook.com/v21.0/{PHONE_NUMBER_ID}/messages` con una plantilla aprobada. Mientras `WHATSAPP_ENABLED !== "true"` no envía nada y devuelve `{ status: "SKIPPED" }`. |

Cuando se publica una predicción, la API crea la notificación IN_APP de cada usuario con acceso y
encola un `OutboundMessage` (canal WHATSAPP). Con el canal apagado, o si el usuario no dio
`whatsappOptIn`, el mensaje queda en `SKIPPED`. Si está encendido y hay opt-in queda `QUEUED` y el job
"cola de salida" (`npm run jobs:run` o el cron interno) lo envía y lo marca `SENT`/`FAILED`.

## Qué falta para activar WhatsApp

1. **Cuenta de WhatsApp Business Platform** en Meta Business Manager, con el negocio **verificado**
   (documentos de la empresa) y método de pago para las conversaciones iniciadas por el negocio.
2. **Número de teléfono** dedicado registrado en la Cloud API (no puede estar en la app normal de
   WhatsApp). Copiar su **Phone Number ID** a `WHATSAPP_PHONE_NUMBER_ID`.
3. **Token de acceso permanente** de un *System User* con permisos `whatsapp_business_messaging`
   (no el token temporal de 24 h). Va en `WHATSAPP_ACCESS_TOKEN` (secreto: nunca en el repo).
4. **Plantilla aprobada** por Meta, categoría *Utility*, idioma español, con nombre igual a
   `WHATSAPP_TEMPLATE_FORECAST` (por defecto `arrox_nueva_prediccion`) y dos variables en el cuerpo:
   `{{1}}` = nombre del tendero, `{{2}}` = titular de la predicción. Ejemplo:
   > Hola {{1}}, hay una nueva predicción del precio del arroz en Arrox: {{2}}. Entra a tu panel para ver el detalle.
   Las alarmas de precio usan una segunda plantilla, `WHATSAPP_TEMPLATE_PRICE_ALERT` (por defecto
   `arrox_alarma_precio`), con las mismas dos variables: `{{1}}` = nombre, `{{2}}` = el movimiento. Ejemplo:
   > Hola {{1}}, alarma de Arrox: {{2}}. Revisa tu panel antes de hacer el pedido.
   Si el idioma aprobado no es `es_CO`, definir `WHATSAPP_TEMPLATE_LANGUAGE` (ej. `es`).
5. **Opt-in explícito del usuario**: el tendero debe activar `whatsappOptIn` en su perfil
   (`PATCH /api/v1/me`), con texto claro sobre qué mensajes recibirá (Ley 1581 de 2012 y política de
   WhatsApp). Sin opt-in nunca se envía.
6. (Recomendado) Webhook de estados de Meta para marcar entregado/leído y manejar bajas ("STOP").
7. Encender: `WHATSAPP_ENABLED=true` y `JOBS_ENABLED=true` (o programar `npm run jobs:run`).

## Uso

```ts
import { InAppChannel, WhatsAppCloudChannel, whatsappConfigFromEnv } from "@arrox/notifications";

const inApp = new InAppChannel(async (msgs) => {
  await prisma.notification.createMany({ data: msgs.map(({ userId, type, title, body, link }) => ({ userId, type, title, body, link })) });
});
const whatsapp = new WhatsAppCloudChannel(whatsappConfigFromEnv());
await whatsapp.send({ userId, type: "FORECAST_PUBLISHED", title, body, to: "3001234567",
  template: { name: "arrox_nueva_prediccion", bodyParams: ["Marta", headline] } }); // → SKIPPED si está apagado
```
