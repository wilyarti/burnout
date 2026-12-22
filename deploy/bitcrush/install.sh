#!/usr/bin/env bash
# Ubuntu installer for bitcrush.dingbat.app (Nginx + Certbot TLS + Go systemd service)
# Run from the repository root:
#   sudo bash deploy/bitcrush/install.sh [certbot-email@example.com]
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Please run as root (e.g. sudo bash deploy/bitcrush/install.sh [email])" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
CERTBOT_EMAIL="${1:-}"

DOMAIN="bitcrush.dingbat.app"
WEB_DST="/var/www/bitcrush"
DATA_DIR="/var/lib/bitcrush"
ENV_DIR="/etc/bitcrush"
ENV_FILE="$ENV_DIR/bitcrush.env"

echo "[1/7] Checking packages (nginx, certbot, python3-certbot-nginx)..."
apt-get update -qq
apt-get install -y -qq nginx certbot python3-certbot-nginx rsync openssl

echo "[2/7] Publishing static web files to $WEB_DST..."
mkdir -p "$WEB_DST"
rsync -a --delete "$REPO_ROOT/web/" "$WEB_DST/"
chown -R www-data:www-data "$WEB_DST"
chmod -R u=rwX,go=rX "$WEB_DST"

echo "[3/7] Building Go server -> /usr/local/bin/bits_crush_srv..."
if ! command -v go >/dev/null 2>&1; then
  echo "ERROR: 'go' compiler not found in PATH. Install Go 1.22+ and re-run." >&2
  exit 1
fi
(
  cd "$REPO_ROOT/server/bits_crush_srv"
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /usr/local/bin/bits_crush_srv .
)
chmod 0755 /usr/local/bin/bits_crush_srv

echo "[4/7] Preparing runtime directory & HMAC secret..."
mkdir -p "$DATA_DIR" "$ENV_DIR"
chown -R www-data:www-data "$DATA_DIR"
chmod 0750 "$DATA_DIR"
if [[ ! -f "$ENV_FILE" ]]; then
  SECRET="$(openssl rand -hex 32)"
  printf 'BITS_CRUSH_HMAC_SECRET=%s\n' "$SECRET" > "$ENV_FILE"
  chown root:www-data "$ENV_FILE"
  chmod 0640 "$ENV_FILE"
  echo "  Generated new secret in $ENV_FILE"
else
  echo "  Keeping existing $ENV_FILE"
fi

echo "[5/7] Installing systemd service & bitcrush helper CLI..."
install -m 0644 "$SCRIPT_DIR/bitcrush.service" /etc/systemd/system/bitcrush.service
install -m 0755 "$SCRIPT_DIR/bitcrush-ctl" /usr/local/bin/bitcrush
systemctl daemon-reload
systemctl enable --now bitcrush.service

echo "[6/7] Enabling Nginx site $DOMAIN..."
install -m 0644 "$SCRIPT_DIR/bitcrush.dingbat.app.nginx.conf" "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t
systemctl reload nginx

echo "[7/7] Issuing Let's Encrypt TLS certificate via Certbot..."
if [[ -n "$CERTBOT_EMAIL" ]]; then
  certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos -m "$CERTBOT_EMAIL"
else
  certbot --nginx -d "$DOMAIN" --redirect
fi

echo ""
echo "Done! Verify with:"
echo "  bitcrush status"
echo "  bitcrush health"
echo "  bitcrush logs"
