#!/bin/bash
# Run directly ON the Pi. Installs the dev service `veezbot-dev` (node on $ROBOT_DIR/dist), apart from the release's
# `veezbot` (scripts/pi/install.sh): own config file and VEEZBOT_HOME, so dev never touches the release's /boot config
# or update files. Which one runs is pi-mode.mjs's job: this only writes the unit.
# Usage: ROBOT_DIR=... bash install-service.sh  (via remote-install-service.mjs)
set -e

ROBOT_DIR="${ROBOT_DIR:-}"
if [ -z "$ROBOT_DIR" ]; then
  echo "Error: ROBOT_DIR is not set. Run via remote-install-service.mjs." >&2
  exit 1
fi

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh"
NODE_BIN="$(which node)"

echo "==> Node binary: $NODE_BIN"
echo "==> Robot dir:   $ROBOT_DIR"

# As the release's service (scripts/pi/install.sh): the same Node flags.
NODE_FLAGS="--enable-source-maps --max-semi-space-size=2 --max-old-space-size=128"
cat > /tmp/veezbot-dev.service << EOF2
[Unit]
Description=VeezBot Robot Client (dev build)
After=network-online.target
Wants=network-online.target
Conflicts=veezbot.service

[Service]
Type=simple
User=root
Environment=VEEZBOT_CONFIG_PATH=$ROBOT_DIR/veezbot.config.json
Environment=VEEZBOT_HOME=$ROBOT_DIR/.veezbot-home
ExecStart=$NODE_BIN $NODE_FLAGS $ROBOT_DIR/dist/main.js
Restart=always
RestartSec=5
# Above the app's own 8 s shutdown timeout: a hang costs 15 s, not systemd's default 90.
TimeoutStopSec=15
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF2

sudo mv /tmp/veezbot-dev.service /etc/systemd/system/veezbot-dev.service
sudo systemctl daemon-reload
echo "==> veezbot-dev.service installed."
