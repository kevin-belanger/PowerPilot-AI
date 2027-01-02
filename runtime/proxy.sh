#!/bin/sh
# Dedicated Caddy container; never alters an existing reverse proxy.
set -eu
cd "$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
export DATA_DIR="$PWD/data"
. runtime/docker-env.sh
admin(){ if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }
name=powerpilot-caddy
image=caddy:2-alpine
action=${1:-}
print_config(){
  printf '%s {\n    respond /internal/* 404\n    reverse_proxy 127.0.0.1:%s\n}\n' "$domain" "$port"
  echo "Ajoute ce bloc au Caddyfile du reverse proxy existant, puis recharge-le. Aucun serveur Web existant n’a été modifié."
}
if [ "$action" != stop ]; then
  domain=${2:-};port=${3:-}
  case "$domain" in ''|*[!a-zA-Z0-9.-]*) exit 2;; esac
  case "$port" in ''|*[!0-9]*) exit 2;; esac
  if [ "$action" = config ]; then print_config; exit; fi
fi
case "$action" in auto|install|stop) ;; *) exit 2;; esac

# An existing dedicated proxy is the only container we may remove.
if command -v docker >/dev/null && docker info >/dev/null 2>&1; then
  existing=$(docker container inspect --format '{{index .Config.Labels "ai.powerpilot.proxy"}}' "$name" 2>/dev/null || true)
  if [ "$action" = stop ]; then
    if [ -n "$existing" ] && [ "$existing" != '<no value>' ]; then docker rm -f "$name"; fi
    exit
  fi
  if [ -n "$existing" ] && [ "$existing" != '<no value>' ]; then
    if [ "$existing" = "$domain" ] && [ "$(docker container inspect --format '{{.State.Running}}' "$name")" = true ]; then
      echo "Proxy dédié déjà démarré : https://$domain"
      exit
    fi
    echo "Un proxy PowerPilot existe déjà. Lance sh powerpilot local avant de le reconfigurer." >&2
    exit 1
  fi
elif [ "$action" = stop ]; then
  echo "Docker indisponible ; impossible d’arrêter le proxy dédié." >&2; exit 1
fi
# An existing HTTP(S) listener must not be changed.
if command -v ss >/dev/null; then
  listeners=$(ss -H -ltn '( sport = :80 or sport = :443 )')
elif command -v lsof >/dev/null; then
  listeners=$(admin lsof -nP -iTCP:80 -iTCP:443 -sTCP:LISTEN 2>/dev/null || true)
else
  echo "Impossible de vérifier les ports 80/443 (ss ou lsof requis)." >&2; exit 1
fi
if [ -n "$listeners" ]; then
  echo "Les ports 80/443 sont déjà utilisés. Utilise le reverse proxy existant."
  print_config
  if [ "$action" = install ]; then exit 1; fi
  exit
fi
if ! command -v docker >/dev/null || ! docker info >/dev/null 2>&1; then
  echo "Docker indisponible. Lance sh powerpilot docker puis réessaie (reconnecte SSH si nécessaire)." >&2
  exit 1
fi
# On Linux host networking reaches the controller's loopback directly.
# macOS forwards the ports through the VM, and accesses the native host alias.
case "$(uname -s)" in
  Linux) upstream=127.0.0.1; set -- --network host ;;
  Darwin)
    case "${DOCKER_HOST:-}" in
      */.colima/*) upstream=host.lima.internal ;;
      *) upstream=host.docker.internal ;;
    esac
    set -- -p 80:80 -p 443:443
    ;;
  *) exit 2;;
esac
mkdir -p "$DATA_DIR/caddy"
config="$DATA_DIR/caddy/Caddyfile"
printf '{\n    admin off\n}\n%s {\n    respond /internal/* 404\n    reverse_proxy %s:%s\n}\n' "$domain" "$upstream" "$port" > "$config"

echo "Préparation du proxy HTTPS Caddy…"
docker pull "$image"
# Verify the actual route from inside the container before exposing ports.
# The Mac side needs the host alias, not the Linux VM's localhost.
if [ "$(uname -s)" = Linux ]; then net=host; else net=bridge; fi
docker run --rm --network "$net" --entrypoint wget "$image" -q -O /dev/null "http://$upstream:$port/api/health" || {
  echo "Le conteneur ne peut pas atteindre PowerPilot via $upstream:$port. Vérifie le moteur Docker et redémarre PowerPilot." >&2; exit 1
}
docker run --rm --mount "type=bind,src=$config,dst=/etc/caddy/Caddyfile,readonly" --entrypoint caddy "$image" validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker run -d --name "$name" --label "ai.powerpilot.proxy=$domain" --restart unless-stopped "$@" \
  --mount "type=bind,src=$config,dst=/etc/caddy/Caddyfile,readonly" \
  --mount type=volume,src=powerpilot-caddy-data,dst=/data \
  --mount type=volume,src=powerpilot-caddy-config,dst=/config "$image"
echo "Proxy dédié démarré : https://$domain (DNS, redirection des ports et certificats à vérifier)."
