#!/bin/sh
set -eu
cd "$(dirname "$0")/../Resources"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
node=$(command -v node) || {
  /usr/bin/osascript -e 'display alert "Instale o Node.js 20 ou superior para abrir o Anti Lag Router."'
  exit 1
}
data="$HOME/Library/Application Support/Anti Lag Router"
mkdir -p "$data"
if [ ! -f "$data/routes.json" ]; then
  cp config/routes.example.json "$data/routes.json"
fi
exec "$node" src/panel.js --port 8788 --open --config "$data/routes.json"
