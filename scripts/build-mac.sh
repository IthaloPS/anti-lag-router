#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
[ "$(uname -s)" = Darwin ] || { echo "Execute a compilação em um Mac."; exit 1; }
app="dist/Anti Lag Router.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources/config"
cp scripts/mac/Info.plist "$app/Info.plist"
cp scripts/mac/launch.sh "$app/MacOS/launch"
chmod +x "$app/MacOS/launch"
cp -R src "$app/Resources/"
cp package.json "$app/Resources/"
cp config/routes.example.json "$app/Resources/config/"
plutil -lint "$app/Info.plist"
echo "Aplicativo gerado em dist/Anti Lag Router.app"
