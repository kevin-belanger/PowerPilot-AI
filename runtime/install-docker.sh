#!/bin/sh
# Reuse a local engine, otherwise provision Docker Engine / Colima.
set -eu
cd "$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
export DATA_DIR="$PWD/data"
export PATH="$DATA_DIR/toolchain/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
mkdir -p "$DATA_DIR"
admin(){ if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }
platform=$(uname -s)
user=$(id -un)
socket=''
probe(){
  case "$1" in unix://*) ;; *) return 1;; esac
  (unset DOCKER_CONTEXT; DOCKER_HOST=$1 docker info >/dev/null 2>&1) || return 1
  socket=$1
}
find_engine(){
  command -v docker >/dev/null || return 1
  active=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)
  for candidate in "$(cat "$DATA_DIR/docker-host" 2>/dev/null || true)" "${DOCKER_HOST:-}" "$active" \
      "unix://$HOME/.docker/run/docker.sock" "unix://$HOME/.colima/default/docker.sock" unix:///var/run/docker.sock; do
    if probe "$candidate"; then return 0; fi
  done
  return 1
}
install_brew(){
  if ! command -v brew >/dev/null; then
    echo "Installation de Homebrew pour Colima et Docker…"
    admin -v
    tmp=$(mktemp); trap 'rm -f "$tmp"' 0; trap 'exit 1' HUP INT TERM
    curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$tmp"
    NONINTERACTIVE=1 /bin/bash "$tmp"
    rm -f "$tmp"; trap - 0 HUP INT TERM
  fi
}
if ! find_engine; then
  case "$platform" in
    Linux)
      if ! command -v docker >/dev/null; then
        echo "Installation de Docker Engine…"
        admin apt-get update
        admin apt-get install -y docker.io
      fi
      admin systemctl enable --now docker
      if ! probe unix:///var/run/docker.sock; then
        # The new group is available to the service immediately, and to SSH after reconnecting.
        echo "Autorisation Docker pour $user (privilèges équivalents à root)."
        admin usermod -aG docker "$user"
        admin -u "$user" docker --host unix:///var/run/docker.sock info >/dev/null
        socket=unix:///var/run/docker.sock
        echo "Reconnecte ta session SSH pour bénéficier du nouveau groupe docker."
      fi
      ;;
    Darwin)
      echo "Préparation du moteur Docker local (Colima)…"
      # Do not replace Docker Desktop, a CLI or a Colima profile already in use.
      if ! command -v colima >/dev/null || ! command -v docker >/dev/null; then
        install_brew
        brew install colima docker
      fi
      if [ -f "$HOME/.colima/default/colima.yaml" ] && [ ! -f "$DATA_DIR/colima.plist" ]; then
        colima start
      else
        # Dedicated system service with the installing user's identity and home.
        node runtime/service-config.mjs colima "$PWD" "$user" "$(id -gn)"
        if ! admin launchctl print system/ai.powerpilot.colima >/dev/null 2>&1; then
          admin install -o root -g wheel -m 644 "$DATA_DIR/colima.plist" /Library/LaunchDaemons/ai.powerpilot.colima.plist
          admin launchctl bootstrap system /Library/LaunchDaemons/ai.powerpilot.colima.plist
        fi
      fi
      echo "Attente du démarrage de Docker…"
      candidate=unix://$HOME/.colima/default/docker.sock
      i=0
      until probe "$candidate"; do
        i=$((i+1))
        if [ "$i" -ge 180 ]; then
          echo "Colima ne répond pas. Vérifie $DATA_DIR/colima.log et colima status." >&2; exit 1
        fi
        sleep 5
      done
      ;;
    *) echo "Système Docker non pris en charge." >&2; exit 1;;
  esac
fi
printf '%s\n' "$socket" > "$DATA_DIR/docker-host"
unset DOCKER_CONTEXT
# Docker Compose is only required for the optional SFTP endpoint.
if ! docker --host "$socket" compose version >/dev/null 2>&1; then
  case "$platform" in
    Darwin)
      install_brew
      brew install docker-compose
      mkdir -p "$HOME/.docker/cli-plugins"
      plugin="$HOME/.docker/cli-plugins/docker-compose"
      if [ ! -e "$plugin" ] && [ ! -L "$plugin" ]; then
        ln -s "$(brew --prefix)/lib/docker/cli-plugins/docker-compose" "$plugin"
      fi
      ;;
    Linux)
      for package in docker-compose-plugin docker-compose-v2 docker-compose; do
        if apt-cache show "$package" >/dev/null 2>&1; then
          admin apt-get install -y "$package"
          break
        fi
      done
      ;;
  esac
fi
echo "Moteur Docker : $socket"
