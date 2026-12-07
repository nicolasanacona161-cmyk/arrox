#!/usr/bin/env bash
# Respaldo diario de PostgreSQL a S3 (correr con cron en el servidor de producción).
#   0 3 * * * /opt/arrox/scripts/backup-db.sh >> /var/log/arrox-backup.log 2>&1
# Requiere: pg_dump, aws cli con un rol/usuario que solo pueda escribir en el bucket.
set -euo pipefail

: "${DATABASE_URL:?Falta DATABASE_URL}"
: "${BACKUP_BUCKET:?Falta BACKUP_BUCKET (ej. s3://arrox-backups)}"

STAMP=$(date -u +%Y%m%d-%H%M%S)
FILE="/tmp/arrox-${STAMP}.sql.gz"

pg_dump --no-owner --format=plain "$DATABASE_URL" | gzip -9 > "$FILE"
aws s3 cp "$FILE" "${BACKUP_BUCKET}/daily/arrox-${STAMP}.sql.gz" --storage-class STANDARD_IA
rm -f "$FILE"
echo "$(date -u) respaldo OK: arrox-${STAMP}.sql.gz"
# Retención: configura una regla de ciclo de vida en el bucket (ej. borrar a los 35 días).
