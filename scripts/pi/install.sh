#!/bin/bash
# Installs the VeezBot robot on a Raspberry Pi (run ON the Pi, as root), or reinstalls it with a new token:
#   curl -fsSL https://github.com/veezbot/robot/releases/latest/download/install.sh | sudo bash -s -- --token <token>
# Options: --server <url> (default https://api.veezbot.com), --version <x.y.z> (default: the latest release).
set -euo pipefail

REPO="${VEEZBOT_REPO:-veezbot/robot}"
HOME_DIR=/opt/veezbot
NODE_VERSION=22.22.2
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

asset_url() { # <file>: an asset of --version's release, or of the latest one
  if [ -n "$VERSION" ]; then echo "https://github.com/$REPO/releases/download/robot%40$VERSION/$1"
  else echo "https://github.com/$REPO/releases/latest/download/$1"; fi
}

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
# The release's Node CLI writes it (`veezbot config set`): one implementation of where the file goes and how it merges.
# No release is installed yet, and `veezbot update` below needs the config to connect: the CLI is fetched on its own.
NODE_CLI="$(mktemp)"
trap 'rm -f "$NODE_CLI"' EXIT
curl -fsSL "$(asset_url cli.js)" -o "$NODE_CLI" || die "no cli.js in that release: a version older than the Node CLI"
node_cli() { "$HOME_DIR/node/bin/node" "$NODE_CLI" "$@"; }
if [ -n "$TOKEN" ]; then
  node_cli config set --token "$TOKEN" --server-url "$SERVER" | sed 's/^/    /'
elif node_cli status --json | grep -q '"tokenSet": true'; then
  echo "    keeping the current config"
else
  die "--token <token> required (your robot's token on veezbot.com)"
fi

step "[4/5] veezbot command and service"
curl -fsSL "$(asset_url veezbot)" -o /usr/local/bin/veezbot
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
