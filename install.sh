#!/usr/bin/env sh
set -eu

repo=https://github.com/kevin-belanger/PowerPilot-AI.git
legacy_repo=https://github.com/kevin-belanger/PowerDesk.git
destination="${POWERPILOT_DIR:-$HOME/PowerPilotAI}"

admin() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

# macOS ships Git as a stub even before the developer tools are installed.
# Request only the newest stable, compatible Command Line Tools from Software Update.
install_apple_tools() (
  echo "Installation des outils de développement Apple (Git, Python, compilateur)…"
  marker=/tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress
  admin touch "$marker"
  trap 'admin rm -f "$marker"' 0
  trap 'exit 1' HUP INT TERM

  updates=$(LC_ALL=C softwareupdate --list)
  label=$(printf '%s\n' "$updates" | awk '
    function newer(a, b,    x,y,n,m,i) {
      n=split(a,x,"."); m=split(b,y,".")
      for (i=1; i<=n || i<=m; i++)
        if (x[i]+0 != y[i]+0) return x[i]+0 > y[i]+0
      return 0
    }
    /^[[:space:]]*\*[[:space:]]+Label:[[:space:]]+Command Line Tools for Xcode/ {
      sub(/^[[:space:]]*\*[[:space:]]+Label:[[:space:]]+/, "")
      sub(/[[:space:]]+$/, "")
      if ($0 !~ /^Command Line Tools for Xcode([[:space:]]+[0-9.]+)?-[0-9]+(\.[0-9]+)*$/) next
      version=$0; sub(/^.*-/, "", version)
      if (best == "" || newer(version, bestVersion)) { best=$0; bestVersion=version }
    }
    END { print best }
  ')
  if [ -z "$label" ]; then
    echo "Aucun outil Apple compatible trouvé. Télécharge les Command Line Tools depuis https://developer.apple.com/download/all/ puis relance." >&2
    exit 1
  fi
  echo "Installation : $label"
  admin softwareupdate --install "$label" || exit 1
  admin xcode-select --switch /Library/Developer/CommandLineTools
)

case "$(uname -s)" in
  Darwin)
    if ! xcode-select -p >/dev/null 2>&1 || ! git --version >/dev/null 2>&1; then
      install_apple_tools
    fi
    if ! git --version >/dev/null 2>&1 || ! python3 --version >/dev/null 2>&1; then
      echo "Git ou Python 3 est indisponible. Vérifie les outils Apple puis relance." >&2
      exit 1
    fi
    ;;
  Linux)
    if ! command -v git >/dev/null 2>&1; then
      admin apt-get update; admin apt-get install -y git curl ca-certificates
    fi
    ;;
  *) echo "Système non pris en charge." >&2; exit 1 ;;
esac

if [ -d "$destination" ]; then
  origin=$(git -C "$destination" remote get-url origin 2>/dev/null || true)
  case "$origin" in
    "$repo"|"$legacy_repo"|https://github.com/kevin-belanger/PowerDesk|git@github.com:kevin-belanger/PowerDesk.git|https://github.com/kevin-belanger/PowerPilot-AI|git@github.com:kevin-belanger/PowerPilot-AI.git)
      git -C "$destination" pull --ff-only ;;
    *) echo "Le dossier $destination existe, mais ne correspond pas au dépôt PowerPilot AI." >&2; exit 1 ;;
  esac
else
  mkdir -p "$(dirname "$destination")"
  # L'ancienne adresse reste disponible pendant le renommage GitHub.
  if ! git ls-remote --exit-code "$repo" refs/heads/main >/dev/null 2>&1; then
    repo="$legacy_repo"
  fi
  git clone "$repo" "$destination"
fi

sh "$destination/powerpilot" install
