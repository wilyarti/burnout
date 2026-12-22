#!/usr/bin/env bash
# Ubuntu installer for bitcrush.dingbat.app (Nginx + Certbot TLS + Go systemd + MySQL + ch-authd)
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
  go mod tidy
  CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /usr/local/bin/bits_crush_srv .
)
chmod 0755 /usr/local/bin/bits_crush_srv

echo "[4/7] Preparing /etc/bitcrush/bitcrush.env..."
mkdir -p "$ENV_DIR"
if [[ ! -f "$ENV_FILE" ]]; then
  SECRET="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" << EOF
BITS_CRUSH_HMAC_SECRET=${SECRET}
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=bitcrush
DB_USERNAME=bitcrush
DB_PASSWORD='CHANGE_ME_STRONG_PASSWORD'
CH_AUTHD_URL=http://127.0.0.1:8081
EOF
  chown root:www-data "$ENV_FILE"
  chmod 0640 "$ENV_FILE"
  echo "  Created $ENV_FILE — UPDATE DB_PASSWORD & CH_AUTHD_URL, then run: bitcrush restart"
else
  echo "  Keeping existing $ENV_FILE"
fi

echo "[5/7] Installing systemd service & bitcrush helper CLI..."
install -m 0644 "$SCRIPT_DIR/bitcrush.service" /etc/systemd/system/bitcrush.service
install -m 0755 "$SCRIPT_DIR/bitcrush-ctl" /usr/local/bin/bitcrush
systemctl daemon-reload
systemctl enable bitcrush.service
if grep -q "CHANGE_ME_STRONG_PASSWORD" "$ENV_FILE"; then
  echo "  Skipping service start until you run deploy/bitcrush/mysql_setup.sql and set the real password in $ENV_FILE"
else
  systemctl restart bitcrush.service
fi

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
echo "Done! Next steps if this is a fresh install:"
echo "  1. Edit deploy/bitcrush/mysql_setup.sql (set password) and run: sudo mysql < deploy/bitcrush/mysql_setup.sql"
echo "  2. Update DB_PASSWORD (keep single quotes for special chars like !) and CH_AUTHD_URL in /etc/bitcrush/bitcrush.env"
echo "  3. Run: bitcrush restart && bitcrush health"
