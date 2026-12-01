#!/bin/bash
# Installs the VeezBot robot on a Raspberry Pi (run ON the Pi, as root), or reinstalls it with a new token:
#   curl -fsSL https://github.com/veezbot/robot/releases/latest/download/install.sh | sudo bash -s -- --token <token>
# Options: --server <url> (default https://api.veezbot.com), --version <x.y.z> (default: the latest release).
set -euo pipefail

REPO="${VEEZBOT_REPO:-veezbot/robot}"
HOME_DIR=/opt/veezbot
NODE_VERSION=22.22.2
# The file the robot reads last: the one on the SD card's FAT partition (/boot/firmware, written from a PC) when there
# is one, so the new token is not shadowed by it; /boot otherwise (root filesystem, chmod 600).
CONFIG=/boot/veezbot.config.json
[ -f /boot/firmware/veezbot.config.json ] && CONFIG=/boot/firmware/veezbot.config.json
SERVER=https://api.veezbot.com
TOKEN=""
VERSION=""

die()  { echo "install: $*" >&2; exit 1; }
step() { echo "==> $*"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --token)   TOKEN="${2:-}";   shift 2 ;;
    --server)  SERVER="${2:-}";  shift 2 ;;
    --version) VERSION="${2:-}"; shift 2 ;;
    *) die "unknown option: $1" ;;
  esac
done

[ "$(id -u)" = 0 ] || die "run as root (… | sudo bash -s -- --token <token>)"
[ -n "$TOKEN" ] || [ -f "$CONFIG" ] || die "--token <token> required (your robot's token on veezbot.com)"

case "$(uname -m)" in
  aarch64) ARCH=arm64 ;;
  armv7l)  ARCH=armv7l ;;
  x86_64)  ARCH=x64 ;;
  *) die "unsupported CPU $(uname -m): Node $NODE_VERSION needs a 64-bit Pi or an ARMv7 one (Pi 2 and later)" ;;
esac

step "[1/5] System packages"
# No debconf prompts (and none of its "unable to initialize frontend" noise): nobody answers them over a pipe.
export DEBIAN_FRONTEND=noninteractive
# On a first boot (cloud-init), the system's own apt run holds the lock for a while: wait for it rather than fail.
APT=(apt-get -o DPkg::Lock::Timeout=600)
"${APT[@]}" update -qq
"${APT[@]}" install -y -qq curl ca-certificates xz-utils build-essential python3 ffmpeg espeak-ng
# The GPIO library pigpio (the npm module) builds on; missing from some images, the robot then runs without GPIO.
"${APT[@]}" install -y -qq pigpio || echo "    pigpio not available: GPIO disabled"

step "[2/5] Node.js $NODE_VERSION"
if [ "$("$HOME_DIR/node/bin/node" --version 2>/dev/null || true)" != "v$NODE_VERSION" ]; then
  rm -rf "$HOME_DIR/node" && mkdir -p "$HOME_DIR/node"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$ARCH.tar.xz" \
    | tar -xJ -C "$HOME_DIR/node" --strip-components=1
fi

step "[3/5] Config"
if [ -n "$TOKEN" ]; then
  # JSON-escaped by node: the token and URL go in as data, never as shell or JSON syntax. The file's other
  # (local-only) keys are kept: a new token must not wipe them.
  "$HOME_DIR/node/bin/node" -e '
    const fs = require("fs"); const [path, serverUrl, token] = process.argv.slice(1);
    let current = {}; try { current = JSON.parse(fs.readFileSync(path, "utf8")); } catch {}
    fs.writeFileSync(path + ".tmp", JSON.stringify({ ...current, serverUrl, token }, null, 2) + "\n");' \
    "$CONFIG" "$SERVER" "$TOKEN"
  mv "$CONFIG.tmp" "$CONFIG"
  chmod 600 "$CONFIG" 2>/dev/null || true  # no-op on the FAT partition
  echo "    $CONFIG written ($SERVER)"
else
  echo "    keeping $CONFIG"
fi

step "[4/5] veezbot command and service"
if [ -n "$VERSION" ]; then CLI_URL="https://github.com/$REPO/releases/download/robot%40$VERSION/veezbot"
else CLI_URL="https://github.com/$REPO/releases/latest/download/veezbot"; fi
curl -fsSL "$CLI_URL" -o /usr/local/bin/veezbot
chmod 755 /usr/local/bin/veezbot

cat > /etc/systemd/system/veezbot.service <<EOF
[Unit]
Description=VeezBot Robot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=root
ExecStart=$HOME_DIR/node/bin/node --enable-source-maps $HOME_DIR/current/main.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q veezbot

step "[5/5] Robot release"
/usr/local/bin/veezbot update $VERSION

echo ""
echo "==> Installed: VeezBot robot $(/usr/local/bin/veezbot version)"
echo "    Logs:   veezbot logs"
echo "    Update: sudo veezbot update (automatic when allowed on veezbot.com)"
