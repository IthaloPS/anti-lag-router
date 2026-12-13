#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
package="dist/Anti Lag Router Windows"
mkdir -p "$package/config"
cp "scripts/windows/Anti Lag Router.cmd" "$package/"
cp -R src "$package/"
cp package.json README.md "$package/"
cp config/routes.example.json "$package/config/"
echo "Pacote gerado em $package"
