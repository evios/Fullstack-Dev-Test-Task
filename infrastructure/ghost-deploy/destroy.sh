#!/usr/bin/env bash
#
# Removes everything deploy.sh created at Hetzner. The blog's data goes with it.
#
# Usage: ./destroy.sh [-y]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Reads KEY=VALUE lines without executing the file. Variables already set in
# the environment win over the file.
load_env() {
  local line key value
  [ -f "$1" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; *=*) ;; *) continue ;; esac
    key="${line%%=*}"
    value="${line#*=}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
    if [ -z "${!key+x}" ]; then export "$key=$value"; fi
  done < "$1"
}
load_env "$SCRIPT_DIR/.env"

: "${HCLOUD_TOKEN:?Set HCLOUD_TOKEN in .env}"
export HCLOUD_TOKEN

SERVER_NAME="${SERVER_NAME:-ghost-blog}"
FIREWALL_NAME="${FIREWALL_NAME:-${SERVER_NAME}-fw}"

command -v hcloud >/dev/null 2>&1 || { echo "'hcloud' is required." >&2; exit 1; }

if [ "${1:-}" != "-y" ]; then
  printf "Delete server '%s' and firewall '%s', including all blog data? [y/N] " "$SERVER_NAME" "$FIREWALL_NAME"
  read -r answer
  case "$answer" in
    y|Y|yes|YES) ;;
    *) echo "Aborted."; exit 0 ;;
  esac
fi

if hcloud server describe "$SERVER_NAME" >/dev/null 2>&1; then
  hcloud server delete "$SERVER_NAME"
else
  echo "Server '$SERVER_NAME' not found, skipping."
fi

if hcloud firewall describe "$FIREWALL_NAME" >/dev/null 2>&1; then
  # The firewall stays "in use" for a moment after the server is gone.
  deleted=0
  for _ in 1 2 3 4 5 6; do
    if hcloud firewall delete "$FIREWALL_NAME" >/dev/null 2>&1; then
      deleted=1
      break
    fi
    sleep 5
  done
  if [ "$deleted" = "1" ]; then
    echo "Firewall '$FIREWALL_NAME' deleted."
  else
    echo "Could not delete firewall '$FIREWALL_NAME'. Remove it in the Hetzner console." >&2
  fi
else
  echo "Firewall '$FIREWALL_NAME' not found, skipping."
fi

echo
echo "Last step, by hand: remove the '$SERVER_NAME' machine at https://login.tailscale.com/admin/machines"
echo "Otherwise the next deployment under the same name gets a '-1' suffix in its URL."
