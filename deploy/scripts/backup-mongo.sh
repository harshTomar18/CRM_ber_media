#!/usr/bin/env bash
# Daily MongoDB backup script with 14-day retention.
# Schedule via cron: 0 2 * * * /var/www/sales-crm/deploy/scripts/backup-mongo.sh >> /var/log/sales-crm/backup.log 2>&1
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/sales-crm/mongo}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
MONGO_URI="${MONGO_URI:?MONGO_URI environment variable must be set}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/sales_crm_${TIMESTAMP}.archive.gz"

mkdir -p "$BACKUP_DIR"
mongodump --uri="$MONGO_URI" --archive="$OUT_FILE" --gzip
echo "[$(date -u)] Backup created: $OUT_FILE"

find "$BACKUP_DIR" -name 'sales_crm_*.archive.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -u)] Pruned backups older than ${RETENTION_DAYS} days"
