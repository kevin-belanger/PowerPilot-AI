#!/bin/sh
set -eu
cd "$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
export POWERPILOT_MODE=native
export DATA_DIR="$PWD/data" POWERPILOT_HOST_DIR="$PWD" POWERPILOT_APP_DIR="$PWD/app" POWERPILOT_REPO="$PWD" POWERPILOT_STATE="$PWD/data/update"
export PATH="$DATA_DIR/toolchain/bin:$DATA_DIR/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
. "$PWD/runtime/docker-env.sh"
# At boot the VM can take a little longer than the native service.
if [ -s "$DATA_DIR/docker-host" ]; then
  i=0
  until docker info >/dev/null 2>&1; do
    i=$((i+1))
    if [ "$i" -ge 60 ]; then echo "Docker indisponible ; démarrage de l’interface en mode dégradé."; break; fi
    sleep 2
  done
fi
if [ -f "$DATA_DIR/port" ]; then PORT=$(cat "$DATA_DIR/port"); else PORT=8085; fi
export PORT POWERPILOT_PORT="$PORT"
# Optional locally installed whisper-server takes precedence.
export POWERPILOT_WHISPER_BIN="${POWERPILOT_WHISPER_BIN:-whisper-server}"
mkdir -p "$POWERPILOT_STATE"
initial=$(git rev-parse HEAD)
printf "%s\n" "$initial" > "$POWERPILOT_STATE/reload"
sh runtime/updater.sh & updater=$!
sh runtime/runner.sh & runner=$!
stop(){ kill "$runner" "$updater" 2>/dev/null || true; wait "$runner" "$updater" 2>/dev/null || true; }
trap 'stop; exit 0' TERM INT
while kill -0 "$runner" 2>/dev/null && kill -0 "$updater" 2>/dev/null; do
  if [ "$(cat "$POWERPILOT_STATE/reload" 2>/dev/null || true)" != "$initial" ] &&
     [ "$(head -n 1 "$POWERPILOT_STATE/status" 2>/dev/null || true)" = current ]; then
    stop
    exec sh runtime/native-run.sh
  fi
  sleep 2
done
stop
exit 1
