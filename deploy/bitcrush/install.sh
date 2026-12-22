#!/usr/bin/env bash
# Ubuntu installer for bitcrush.dingbat.app (single-repo /var/www/burnout layout)
# Run from /var/www/burnout:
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
WEB_DIR="$REPO_ROOT/web"
ENV_DIR="/etc/bitcrush"
ENV_FILE="$ENV_DIR/bitcrush.env"

echo "[1/6] Checking required packages (nginx, certbot, openssl)..."
NEED_PKGS=()
command -v nginx   >/dev/null 2>&1 || NEED_PKGS+=(nginx)
command -v certbot >/dev/null 2>&1 || NEED_PKGS+=(certbot python3-certbot-nginx)
command -v openssl >/dev/null 2>&1 || NEED_PKGS+=(openssl)
if (( ${#NEED_PKGS[@]} > 0 )); then
  apt-get update --allow-releaseinfo-change -qq
  apt-get install -y -qq "${NEED_PKGS[@]}"
else
  echo "  All required packages already installed (skipping apt)."
fi

echo "[2/6] Ensuring $WEB_DIR is readable by www-data..."
chmod a+rX "$REPO_ROOT"
chmod -R a+rX "$WEB_DIR"

echo "[3/6] Building Go server -> /usr/local/bin/bits_crush_srv..."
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

echo "[4/6] Preparing $ENV_FILE..."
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

echo "[5/6] Installing systemd service & bitcrush CLI..."
install -m 0644 "$SCRIPT_DIR/bitcrush.service" /etc/systemd/system/bitcrush.service
install -m 0755 "$SCRIPT_DIR/bitcrush-ctl" /usr/local/bin/bitcrush
systemctl daemon-reload
systemctl enable bitcrush.service
if grep -q "CHANGE_ME_STRONG_PASSWORD" "$ENV_FILE"; then
  echo "  Skipping service start until you run deploy/bitcrush/mysql_setup.sql and set DB_PASSWORD in $ENV_FILE"
else
  systemctl restart bitcrush.service
fi

echo "[6/6] Enabling Nginx site $DOMAIN & TLS certificate..."
install -m 0644 "$SCRIPT_DIR/bitcrush.dingbat.app.nginx.conf" "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t
systemctl reload nginx

if [[ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]]; then
  echo "  TLS cert already exists for $DOMAIN (skipping certbot)."
elif [[ -n "$CERTBOT_EMAIL" ]]; then
  certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos -m "$CERTBOT_EMAIL"
else
  certbot --nginx -d "$DOMAIN" --redirect
fi

echo ""
echo "Done! Single-repo deploy is wired to $WEB_DIR."
echo "  Future updates: just run 'bitcrush update' (git pull + Go rebuild + restart)"
echo "  First-time DB:  edit deploy/bitcrush/mysql_setup.sql, run 'sudo mysql < deploy/bitcrush/mysql_setup.sql',"
echo "                  set DB_PASSWORD in $ENV_FILE, then run 'bitcrush restart && bitcrush health'."
