#!/usr/bin/env bash
# VM startup script (runs as root on every boot). Installs Docker, mounts the content disk and
# starts Caddy (HTTPS) + Ghost with Docker Compose. Settings come from instance metadata,
# the database password from Secret Manager, so no secret is stored in metadata.
set -euo pipefail

md() {
    curl -sf -H "Metadata-Flavor: Google" \
        "http://metadata.google.internal/computeMetadata/v1/instance/attributes/$1"
}

SITE_HOST="$(md site-host)"
DB_HOST="$(md db-host)"
DB_NAME="$(md db-name)"
DB_USER="$(md db-user)"
DB_SECRET="$(md db-secret)"
GHOST_IMAGE="$(md ghost-image)"

APP_DIR=/opt/ghost
DATA_DIR=/mnt/ghost-data
DISK=/dev/disk/by-id/google-ghost-content

# --- Docker ---
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
    curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

# --- Persistent content disk (uploaded images, themes, Caddy certificates) ---
if ! blkid "$DISK" >/dev/null 2>&1; then
    mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0 "$DISK"
fi
mkdir -p "$DATA_DIR"
if ! mountpoint -q "$DATA_DIR"; then
    mount -o discard,defaults "$DISK" "$DATA_DIR"
fi
grep -q "$DATA_DIR" /etc/fstab || echo "$DISK $DATA_DIR ext4 discard,defaults,nofail 0 2" >> /etc/fstab
mkdir -p "$DATA_DIR/content" "$DATA_DIR/caddy"
chown -R 1000:1000 "$DATA_DIR/content"   # Ghost runs as the node user (uid 1000)

# --- Config ---
mkdir -p "$APP_DIR"
DB_PASSWORD="$(gcloud secrets versions access latest --secret="$DB_SECRET")"
umask 077
cat > "$APP_DIR/.env" <<EOF
SITE_HOST=$SITE_HOST
GHOST_IMAGE=$GHOST_IMAGE
DB_HOST=$DB_HOST
DB_NAME=$DB_NAME
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASSWORD
DATA_DIR=$DATA_DIR
EOF
umask 022

cat > "$APP_DIR/Caddyfile" <<'EOF'
{$SITE_HOST} {
    encode zstd gzip
    reverse_proxy ghost:2368
}
EOF

cat > "$APP_DIR/compose.yml" <<'EOF'
services:
  caddy:
    image: caddy:2
    restart: always
    ports:
      - "80:80"
      - "443:443"
    environment:
      SITE_HOST: ${SITE_HOST}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ${DATA_DIR}/caddy:/data
    depends_on:
      - ghost

  ghost:
    image: ${GHOST_IMAGE}
    restart: always
    expose:
      - "2368"
    environment:
      url: https://${SITE_HOST}
      NODE_ENV: production
      database__client: mysql
      database__connection__host: ${DB_HOST}
      database__connection__port: 3306
      database__connection__user: ${DB_USER}
      database__connection__password: ${DB_PASSWORD}
      database__connection__database: ${DB_NAME}
      # No SMTP is configured: without this, logins from a new device wait for an emailed code
      security__staffDeviceVerification: "false"
    volumes:
      - ${DATA_DIR}/content:/var/lib/ghost/content
EOF

cd "$APP_DIR"
docker compose pull
docker compose up -d --remove-orphans
