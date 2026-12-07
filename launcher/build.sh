#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
version=${1:-dev}
name=${2:-CHESS-WRAITH-Launcher.exe}

mkdir -p "$root/launcher/assets" "$root/dist"
cp "$root/chess-wraith.user.js" "$root/launcher/assets/userscript.js"

cd "$root/launcher"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath \
  -ldflags "-s -w -H=windowsgui -X main.buildVersion=$version" \
  -o "$root/dist/$name" .
