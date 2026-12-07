# Despliegue de Arrox en AWS (escenario recomendado)

Basado en `docs/negocio/costos-y-punto-de-equilibrio.md`: **un servidor AWS Lightsail (~US$12/mes) + Cloudflare Free delante** (DNS, CDN, protección DDoS y WAF básico sin costo). AWS WAF no hace falta al inicio.

```
Tendero ─► Cloudflare (Free: SSL, DDoS, WAF básico, caché) ─► Lightsail: Nginx ─► Next.js :3000 / API :4000 ─► PostgreSQL local
                                                                                         └─► respaldo diario a S3
```

## 1. Dominio y Cloudflare
1. Compra el dominio en **Cloudflare Registrar** (precio de costo, sin revendedor).
2. En Cloudflare: registro `A` de `arrox.co` (y `www`) apuntando a la IP estática de Lightsail, **proxied** (nube naranja).
3. SSL/TLS en modo **Full (strict)**; activa "Always Use HTTPS" y "Bot Fight Mode".
4. Regla de WAF gratuita: limitar `/api/v1/auth/*` por IP.

## 2. Servidor Lightsail
1. Instancia Linux (Ubuntu LTS) del plan de ~US$12 (2 GB RAM) en `us-east-1` (o la más cercana), con **IP estática**.
2. Firewall de Lightsail: solo 22 (tu IP), 80 y 443.
3. Instalar: Node 24, Nginx, PostgreSQL 17, certbot, PM2:
   ```bash
   sudo apt update && sudo apt install -y nginx postgresql certbot python3-certbot-nginx
   curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - && sudo apt install -y nodejs
   sudo npm i -g pm2
   ```
4. Base de datos: `sudo -u postgres createuser arrox -P && sudo -u postgres createdb -O arrox arrox` (Postgres solo escucha en localhost).
5. Código en `/opt/arrox`: `git clone ... /opt/arrox && cd /opt/arrox && npm ci`.
6. `.env` de producción (a partir de `.env.example`):
   - `NODE_ENV=production`, `DATABASE_URL` real, `WEB_URL=https://arrox.co`, `SESSION_SECRET` largo (`openssl rand -hex 48`), `TRUST_PROXY=2` (Cloudflare + Nginx), `JOBS_ENABLED=true`.
   - `ADMIN_EMAIL`/`ADMIN_PASSWORD` reales y **`SEED_SAMPLE_DATA=false`**.
   - Wompi: `WOMPI_MODE=production` + llaves `pub_prod_`/`prv_prod_` + secretos de integridad y eventos.
   - Correo: `EMAIL_PROVIDER=ses` con el dominio verificado en SES.
   - `chmod 600 .env`.
7. Construir y migrar:
   ```bash
   npm run db:generate && npm run db:deploy && npm run db:seed
   npm run build --workspace @arrox/api && npm run build --workspace @arrox/web
   pm2 start infra/aws/ecosystem.config.cjs && pm2 save && pm2 startup
   ```
8. Nginx: copia `infra/nginx/arrox.conf` a `/etc/nginx/sites-available/`, enlázalo, `sudo certbot --nginx -d arrox.co -d www.arrox.co`, `sudo nginx -t && sudo systemctl reload nginx`.

## 3. Wompi
- En el panel de Wompi (producción): URL de eventos `https://arrox.co/api/v1/webhooks/wompi`.
- Prueba primero todo en **sandbox** (`WOMPI_MODE=sandbox`, llaves `pub_test_`) con las tarjetas de prueba de Wompi.

## 4. Respaldos y monitoreo
- Bucket S3 privado `arrox-backups` con cifrado y regla de ciclo de vida (35 días). Usuario IAM con permiso solo `s3:PutObject` a ese bucket.
- Cron: `0 3 * * * /opt/arrox/scripts/backup-db.sh` (con `DATABASE_URL` y `BACKUP_BUCKET`).
- Snapshot automático de Lightsail (opcional, ~US$1–2/mes).
- Monitoreo gratis: UptimeRobot sobre `https://arrox.co/api/v1/health`.

## 5. Actualizar a una nueva versión
```bash
cd /opt/arrox && git pull && npm ci && npm run db:generate && npm run db:deploy \
  && npm run build --workspace @arrox/api && npm run build --workspace @arrox/web && pm2 reload all
```

## Cuándo crecer
- > ~2.000 suscriptores o la CPU sostenida > 60 %: pasar Postgres a **RDS** y la app a 2 instancias detrás de un balanceador (correr los jobs en una sola: `JOBS_ENABLED=true` solo ahí).
- Si hay ataques que Cloudflare Free no frena: Cloudflare Pro o AWS WAF sobre CloudFront (ver costos).
