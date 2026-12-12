# Arrox

Plataforma de suscripción para tenderos en Colombia: precio nacional del arroz (bulto, arroba, libra, marcas y paddy) y predicción de cuándo y cuánto va a subir. El administrador carga los precios, genera la predicción, la revisa y la publica.

[![CI](https://github.com/nicolasanacona161-cmyk/arrox/actions/workflows/ci.yml/badge.svg)](https://github.com/nicolasanacona161-cmyk/arrox/actions/workflows/ci.yml)

## Stack

- **Web:** Next.js 16, React 19, Tailwind CSS 4, Recharts
- **API:** Node.js, Express 5, Zod
- **Datos:** PostgreSQL, Prisma 7
- **Pagos:** Wompi (cobro recurrente con tarjeta/Nequi y Web Checkout con PSE)
- **Infraestructura:** AWS Lightsail, Nginx, PM2, Cloudflare

## Estructura

```
apps/
  web/                 landing, panel del tendero y panel de administración
  api/                 API REST, webhooks de Wompi y tareas de cobro
packages/
  shared/              tipos, validaciones y constantes compartidas
  database/            esquema Prisma, migraciones y datos iniciales
  prediction/          motor de predicción de precios
  notifications/       notificaciones en la página y WhatsApp (desactivado)
infra/                 Nginx, PM2, Docker y guía de despliegue
docs/                  arquitectura, API, operación y costos
informacion/           boletines del DANE de referencia; cargar-a-la-pagina/ (archivos por cargar) e informes/
scripts/               arranque local y respaldos
```

## Desarrollo local

Requisito: Node.js 24 (no hace falta instalar PostgreSQL ni Docker; se usa un Postgres embebido).

```bash
npm start
```

La primera vez instala dependencias, crea `.env`, la base de datos y los datos de ejemplo; luego levanta todo y abre http://localhost:3000. En Windows también se puede hacer doble clic en `iniciar.cmd`.

Usuarios de prueba (solo locales):

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | admin@arrox.local | Admin12345 |
| Tendero | tendero@arrox.local | Tendero12345 |

La semilla carga precios simulados para desarrollar. Para usar los precios oficiales del DANE (SIPSA, arroz en molinos, mensual desde 2013) y el área sembrada por semestre (ENAM, desde 2000) en su lugar:

```bash
npm run db:import-sipsa -- --reemplazar-simulados
npm run db:import-enam
```

Wompi arranca en modo `mock` (no cobra).

### Scripts

| Comando | Descripción |
|---|---|
| `npm start` | Base de datos, API y web en un solo proceso |
| `npm run dev` | API y web (con la base de datos ya corriendo: `npm run db:start`) |
| `npm test` | Pruebas del motor de predicción y de la API |
| `npm run typecheck` | Verificación de tipos de todo el monorepo |
| `npm run format` | Formatea el código con Prettier |
| `npm run db:import-sipsa` | Descarga del DANE la serie oficial de precios del arroz en molinos y la carga |
| `npm run db:import-enam` | Descarga del DANE el área sembrada de arroz por semestre (ENAM) y la carga |
| `npm run forecast:evaluate` | Examen del motor con los precios cargados (`-- 12 --sin-siembra` para compararlo sin la siembra) |
| `npm run jobs:run` | Ejecuta una vez las tareas de cobro y renovación |

## Documentación

- [Arquitectura](docs/tecnico/arquitectura.md)
- [API](docs/tecnico/api.md)
- [Modelo de predicción: fórmulas](docs/tecnico/modelo-de-prediccion.md)
- [Manual del administrador](docs/operacion/manual-admin.md)
- [Costos y punto de equilibrio](docs/negocio/costos-y-punto-de-equilibrio.md)
- [La cuenta con una suscripción de $20.000 al mes](informacion/informes/cuenta-suscripcion-20000.md)
- [Informe de Arrox: cómo está hecha la página, de dónde salen los datos y cómo se predice](informacion/informes/informe-arrox.md)
- [Archivos para cargar a la página](informacion/cargar-a-la-pagina/LEEME.md)
- [Despliegue en AWS](infra/aws/README.md)
- [Activar WhatsApp](packages/notifications/README.md)

## Licencia

Código propietario. Todos los derechos reservados.
