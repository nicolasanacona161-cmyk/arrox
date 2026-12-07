# Arrox

Precio nacional del arroz en Colombia y **predicción de cuándo y cuánto va a subir**, por suscripción mensual para tenderos ($12.000 COP/mes, 7 días gratis). Un administrador carga los precios, el sistema genera la predicción, el admin la revisa, la aprueba y la publica.

## Estructura

| Carpeta | Qué hay |
|---|---|
| `apps/web` | Next.js 16: landing, panel del tendero (móvil primero), panel admin |
| `apps/api` | Express 5: auth, mercado, predicciones, pagos Wompi, webhooks, jobs de cobro |
| `packages/database` | Prisma 7 + PostgreSQL: usuarios, sesiones, suscripciones, pagos, webhooks, precios, predicciones, notificaciones, cola WhatsApp, auditoría |
| `packages/prediction` | Motor de predicción (Holt amortiguado + estacionalidad + regresión, paddy como indicador adelantado) |
| `packages/notifications` | Canal en la página (activo) y WhatsApp Cloud API (preparado, apagado) |
| `packages/shared` | Tipos, validaciones y constantes compartidas |
| `infra/` | Nginx, PM2, Docker, guía de despliegue en AWS |
| `docs/` | Arquitectura, contrato de la API, manual del admin, **costos y punto de equilibrio** |
| `scripts/` | Arranque en desarrollo, respaldo de la base de datos |

## Arrancar en tu computador

Requisitos: Node 20+ (no necesitas Docker ni instalar Postgres).

```powershell
npm install
Copy-Item .env.example .env
```

Terminal 1 — base de datos (déjala abierta):
```powershell
npm run db:start
```

Terminal 2 — la primera vez:
```powershell
npm run db:generate; npm run db:deploy; npm run db:seed
```

Terminal 2 — API + web:
```powershell
npm run dev
```

Abre http://localhost:3000

| Usuario de prueba | Correo | Contraseña |
|---|---|---|
| Administrador | admin@arrox.local | Admin12345 |
| Tendero (en prueba gratis) | tendero@arrox.local | Tendero12345 |

Los precios del seed son **simulados** (2 años) solo para probar. Wompi arranca en modo `mock`: los pagos se aprueban sin cobrar.

## Comandos útiles

| Comando | Para qué |
|---|---|
| `npm run test` | Pruebas (motor de predicción + API) |
| `npm run typecheck` | Revisión de tipos de todo el monorepo |
| `npm run jobs:run` | Corre una vez los jobs de cobro/renovación |
| `npm run evaluate --workspace @arrox/prediction` | Qué tan bien acierta el motor con los datos cargados |
| `npm run studio --workspace @arrox/database` | Ver la base de datos en el navegador |

## Documentación
- [Arquitectura](docs/tecnico/arquitectura.md) · [Contrato de la API](docs/tecnico/api.md)
- [Manual del administrador](docs/operacion/manual-admin.md)
- [Costos y punto de equilibrio](docs/negocio/costos-y-punto-de-equilibrio.md)
- [Despliegue en AWS](infra/aws/README.md) · [Activar WhatsApp](packages/notifications/README.md)
