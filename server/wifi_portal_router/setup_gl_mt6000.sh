#!/bin/sh
# GL.iNet GL-MT6000 (OpenWrt 21.02) installer for wifi_portal_router
# Run on the router (root@192.168.8.1) AFTER copying /usr/local/bin/wifi_portal_router

set -e

mkdir -p /etc/wifi_portal

if [ ! -f /etc/wifi_portal/portal.env ]; then
cat << 'EOF' > /etc/wifi_portal/portal.env
PORTAL_LISTEN=:2050
PORTAL_IFACE=br-guest
PORTAL_LEDGER_URL=https://bitcrush.dingbat.app/api/wifi/ledger
PORTAL_POLL_SECONDS=30
PORTAL_STATE_FILE=/etc/wifi_portal/state.json
# Set a parent PIN to add Khan Academy bonus minutes or reset a kid's PIN from the portal
PORTAL_ADMIN_PIN=2468
PORTAL_WALLED_GARDEN_HOSTS=bitcrush.dingbat.app
PORTAL_BYPASS_MACS=00:08:22:50:fe:56
PORTAL_DRY_RUN=false
EOF
chmod 600 /etc/wifi_portal/portal.env
echo "Created /etc/wifi_portal/portal.env (edit PORTAL_ADMIN_PIN before starting!)"
fi

cat << 'EOF' > /etc/init.d/wifi_portal
#!/bin/sh /etc/rc.common

START=95
STOP=10
USE_PROCD=1

start_service() {
    procd_open_instance
    procd_set_param command /usr/local/bin/wifi_portal_router -env /etc/wifi_portal/portal.env
    procd_set_param respawn
    procd_set_param stdout 1
    procd_set_param stderr 1
    procd_close_instance
}
EOF

chmod +x /etc/init.d/wifi_portal
/etc/init.d/wifi_portal enable
/etc/init.d/wifi_portal restart

echo "Done! Check logs with: logread -e wifi_portal"
echo "Reminder: verify Guest Wi-Fi bridge name with 'ip -4 addr' (br-guest) and disable mtkhnat if streams bypass expiry."
