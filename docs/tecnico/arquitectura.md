# Arquitectura de Arrox

## Mapa de carpetas

```
Arrox/
├── apps/
│   ├── web/            Next.js 16 (App Router): landing, panel del tendero, panel admin
│   └── api/            Express 5 + TypeScript: auth, mercado, predicciones, Wompi, jobs
├── packages/
│   ├── shared/         Constantes de negocio, esquemas zod (entrada) y DTO (salida), formato COP
│   ├── database/       Prisma 7 (schema, migraciones, seed) + Postgres embebido para desarrollo
│   ├── prediction/     Motor de predicción (TypeScript puro, sin dependencias)
│   └── notifications/  Canales de notificación: en la página (activo) y WhatsApp (preparado)
├── infra/
│   ├── aws/            Guía de despliegue, PM2
│   ├── nginx/          Proxy inverso + HTTPS + límites de peticiones
│   └── docker/         Dockerfiles y docker-compose (opcional)
├── docs/
│   ├── tecnico/        Arquitectura, contrato de la API
│   ├── operacion/      Manual del administrador
│   └── negocio/        Costos y punto de equilibrio
└── scripts/            dev.mjs (levanta API + web), backup-db.sh (respaldo a S3)
```

## Cómo se conectan

```
Navegador (celular del tendero / PC del admin)
   │  https://arrox.co  (una sola URL → cookies de primera parte, sin CORS)
   ▼
Nginx ──► Next.js :3000 ──(rewrite /api/*)──► API Express :4000 ──► PostgreSQL
                                                │
                                                ├─► Wompi (cobros, fuentes de pago, consulta de transacciones)
                                                ├─► Correo (SES) para recuperar contraseña
                                                └─► WhatsApp Cloud API (preparado, apagado)
Wompi ──(webhook firmado)──► /api/v1/webhooks/wompi
```

- La **tarjeta nunca toca nuestros servidores**: el navegador la tokeniza directo en Wompi con la llave pública; la API solo recibe el token y crea una *payment source* para el cobro recurrente.
- Las **sesiones** son del lado del servidor (tabla `Session`): se pueden revocar (cerrar sesión en todos los dispositivos, cambio de contraseña).
- La **API es la única que habla con la base de datos**.

## Flujo de la predicción (núcleo del negocio)

```
Admin carga precios ─► Generar predicción ─► DRAFT ─► (edita valores/titular) ─► APPROVED ─► PUBLISHED
                                              └────────────── Rechazar ──────────────┘          │
                                                                                               ▼
                                   Notificación en la página a todos los suscriptores + cola WhatsApp (SKIPPED)
                                   La predicción publicada anterior pasa a ARCHIVED (queda en el historial)
```

Motor (`packages/prediction`): normaliza a semanas, prueba cinco modelos ("no cambia", inercia, Holt amortiguado, estacional y regresión reciente) contra el pasado y se queda con la mezcla que menos se equivoca, nunca peor que "el precio no cambia". El **paddy verde** y el **área sembrada** solo ajustan la predicción si bajan el error de ese examen. Genera frases en español para el tendero. Detalle en `docs/tecnico/modelo-de-prediccion.md`. El admin siempre tiene la última palabra: puede ajustar el precio esperado y la fecha antes de aprobar; se guarda el valor original del modelo (`modelPrice`) para medir después qué tan bien acierta cada uno.

## Suscripción

| Estado | Acceso | Cómo llega |
|---|---|---|
| TRIALING | Sí | Al registrarse (7 días) |
| ACTIVE | Sí | Pago aprobado (Wompi o activación manual del admin) |
| PAST_DUE | Sí (3 días de gracia) | Falló el cobro automático; se reintenta |
| CANCELED | No (al terminar el periodo) | El tendero canceló |
| EXPIRED | No | Terminó la prueba sin pagar o se agotaron los reintentos |

Dos formas de pago: **automático** (tarjeta o Nequi tokenizados, cobro cada 30 días por un job) y **mes a mes** (Web Checkout de Wompi con PSE, Nequi, Bancolombia o tarjeta). Además el admin puede activar manualmente a quien pague por fuera (auditado).

## Seguridad (resumen)

HTTPS (Let's Encrypt), cookies `HttpOnly`/`Secure`/`SameSite=Lax`, header anti-CSRF, contraseñas con bcrypt, límites de peticiones (Nginx + API), validación zod en toda entrada, roles TENDERO/ADMIN, auditoría de acciones admin, webhook de Wompi verificado por firma e idempotente, secretos solo en `.env` del servidor, respaldos diarios cifrados en S3. Ver en `docs/negocio/costos-y-punto-de-equilibrio.md` la recomendación sobre AWS WAF.
